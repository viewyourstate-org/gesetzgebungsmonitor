/**
 * The consultation behind an ADOPTED act, kept once it is proven
 * (01.01.2027): one file on disk, read by the act's page and by the three
 * lists of `/eu-recht` that draw its station „Konsultation".
 *
 * WHY. Whether the Commission asked the public before its proposal, only its
 * portal says, and a list cannot ask it for every row: each row drew that
 * station as unknown while the page behind it had it proven.
 *
 * WHAT IS KEPT FOR GOOD is a proof: an initiative that carries the
 * proposal's COM number and had a period for feedback before it
 * (`isProven`). The act is in the Amtsblatt, so that period is over and stays
 * what it was. The page is then built from the file and the portal is not
 * asked again, but while a period of the same initiative was still running
 * when it was read (`isOver`): its count moves. Everything else („nicht
 * gefunden", HTTP 406) proves nothing: it is kept only as a note not to ask
 * the portal again for a month, and the page goes on asking it itself.
 *
 * READ AHEAD AT NIGHT, for the acts of those three lists alone
 * (`readConsultationsAhead`; maintainer, 01.01.2027): behind the prewarm's
 * build of the EU map, never on a reader's request, one act after the other
 * through the portal's pacer. The first run asks at most four times for each
 * of some 170 acts, half an hour at most; after it only what is new or a
 * month old. Another act enters the file when its page is opened.
 *
 * WHAT ENDS A RUN: three failures in a row, of the Cellar or the portal; a
 * portal that turns the monitor away (403, 429), at once; and one that
 * refuses every number. A refused number (406) is no outage, one in ten is
 * refused every time (`haveYourSay.ts`), so it is noted — but only in a run
 * the portal also answered, or a portal that began to refuse everything
 * would look like a hundred acts read.
 *
 * NOTHING PERSONAL: the file holds what `parseInitiative` reads, a fixed
 * list of fields without a name.
 */
import type { EuActRail, EuActSummary, EuConsultation } from '../../../shared/types/eu'
import { euActAdopter, euUmsetzungWindow, isCommissionDirective } from '../../../shared/utils/eu'
import { consultationPeriodsOf } from '../../../shared/utils/euPortal'
import { todayIso } from '../../../shared/utils/format'
import { createFactStore, type StoreEntry, type StoreFile } from '../cache/factStore'
import { withinBudget } from '../http/budget'
import { failureReason } from '../upstream/failureReason'
import { UpstreamHttpError } from '../upstream/fetch'
import { directivesToTranspose, railOf } from './cellarService'
import { PORTAL_FIRST_YEAR } from './haveYourSay'
import { consultationOf, readConsultation } from './portalService'

/**
 * Bumped with what a stored proof rests on: the fields `parseInitiative`
 * takes and a page reads, the join by COM number, the rule what proves a
 * consultation. Apart from `PORTAL_READER_VERSION`, which also rises for the
 * list of open windows: each bump here costs the portal the whole first run.
 */
const CONSULTATION_READER_VERSION = 1

/** The one file's key: every act under its CELEX. */
const FILE = 'akte'

const store = createFactStore<EuConsultation>({
  subdir: 'eu-konsultation',
  shape: 1,
  readerVersion: CONSULTATION_READER_VERSION,
  label: 'eu-konsultation',
  keyPattern: /^akte$/,
})

/** How long an answer that proves nothing stands before the portal is asked again. */
export const ASK_AGAIN_MS = 30 * 24 * 60 * 60 * 1000

/** So many failures in a row end a run: the Cellar or the portal is down, or its answers changed. */
const FAILURES_IN_A_ROW = 3

/** So many numbers refused before the portal answered one end a run: it refuses the monitor, not a number. */
const REFUSALS_WITHOUT_ANSWER = 5

/** Whether the Commission's portal proves a period for feedback before the proposal. */
export const isProven = (c: EuConsultation): boolean => c.state === 'gefunden' && consultationPeriodsOf(c.initiative).length > 0

/**
 * Whether the run ahead leaves an act alone: proven for good, or asked within
 * the month. Without a proposal's number the portal was never asked, and the
 * Cellar names it another day (`cellarDossier.ts`, „ONE ADDRESS, SEVERAL STATES").
 */
export function isSettled(entry: StoreEntry<EuConsultation> | undefined, now: number): boolean {
  if (!entry || entry.fact.state === 'kein-vorschlag') return false
  if (isProven(entry.fact)) return true
  const age = now - Date.parse(entry.readAt)
  return age >= 0 && age < ASK_AGAIN_MS
}

/** Whether every period of the initiative was over on the day it was read: then nothing on file can have moved since. */
const isOver = ({ fact, readAt }: StoreEntry<EuConsultation>): boolean =>
  fact.state === 'gefunden' && fact.initiative.publications.every((p) => p.feedbackEnd === null || p.feedbackEnd < readAt.slice(0, 10))

/** The file, read once per process; every writer changes this one object. */
let held: Promise<StoreFile<EuConsultation>> | null = null
const fileOf = () => (held ??= store.load(FILE).then((file) => file ?? store.empty()))

/** One write after the other, so an older state never lands over a newer one. */
let writing: Promise<unknown> = Promise.resolve()

/** Files an answer; a proof a page filed while a run was on is never replaced by less. */
async function keep(celex: string, fact: EuConsultation): Promise<void> {
  const file = await fileOf()
  const entry = file.entries[celex]
  if (entry && isProven(entry.fact) && !isProven(fact)) return
  file.entries[celex] = { fingerprint: celex, readAt: new Date().toISOString(), fact }
  writing = writing.then(() => store.save(FILE, file))
  await writing
}

/** The acts whose consultation is proven. One that is not among them is unproven, never „without a consultation". */
export async function provenConsultations(): Promise<ReadonlySet<string>> {
  const { entries } = await fileOf()
  return new Set(Object.keys(entries).filter((celex) => isProven(entries[celex]!.fact)))
}

/**
 * The consultation behind an adopted act, for its page: the proof on file,
 * else the portal's answer today, waited for `budgetMs`. A proof on file
 * outlasts a Cellar that does not name the proposals (`rail` null) and a
 * portal that does not answer. Null where there is nothing to ask about: an
 * act of the Commission has no proposal, and without the procedure the
 * proposals are unknown.
 */
export async function consultationOfAct(celex: string, rail: EuActRail | null, budgetMs: number): Promise<EuConsultation | null> {
  if (rail?.adoptedBy === 'kommission') return null
  const entry = (await fileOf()).entries[celex]
  const proof = entry && isProven(entry.fact) ? entry : null
  if (proof && isOver(proof)) return proof.fact
  if (!rail?.procedure) return proof?.fact ?? null
  const today = await withinBudget(askAndKeep(celex, referencesOf(rail)), budgetMs)
  if (today && (isProven(today) || !proof)) return today
  return proof?.fact ?? { state: 'ungelesen', reference: null }
}

const referencesOf = (rail: EuActRail): (string | null)[] => (rail.procedure?.proposals ?? []).map((p) => p.reference)

async function askAndKeep(celex: string, references: readonly (string | null)[]): Promise<EuConsultation> {
  const read = await consultationOf(references)
  if (isProven(read)) await keep(celex, read)
  return read
}

/** What a run ahead did, for the log. */
export interface AheadReport {
  /** Acts of the lists that can have had a consultation. */
  total: number
  /** Of them settled before the run. */
  settled: number
  /** Asked, and the answer kept. */
  read: number
  failed: number
  /** Why the run ended before its last act, for the log; null where it did not. */
  stopped: string | null
}

let running: Promise<AheadReport> | null = null

/** Acts a run could not read, asked last in the next: three that fail every time must not keep the rest from being read. */
const failedBefore = new Set<string>()

/**
 * Reads what the lists do not know yet: the directives to transpose, then
 * `others`, the acts of the map's two lists. One run at a time.
 */
export function readConsultationsAhead(others: readonly Pick<EuActSummary, 'celex' | 'title'>[]): Promise<AheadReport> {
  return (running ??= runAhead(others).finally(() => { running = null }))
}

/**
 * The acts of the three lists whose rows draw the station and whose proposal
 * the portal can hold. An act of the Commission has neither; one older than
 * the portal had its proposal before it, so asking the Cellar for the number
 * would only confirm that.
 */
async function actsToAsk(others: readonly Pick<EuActSummary, 'celex' | 'title'>[]): Promise<string[]> {
  const window = euUmsetzungWindow(todayIso())
  const directives = await directivesToTranspose(window.from, window.to)
  if (!directives) console.warn('[eu-konsultation] Cellar: Liste der Richtlinien nicht gelesen')
  const celexes = new Set([
    ...(directives ?? []).filter((d) => !isCommissionDirective(d.form)).map((d) => d.celex),
    ...others.filter((a) => euActAdopter(a.title) !== 'kommission').map((a) => a.celex),
  ])
  return [...celexes].filter((celex) => Number(celex.slice(1, 5)) >= PORTAL_FIRST_YEAR)
}

async function runAhead(others: readonly Pick<EuActSummary, 'celex' | 'title'>[]): Promise<AheadReport> {
  const celexes = await actsToAsk(others)
  const { entries } = await fileOf()
  const unsettled = celexes.filter((celex) => !isSettled(entries[celex], Date.now()))
  const open = [...unsettled.filter((c) => !failedBefore.has(c)), ...unsettled.filter((c) => failedBefore.has(c))]
  const report: AheadReport = { total: celexes.length, settled: celexes.length - open.length, read: 0, failed: 0, stopped: null }

  /** Refused numbers, noted at the end; those refused for the first time count towards `REFUSALS_WITHOUT_ANSWER`. */
  const refused: string[] = []
  let newlyRefused = 0
  let portalAnswered = false
  let inARow = 0
  let reason = ''
  for (const celex of open) {
    try {
      const rail = await railOf(celex)
      if (!rail) throw new Error('Cellar: kein Verfahren gelesen')
      const read = await readConsultation(referencesOf(rail))
      await keep(celex, read)
      if (read.state === 'gefunden' || read.state === 'nicht-gefunden') portalAnswered = true
      failedBefore.delete(celex)
      report.read++
      inARow = 0
    } catch (err) {
      const status = err instanceof UpstreamHttpError ? err.status : null
      if (status === 406) {
        refused.push(celex)
        inARow = 0
        if (entries[celex]?.fact.state !== 'ungelesen') newlyRefused++
        if (portalAnswered || newlyRefused < REFUSALS_WITHOUT_ANSWER) continue
        report.stopped = 'das Portal lehnt jede Nummer ab'
        break
      }
      report.failed++
      failedBefore.add(celex)
      reason = failureReason(err)
      if (status === 403 || status === 429) report.stopped = 'das Portal weist den Monitor ab'
      else if (++inARow >= FAILURES_IN_A_ROW) report.stopped = `${FAILURES_IN_A_ROW} Fehler in Folge`
      if (report.stopped) break
    }
  }

  for (const celex of refused) {
    if (portalAnswered || !report.stopped) {
      await keep(celex, { state: 'ungelesen', reference: null })
      failedBefore.delete(celex)
      report.read++
    } else {
      failedBefore.add(celex)
      report.failed++
      reason = 'HTTP 406'
    }
  }
  if (open.length) console.info(`[eu-konsultation] ${report.read} von ${open.length} Rechtsakten gelesen, ${refused.length} Nummern abgelehnt`)
  if (report.failed) console.warn(`[eu-konsultation] ${report.failed} nicht gelesen${report.stopped ? `, abgebrochen (${report.stopped})` : ''}:`, reason)
  return report
}
