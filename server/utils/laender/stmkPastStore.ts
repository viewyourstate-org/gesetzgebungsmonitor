/**
 * The drafts of Steiermark's Landtag periods on disk, one file per closed
 * period (`<stateDir>/stmk-perioden/<period>.json`) and the running one's
 * last whole list (`aktuell.json`), through the store the maps use
 * (`cache/factStore.ts`).
 *
 * WHY (30.11.2026): they were held in memory, so every restart read some
 * 170 pages of PALLAST again, and the refusals of 18. and 19.11. came five
 * to seven minutes after a restart. A draft of a closed period does not
 * move, so it is read once and the next process only asks for the lists.
 *
 * WHAT IS KEPT: the draft as the list shows it (title, dates, the names and
 * links of its documents). No Stellungnahme: they are read with the draft's
 * own page and never stored. Of the cover letter, which dates a draft of the
 * two oldest archives (`stmkLetter.ts`), its two days alone.
 *
 * READ AGAIN after 90 to 179 days, the day fixed by the draft's id, so a
 * document PALLAST withdraws does not stay linked for good and no day asks
 * for all of them at once.
 *
 * THE LAST WHOLE READING of a period stands while it is read again
 * (31.12.2026, `stmkHeldDrafts`). The memory gives an entry's room away, and
 * a restart empties it; until PALLAST had answered again, at one request
 * every ten seconds, the whole Land was gone from the lists: a quarter of
 * an hour after a deploy, and for up to a minute several times a day. A
 * file's `builtAt` says when its period was last read whole; a file that a
 * read is still filling has none. The running period is kept for this
 * alone: its drafts are always asked for, and never taken from here where
 * the read is in.
 *
 * AND THE LANDTAG'S DOCUMENTS (17.12.2026, the second store below): every
 * Begutachtung's Geschäftszahl and every law's Vorlage the chain reads
 * (`stmkLandtag.ts`), a closed period's for good. Apart from the drafts'
 * file: that one the lists read, and a reader version bumped there would
 * take Steiermark off the lists for the half hour of reading it again.
 */
import type { LandConsultation } from '#shared/types'
import { createFactStore, type FactStore, type StoreFile } from '../cache/factStore'
import { UPSTREAM_LIST_TTL_S } from '../cache/ttl'
import { stmkNumber, type StmkPeriod } from './steiermark'
import type { StmkBeschluss, StmkEntwurf, StmkLandtagRow, StmkVorlage } from './stmkLandtag'

/**
 * Bump with any change to what `parseStmkDraft` says of a draft — its
 * kind (`draftKindOfTitle`), its documents and their links
 * (`documentLink`), what counts as a Stellungnahme, the id — or to what is
 * read of a cover letter (`stmkLetterDays`).
 */
export const STMK_PAST_READER_VERSION = 2 // 26.12.2026: no submitter's name among the documents (`stmkBeilageOf`)

const DAY_MS = 24 * 60 * 60 * 1000

export const stmkPastStore = createFactStore<LandConsultation>({
  subdir: 'stmk-perioden',
  shape: 1,
  readerVersion: STMK_PAST_READER_VERSION,
  label: 'stmk-perioden',
  keyPattern: /^(?:\d{2}|aktuell)$/,
})

/** How long a stored draft is trusted: 90 days and up to 89 more, spread by its id: by digits 9 to 12, since the first eight are the same for a whole one of the oldest archives. */
export function stmkPastMaxAgeMs(ref: string): number {
  return (90 + (Number.parseInt(ref.replaceAll('-', '').slice(8, 12), 16) || 0) % 90) * DAY_MS
}

/**
 * A closed period's drafts in the list's order: those stored and still
 * trusted as they are, the rest through `read`, each saved as it arrives,
 * so a read a block breaks off goes on where it stopped. A draft the list
 * no longer holds leaves the file — but an empty list clears nothing. Read
 * to the end, the file is whole (`builtAt`) and in the list's order.
 */
export async function stmkPastDrafts(
  refs: readonly string[],
  period: StmkPeriod,
  read: (ref: string) => Promise<LandConsultation>,
  store: FactStore<LandConsultation> = stmkPastStore,
  now: () => number = Date.now,
): Promise<LandConsultation[]> {
  const file = (await store.load(period.key)) ?? store.empty()
  const listed = new Set(refs)
  const kept = Object.entries(file.entries).filter(([ref]) => listed.has(ref))
  if (refs.length && kept.length < Object.keys(file.entries).length) {
    file.entries = Object.fromEntries(kept)
    await store.save(period.key, file)
  }
  const out: LandConsultation[] = []
  for (const ref of refs) {
    const id = `stmk-${stmkNumber(ref, period)}`
    const held = file.entries[ref]
    const readAt = held ? Date.parse(held.readAt) : Number.NaN
    if (held?.fact?.id === id && Array.isArray(held.fact.documents) && readAt <= now() && now() - readAt < stmkPastMaxAgeMs(ref)) {
      out.push(held.fact)
      continue
    }
    const fact = await read(ref)
    file.entries[ref] = { fingerprint: id, readAt: new Date(now()).toISOString(), fact }
    await store.save(period.key, file)
    out.push(fact)
  }
  if (refs.length) {
    file.entries = Object.fromEntries(refs.map((ref) => [ref, file.entries[ref]!]))
    file.builtAt = new Date(now()).toISOString()
    await store.save(period.key, file)
  }
  return out
}

/** The file of a period's drafts: the running one's has no number. */
const draftsFile = (period: StmkPeriod): string => period.key || 'aktuell'

/** An entry of the running period names it, so a period closed since is not taken for the next one's. */
const draftFingerprint = (id: string, period: StmkPeriod): string => (period.key ? id : `${period.gp}:${id}`)

/** How often the running period's list is written where no draft came or went: as often as its search is asked for. */
const KEEP_RUNNING_MS = UPSTREAM_LIST_TTL_S * 1000

/** Keeps the running period's drafts, read whole, as `stmkHeldDrafts` gives them back. */
export async function keepStmkRunning(
  drafts: readonly LandConsultation[],
  period: StmkPeriod,
  store: FactStore<LandConsultation> = stmkPastStore,
  now: () => number = Date.now,
): Promise<void> {
  if (!drafts.length) return
  const held = await store.load(draftsFile(period))
  const isSame = held !== null && Object.keys(held.entries).join() === drafts.map((d) => d.id).join()
  if (isSame && held.builtAt && now() - Date.parse(held.builtAt) < KEEP_RUNNING_MS) return
  const readAt = new Date(now()).toISOString()
  const entries = Object.fromEntries(drafts.map((fact) => [fact.id, { fingerprint: draftFingerprint(fact.id, period), readAt, fact }]))
  await store.save(draftsFile(period), { ...store.empty(), builtAt: readAt, entries })
}

/** A period's drafts as they were last read whole, no longer than `maxAgeMs` ago; null where there is no such reading. */
export async function stmkHeldDrafts(
  period: StmkPeriod,
  maxAgeMs: number,
  store: FactStore<LandConsultation> = stmkPastStore,
  now: () => number = Date.now,
): Promise<LandConsultation[] | null> {
  const file = await store.load(draftsFile(period))
  const age = file?.builtAt ? now() - Date.parse(file.builtAt) : Number.NaN
  if (!file || !(age >= 0 && age < maxAgeMs)) return null
  const entries = Object.values(file.entries)
  return entries.length && entries.every((e) => e.fact && e.fingerprint === draftFingerprint(e.fact.id, period)) ? entries.map((e) => e.fact) : null
}

/* ------------------------------------------------------------------ *
 * The Landtag's documents (17.12.2026)
 * ------------------------------------------------------------------ */

/**
 * Bump with any change to what `stmkLandtag.ts` reads off a search row or
 * off a Begutachtung's, a Vorlage's or a Beschluss's answer
 * (`stmkLandtagRowsOf`, `parseStmkEntwurf`, `parseStmkVorlage`,
 * `parseStmkBeschluss`).
 */
// 2: a Vorlage's Erläuterungen (17.12.2026). 3: a Beschluss's vote, by Klub (`stmkVoteOf`, 17.12.2026).
// Still 3 on 29.12.2026, when `parseStmkBeschluss` read the older heads: a closed period's Beschlüsse
// moved to a key of their own (`beschluss-<uuid>`) instead, so only they are read again, one by one as a
// draft's page asks, and not the hundreds of searches, Begutachtungen and Vorlagen beside them.
export const STMK_LANDTAG_READER_VERSION = 3

/** What is kept: a period's search for one type, or one document as the chain reads it — no name of a person; a Beschluss's vote by Klub only. */
export type StmkLandtagFact = StmkLandtagRow[] | StmkEntwurf | StmkVorlage | StmkBeschluss

/**
 * What the chain reads of the Landtag, on disk, one file per period
 * (`<stateDir>/stmk-landtag/<period>.json`, the current period's
 * `aktuell.json`): a closed period's two searches under
 * `suche-<TYPE>`, each Begutachtung's Geschäftszahl under
 * `entwurf-<uuid>`, each Vorlage under its UUID, each Beschluss a draft's
 * page asked for under `beschluss-<uuid>`. A closed
 * period's for good: its Landtag files nothing more, and a reader version
 * bumped reads it all again. The current period's documents for one to two
 * weeks (`stmkCurrentMaxAgeMs`), and no longer on disk either: every read
 * of its file drops what has expired, and what a period since closed left
 * there; its searches are never kept here — they grow.
 * Read once, some 900 requests at PALLAST's pace, in the background
 * (`stmkLandtagIndex` in `sources.ts`), each fact saved as it arrives, so
 * a fill a restart or a block breaks off goes on where it stopped.
 */
export const stmkLandtagStore = createFactStore<StmkLandtagFact>({
  subdir: 'stmk-landtag',
  shape: 1,
  readerVersion: STMK_LANDTAG_READER_VERSION,
  label: 'stmk-landtag',
  keyPattern: /^(?:\d{2}|aktuell)$/,
})

/**
 * How long a document of the current period is trusted: seven days and up
 * to six more, spread by its UUID (after a key's prefix, `entwurf-<uuid>`),
 * so a Beilage added later is seen and no one day reads them all again.
 */
export function stmkCurrentMaxAgeMs(key: string): number {
  const head = /[0-9a-f]{8}(?=-[0-9a-f]{4}-)/.exec(key)?.[0]
  return (7 + (head ? Number.parseInt(head, 16) : 0) % 7) * DAY_MS
}

/** A current period's entry names its period, so a file a period since closed left is not taken for the next one's. */
const entryFingerprint = (period: StmkPeriod, key: string) => (period.key ? key : `${period.gp}:${key}`)

/**
 * A period's file as it may be used at `now`: a closed period's as it is;
 * the current period's without what has expired or belongs to another
 * period — saved so, where anything went.
 */
async function loadUsable(file: string, period: StmkPeriod, store: FactStore<StmkLandtagFact>, now: number): Promise<StoreFile<StmkLandtagFact> | null> {
  const loaded = await store.load(file)
  if (!loaded || period.key) return loaded
  const usable = Object.entries(loaded.entries).filter(([key, e]) => {
    const age = now - Date.parse(e.readAt)
    return e.fingerprint === entryFingerprint(period, key) && age >= 0 && age < stmkCurrentMaxAgeMs(key)
  })
  if (usable.length === Object.keys(loaded.entries).length) return loaded
  const pruned = { ...loaded, entries: Object.fromEntries(usable) }
  await store.save(file, pruned)
  return pruned
}

/** One write at a time per file: two reads at once would each save the file without the other's entry. */
const queues = new Map<string, Promise<unknown>>()

/**
 * A fact under `key`: the stored one where it is still trusted (a closed
 * period's always, the current's for `stmkCurrentMaxAgeMs`), else
 * `read`, saved as it arrives. A failed read throws and stores nothing.
 */
export function stmkLandtagFact<F extends StmkLandtagFact>(
  period: StmkPeriod,
  key: string,
  read: () => Promise<F>,
  store: FactStore<StmkLandtagFact> = stmkLandtagStore,
  now: () => number = Date.now,
): Promise<F> {
  const file = period.key || 'aktuell'
  const fingerprint = entryFingerprint(period, key)
  const run = async (): Promise<F> => {
    const held = (await loadUsable(file, period, store, now()))?.entries[key]
    if (held?.fingerprint === fingerprint) return held.fact as F
    const fact = await read()
    const saved = (await loadUsable(file, period, store, now())) ?? store.empty()
    saved.entries[key] = { fingerprint, readAt: new Date(now()).toISOString(), fact }
    await store.save(file, saved)
    return fact
  }
  const next = (queues.get(file) ?? Promise.resolve()).then(run, run)
  queues.set(file, next.catch(() => undefined))
  return next
}
