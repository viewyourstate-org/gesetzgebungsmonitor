/**
 * „Gesetzestext seit der Einbringung" counted live, for the Anträge the
 * period's file holds nothing for (maintainer, 22.12.2026: the file for the
 * past, live for the rest; `docs/decisions/lists.md`).
 *
 * The file (`antragAfterMovingFile.ts`) keeps a period as the script counted
 * it on its day: a cold period is some 500 requests, too many for a
 * request. What was decided or promulgated since is a handful of Anträge,
 * most of whose documents the server already fetches for the Antrag's
 * page; `/api/antraege` counts those here, within a budget of its own
 * (`antraegeService.ts`), through the same comparisons the script makes
 * (`measureAfterMoving`, also the script's).
 */
import type { AntragKind, LawStationId, ProcedureRoot } from '#shared/types'
import { annexAsMovedCounts } from '#shared/utils/annexRowGroups'
import type { AfterMoving, AfterMovingStation, AsMovedCounts } from '#shared/utils/antragAfterMoving'
import { todayIso } from '#shared/utils/format'
import { gapDe } from '#shared/utils/gaps'
import { parliamentAnnex } from '../annex/annexSource'
import { getRootLawDiff } from '../diff/lawDiffService'
import { getRootAmendedLaws } from '../lawtext/amendedLawsService'
import { DERIVED_CACHE } from '../cache/base'
import { keepIncompleteFor, type Gathered } from '../cache/gathered'
import { DERIVED_ANALYSIS_TTL_S } from '../cache/ttl'
import { AFTER_MOVING_LATER, afterMovingFromOutcomes, afterMovingLiveKey, errorOutcome, liveFactOf, outcomeOfDiff, type AsMovedNote, type LiveAfterMoving, type StationOutcome } from './antragAfterMovingOutcome'
import { getVorlageTextComparison } from './vorlageTexts'

/** One pair through the comparison the Antrag's page returns; a call that throws is a source that did not answer. */
export async function compareStations(root: ProcedureRoot, from: LawStationId, to: LawStationId): Promise<StationOutcome> {
  try {
    return outcomeOfDiff(await getRootLawDiff(root, from, to), from, to)
  } catch (err) {
    return errorOutcome(err)
  }
}

/** The item an Antrag of either kind is: an Initiativantrag its own (`A`), a committee's motion a Vorlage (`I`). */
export function afterMovingRootOf(gp: string, kind: AntragKind, inr: number): ProcedureRoot {
  return { gp, ityp: kind === 'ausschussantrag' ? 'I' : 'A', inr }
}

/** What `measureAsMoved` found: the counts, or why none (`AsMovedNote`) in the source's or the service's words. */
type AsMovedMeasured = { counts: AsMovedCounts | null; note: AsMovedNote; reason: string | null }

/**
 * Law in force → motion as moved: the Initiativantrag's own
 * Textgegenüberstellung through the function its page reads
 * (`getVorlageTextComparison`), counted as the page counts it
 * (`annexAsMovedCounts`), and only where the page shows it: not where the
 * motion makes a new law (`showsAnnex` in `app/pages/bund/[kind]/[gp]/[inr].vue`,
 * the answer behind `/geltendesrecht`). Whether Parliament publishes one is
 * read off its documents (`parliamentAnnex`, as the service itself does), not
 * off the service's sentence, and before anything is fetched for it.
 *
 * Never throws: this part enriches the row and must not cost it the fact.
 */
async function measureAsMoved(gp: string, inr: number): Promise<AsMovedMeasured> {
  const root = { gp, ityp: 'A' as const, inr }
  try {
    const annex = await parliamentAnnex(gp, inr, 'A')
    if (!annex.html && !annex.pdf) return { counts: null, note: 'none-published', reason: null }
    // Side by side, as the page asks them: the live count waits for both.
    const [laws, comparison] = await Promise.all([getRootAmendedLaws(root), getVorlageTextComparison(root)])
    if (laws.createsNewLaw) return { counts: null, note: 'new-law', reason: null }
    if (!comparison.available) return { counts: null, note: 'unreadable', reason: comparison.unavailableReason }
    const counts = annexAsMovedCounts(comparison.rows)
    return { counts, note: counts ? 'counted' : 'no-change', reason: null }
  } catch (err) {
    return { counts: null, note: 'error', reason: String((err as Error)?.message ?? err).slice(0, 200) }
  }
}

/**
 * `measureAsMoved` within `withinMs`, for the live count: `/api/antraege`
 * waits a few seconds for a motion's count (`antraegeService.ts`), and a
 * slow Textgegenüberstellung must not take the comparison's lines with it.
 * Late is the note `error`: the fact goes out with the units as moved, is
 * kept five minutes (`NOT_COUNTED_MS`) and asked again, by when the reading
 * that went on in the background is in the cache.
 */
async function measureAsMovedWithin(gp: string, inr: number, withinMs: number): Promise<AsMovedMeasured> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<AsMovedMeasured>((resolve) => {
    timer = setTimeout(() => resolve({ counts: null, note: 'error', reason: `nicht innerhalb von ${withinMs} ms` }), withinMs)
  })
  try {
    return await Promise.race([measureAsMoved(gp, inr), late])
  } finally {
    clearTimeout(timer)
  }
}

/** How long the live count waits for a motion's Textgegenüberstellung. */
const AS_MOVED_LIVE_MS = 3_000

/**
 * One Antrag's steps and its fact: the text as moved against each later
 * station, one after the other; then Ausschussfassung → Plenarfassung
 * where the committee's text was compared and the plenary's exists.
 * A committee's motion (`ityp: 'I'`, 22.12.2026) is moved as its record's
 * own text (`rv`) and is the committee's text: no step of a committee
 * after it, so that station is absent by construction, never compared.
 * `promulgated`: RIS names its Kundmachung. Then „no later text" would be
 * false (368 and 441 d.B. XXVII, 676 d.B. XXVI: a record that links no
 * text of the law), so it is a gap, never dropped in silence; „Nicht
 * lesbar", since a record that links no document proves no absence.
 *
 * Beside a comparison, an Initiativantrag's Textgegenüberstellung
 * (`measureAsMoved`): its counts as `asMoved` on the fact, or in
 * `asMovedNote` why there are none, with the source's or the service's own
 * words in `asMovedReason`. A committee's motion has none
 * (`vorlageTexts.ts`), and a row without a comparison has no lines.
 * `asMovedWithinMs`: the live count's limit for that part
 * (`measureAsMovedWithin`); the script gives none and waits.
 */
export async function measureAfterMoving(root: ProcedureRoot, promulgated: boolean, asMovedWithinMs?: number): Promise<{
  at: Record<AfterMovingStation, StationOutcome>
  committeeToPlenary: StationOutcome | null
  fact: AfterMoving | null
  asMovedNote: AsMovedNote
  asMovedReason: string | null
}> {
  const committee = root.ityp === 'I'
  const from: LawStationId = committee ? 'rv' : 'antrag'
  const at = {} as Record<AfterMovingStation, StationOutcome>
  for (const to of AFTER_MOVING_LATER) {
    at[to] = committee && to === 'ausschuss'
      ? { kind: 'absent', reason: 'Der Ausschussantrag ist der Text des Ausschusses.' }
      : await compareStations(root, from, to)
  }
  const committeeToPlenary = at.ausschuss.kind === 'compared' && at.plenum.kind !== 'absent' ? await compareStations(root, 'ausschuss', 'plenum') : null
  const fact = afterMovingFromOutcomes(at, committeeToPlenary)
  if (fact?.kind === 'compared' && root.ityp === 'A') {
    const { counts, note, reason } = asMovedWithinMs === undefined ? await measureAsMoved(root.gp, root.inr) : await measureAsMovedWithin(root.gp, root.inr, asMovedWithinMs)
    return { at, committeeToPlenary, fact: counts ? { ...fact, asMoved: counts } : fact, asMovedNote: note, asMovedReason: reason }
  }
  return {
    at,
    committeeToPlenary,
    asMovedNote: 'not-asked',
    asMovedReason: null,
    fact: fact?.kind === 'noLaterText' && promulgated
      ? { kind: 'gap', reason: gapDe('unreadable', 'der Text der Kundmachung; der Datensatz des Parlaments verknüpft ihn bei diesem Antrag nicht.') }
      : fact,
  }
}

/**
 * How long a count that did not come is kept: a source that failed is not
 * asked again on every view of the list, each Antrag being three or four
 * comparisons (branch review, 22.12.2026).
 */
const NOT_COUNTED_MS = 5 * 60_000

/**
 * The count, kept a day as every comparison is (`law-diff` beneath it).
 * Keyed by the Kundmachung too (`afterMovingLiveKey`): one found later is
 * counted afresh. No count where a source failed, nor where RIS names the
 * Kundmachung and the comparison does not have it yet (Parliament's record
 * not yet linked, or `law-diff` still holding the day before it): a count
 * that stops at the Plenarfassung of a promulgated law is the state the
 * file's entries are dropped for (`afterMovingEntryFor`). Neither is kept
 * longer than `NOT_COUNTED_MS`, nor is a count whose Textgegenüberstellung
 * a source did not give: it is shown, with the units as moved in line 1, and
 * asked again.
 */
const readAfterMovingLive = defineCachedFunction(
  async (gp: string, kind: AntragKind, inr: number, promulgation: string | null): Promise<Gathered<LiveAfterMoving | null>> => {
    const { at, fact, asMovedNote } = await measureAfterMoving(afterMovingRootOf(gp, kind, inr), promulgation !== null, AS_MOVED_LIVE_MS)
    const counted = liveFactOf(fact, at.bgbl, promulgation)
    return { value: counted.fact ? { fact: counted.fact, on: todayIso() } : null, complete: counted.settled && asMovedNote !== 'error' }
  },
  {
    name: 'antrag-after-moving-live',
    base: DERIVED_CACHE,
    getKey: afterMovingLiveKey,
    maxAge: DERIVED_ANALYSIS_TTL_S,
    swr: false,
    validate: keepIncompleteFor(NOT_COUNTED_MS),
  },
)

/** The Antrag's fact counted now, or null where a source failed. `promulgation`: its BGBl number, null before. */
export async function countAfterMovingLive(gp: string, kind: AntragKind, inr: number, promulgation: string | null): Promise<LiveAfterMoving | null> {
  return (await readAfterMovingLive(gp, kind, inr, promulgation)).value
}
