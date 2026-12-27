/**
 * How the register of Burgenland's Landtag is asked, and what of it stays on
 * disk (27.12.2026).
 *
 * ONE PACE for the site (`BGLD_LANDTAG_PACER`): the motions
 * (`antraege/antraegeService.ts`), the drafts' way (`bgldLandtag.ts`) and
 * the PDFs a comparison reads (`texts/read.ts`), one request every five
 * seconds together, and none for two hours after a 403.
 *
 * ON DISK, one file per period (`<stateDir>/bgld-landtag/<period>.json`):
 * the period's rows under `zeilen`, and every law's Vorlage under its
 * document id, as `parseBgldVorlage` reads it — no name of a person but a
 * deputy's without a Klub, whose vote the register gives by name. A cold
 * read is some 200 requests, a quarter of an hour; each item is saved as it
 * arrives, so a read a block or a restart breaks off goes on where it
 * stopped.
 *
 * READ AGAIN (`bgldItemAgeMs`): the running period's rows and a Vorlage
 * without a Beschluss after five hours — so at every rebuild, and not after
 * a restart in between —, one passed in the last sixty days every second
 * day, since its text comes days later, every other after 90 to 179 days.
 */
import { createFactStore, type FactStore, type StoreFile } from '../cache/factStore'
import { UpstreamHttpError, upstreamBytes, upstreamText, type UpstreamPolicy } from '../upstream/fetch'
import { BGLD_LANDTAG_ORIGIN, BGLD_PERIODS, type BgldRow } from './antraege/burgenland'
import type { AntragFetch } from './antraege/common'
import { bgldRegisterReads, isBgldLawRow, type BgldPeriod, type BgldRegisterReads, type BgldVorlage } from './bgldLandtag'
import { pauseFile } from './pauseFile'
import { SitePacer } from './session'

/* ------------------------------------------------------------------ *
 * The site
 * ------------------------------------------------------------------ */

const HOST = new URL(BGLD_LANDTAG_ORIGIN).host
export const BGLD_LANDTAG_PACER = new SitePacer(5_000, 2 * 60 * 60 * 1000, 5 * 60 * 1000, pauseFile(`landtag-${HOST}`))

export const isBgldLandtagUrl = (url: string): boolean => url.startsWith(`${BGLD_LANDTAG_ORIGIN}/`)

async function paced<T>(ask: () => Promise<T>): Promise<T> {
  await BGLD_LANDTAG_PACER.turn()
  try {
    return await ask()
  } catch (err) {
    if (err instanceof UpstreamHttpError && err.status === 403) BGLD_LANDTAG_PACER.block()
    throw err
  }
}

/** A document of the register, as bytes. */
export const readBgldLandtag = async (url: string, policy: UpstreamPolicy): Promise<Uint8Array> =>
  new Uint8Array((await paced(() => upstreamBytes(url, policy))).bytes)

const PAGE_POLICY: UpstreamPolicy = { timeoutMs: 20_000, retries: 1, backoffMs: () => 5_000, accept: 'text/html', maxBytes: 8 * 1024 * 1024, upstreamHostsOnly: true }

/** The register's pages: a view turns by a form (`bgldAntragNextPage`), all else is a GET. */
const pages: AntragFetch = {
  text: (url, init) => paced(() => upstreamText(url, init?.form ? { ...PAGE_POLICY, method: 'POST', form: init.form } : PAGE_POLICY)),
}

/* ------------------------------------------------------------------ *
 * The store
 * ------------------------------------------------------------------ */

/** Bump with any change to what `parseBgldVorlage`, `bgldVoteOf` or `isBgldLawRow` says. */
export const BGLD_LANDTAG_READER_VERSION = 1

/** A Vorlage, `alt` for one in the register's old page form, or a period's rows. */
type BgldFact = BgldVorlage | 'alt' | BgldRow[]

export const bgldLandtagStore = createFactStore<BgldFact>({
  subdir: 'bgld-landtag',
  shape: 1,
  readerVersion: BGLD_LANDTAG_READER_VERSION,
  label: 'bgld-landtag',
  keyPattern: /^[IVXL]{1,8}$/,
})

const DAY_MS = 86_400_000
const SETTLED_AFTER_DAYS = 60
/** Less than the six hours after which `bgldRegister` rebuilds, so every rebuild reads what still changes. */
const RUNNING_MS = 5 * 60 * 60 * 1000
const isRunning = (period: string) => period === BGLD_PERIODS.at(-1)!.name

/** How long a stored item is trusted, by what it says. */
export function bgldItemAgeMs(item: BgldVorlage | 'alt', unid: string, now: number): number {
  if (item === 'alt') return Infinity
  if (!item.decision) return isRunning(item.period) ? RUNNING_MS : Infinity
  if (now - Date.parse(item.decision.date) < SETTLED_AFTER_DAYS * DAY_MS) return 2 * DAY_MS
  return (90 + (Number.parseInt(unid.slice(0, 8), 16) || 0) % 90) * DAY_MS
}

/**
 * The register's reads over the store: what is stored and still trusted as
 * it is, the rest from the site, saved as it arrives. One rebuild runs at a
 * time (`bgldRegister` in `sources.ts`), so nothing here queues.
 */
export function bgldStoredReads(site: BgldRegisterReads = bgldRegisterReads(pages), store: FactStore<BgldFact> = bgldLandtagStore, now: () => number = Date.now): BgldRegisterReads {
  const files = new Map<string, StoreFile<BgldFact>>()
  const fileOf = async (period: BgldPeriod) => {
    let file = files.get(period.name)
    if (!file) files.set(period.name, file = (await store.load(period.name)) ?? store.empty())
    return file
  }
  const keep = async (period: BgldPeriod, key: string, fact: BgldFact) => {
    const file = await fileOf(period)
    file.entries[key] = { fingerprint: key, readAt: new Date(now()).toISOString(), fact }
    await store.save(period.name, file)
  }
  const isFresh = (readAt: string, ageMs: number) => {
    const age = now() - Date.parse(readAt)
    return age >= 0 && age < ageMs
  }
  return {
    async* pages(period) {
      // The running period's list grows; a closed one's is read once, whole.
      const held = (await fileOf(period)).entries.zeilen
      if (held && Array.isArray(held.fact) && isFresh(held.readAt, isRunning(period.name) ? RUNNING_MS : Infinity)) return yield held.fact
      const rows: BgldRow[] = []
      for await (const page of site.pages(period)) rows.push(...page.filter(isBgldLawRow))
      await keep(period, 'zeilen', rows)
      yield rows
    },
    async item(period, row) {
      const held = (await fileOf(period)).entries[row.unid]
      if (held && !Array.isArray(held.fact)) {
        if (isFresh(held.readAt, bgldItemAgeMs(held.fact, row.unid, now()))) return held.fact
      }
      const item = await site.item(period, row)
      await keep(period, row.unid, item)
      return item
    },
  }
}
