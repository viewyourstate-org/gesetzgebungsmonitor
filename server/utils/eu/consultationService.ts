/**
 * The consultation behind an ADOPTED act, kept once it is proven
 * (01.01.2027): one file on disk, read by the act's page and by the two
 * lists that draw its station „Konsultation".
 *
 * WHY. Whether the Commission asked the public before its proposal, only its
 * portal says, and a list cannot ask it for every row: each row drew that
 * station as unknown while the page behind it had it proven.
 *
 * WHAT IS KEPT FOR GOOD is a proof: an initiative that carries the
 * proposal's COM number and had a period for feedback before it
 * (`isProven`). The act is in the Amtsblatt, so that period is over and stays
 * what it was. The page is then built from the file and the portal is not
 * asked again. Everything else („nicht gefunden", HTTP 406) proves nothing:
 * it is kept only as a note not to ask again for a month, and the page goes
 * on asking the portal itself.
 *
 * READ AHEAD AT NIGHT, for the directives of `/eu-recht` alone
 * (`readConsultationsAhead`; maintainer, 01.01.2027): behind the prewarm's
 * build of the EU map, never on a reader's request, one act after the other
 * through the portal's pacer. The first run asks at most four times for each
 * of about ninety directives, some quarter of an hour; after it only what is
 * new or a month old. Another act enters the file when its page is opened.
 *
 * NOTHING PERSONAL: the file holds what `parseInitiative` reads, a fixed
 * list of fields without a name.
 */
import type { EuConsultation } from '../../../shared/types/eu'
import { euUmsetzungWindow } from '../../../shared/utils/eu'
import { consultationPeriodsOf } from '../../../shared/utils/euPortal'
import { todayIso } from '../../../shared/utils/format'
import { createFactStore, type StoreEntry, type StoreFile } from '../cache/factStore'
import { failureReason } from '../upstream/failureReason'
import { UpstreamHttpError } from '../upstream/fetch'
import { directivesToTranspose, railOf } from './cellarService'
import { PORTAL_READER_VERSION } from './haveYourSay'
import { consultationOf, readConsultation } from './portalService'

/** The one file's key: every act under its CELEX. */
const FILE = 'akte'

const store = createFactStore<EuConsultation>({
  subdir: 'eu-konsultation',
  shape: 1,
  readerVersion: PORTAL_READER_VERSION,
  label: 'eu-konsultation',
  keyPattern: /^akte$/,
})

/** How long an answer that proves nothing stands before the portal is asked again. */
export const ASK_AGAIN_MS = 30 * 24 * 60 * 60 * 1000

/** So many failures in a row end a run: the portal is down, or its answers changed. */
const FAILURES_IN_A_ROW = 3

/** Whether the Commission's portal proves a period for feedback before the proposal. */
export const isProven = (c: EuConsultation): boolean => c.state === 'gefunden' && consultationPeriodsOf(c.initiative).length > 0

/** Whether the run ahead leaves an act alone: proven for good, or asked within the month. */
export function isSettled(entry: StoreEntry<EuConsultation> | undefined, now: number): boolean {
  if (!entry) return false
  if (isProven(entry.fact)) return true
  const age = now - Date.parse(entry.readAt)
  return age >= 0 && age < ASK_AGAIN_MS
}

/** The file, read once per process; every writer changes this one object. */
let held: Promise<StoreFile<EuConsultation>> | null = null
const fileOf = () => (held ??= store.load(FILE).then((file) => file ?? store.empty()))

/** One write after the other, so an older state never lands over a newer one. */
let writing: Promise<unknown> = Promise.resolve()

async function keep(celex: string, fact: EuConsultation): Promise<void> {
  const file = await fileOf()
  file.entries[celex] = { fingerprint: celex, readAt: new Date().toISOString(), fact }
  writing = writing.then(() => store.save(FILE, file))
  await writing
}

/** The acts whose consultation is proven. One that is not among them is unproven, never „without a consultation". */
export async function provenConsultations(): Promise<ReadonlySet<string>> {
  const { entries } = await fileOf()
  return new Set(Object.keys(entries).filter((celex) => isProven(entries[celex]!.fact)))
}

/** The consultation behind an adopted act, for its page: the proof on file, else the portal's answer today. */
export async function consultationOfAct(celex: string, proposalReferences: readonly (string | null)[]): Promise<EuConsultation> {
  const onFile = (await fileOf()).entries[celex]?.fact
  if (onFile && isProven(onFile)) return onFile
  const read = await consultationOf(proposalReferences)
  if (isProven(read)) await keep(celex, read)
  return read
}

/** What a run ahead did, for the log. */
export interface AheadReport {
  /** Directives of the list that can have had a consultation. */
  total: number
  /** Of them settled before the run. */
  settled: number
  read: number
  failed: number
  /** Ended early, after `FAILURES_IN_A_ROW`. */
  stopped: boolean
}

let running: Promise<AheadReport> | null = null

/** Reads what the list of directives does not know yet. One run at a time; never throws. */
export function readConsultationsAhead(): Promise<AheadReport> {
  return (running ??= runAhead().finally(() => { running = null }))
}

async function runAhead(): Promise<AheadReport> {
  const window = euUmsetzungWindow(todayIso())
  // A delegated or implementing directive is the Commission's own act: no proposal, and no such station.
  const celexes = ((await directivesToTranspose(window.from, window.to)) ?? [])
    .filter((d) => d.form !== 'delegierte-richtlinie' && d.form !== 'durchfuehrungsrichtlinie')
    .map((d) => d.celex)
  const { entries } = await fileOf()
  const open = celexes.filter((celex) => !isSettled(entries[celex], Date.now()))
  const report: AheadReport = { total: celexes.length, settled: celexes.length - open.length, read: 0, failed: 0, stopped: false }
  let inARow = 0
  let reason = ''
  for (const celex of open) {
    try {
      const rail = await railOf(celex)
      if (!rail) throw new Error('Cellar: kein Verfahren gelesen')
      await keep(celex, await readOrRefused((rail.procedure?.proposals ?? []).map((p) => p.reference)))
      report.read++
      inARow = 0
    } catch (err) {
      report.failed++
      reason = failureReason(err)
      if (++inARow < FAILURES_IN_A_ROW) continue
      report.stopped = true
      break
    }
  }
  if (report.failed) console.warn(`[eu-konsultation] ${report.failed} von ${open.length} nicht gelesen${report.stopped ? ', abgebrochen' : ''}:`, reason)
  return report
}

/** The portal's answer, or `ungelesen` where it refuses the number itself: HTTP 406 comes back for some numbers every time (`haveYourSay.ts`), so it is no outage. */
async function readOrRefused(references: readonly (string | null)[]): Promise<EuConsultation> {
  try {
    return await readConsultation(references)
  } catch (err) {
    if (err instanceof UpstreamHttpError && err.status === 406) return { state: 'ungelesen', reference: null }
    throw err
  }
}
