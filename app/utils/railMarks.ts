/**
 * How a rail draws its stations: the dot of each and the segment into the next.
 * One place for the three rails of the detail pages (`SpineRail`,
 * `AnliegenRail`, `EuRail`) and for the margin that repeats them in small
 * (`ChapterNav`), so what a dot says on the card it says beside the text.
 *
 * Until 27.12.2026 each rail decided and coloured its own marks, three times
 * the same grammar in three spellings. What a rail knows of its stations
 * stays its own; here it is reduced to what is drawn.
 *
 * Pure module: no Nuxt auto-imports.
 */
import type { AnliegenRailRow } from './anliegenView'
import type { EuRailStation } from './euRail'
import { markedStation, type Station, type StationId } from './spine'

/** The station the text is on, one it passed, one it did not reach. */
export type RailDot = 'marked' | 'reached' | 'hollow'

/** The way into the next station: walked, not walked, or nobody can tell. */
export type RailSegment = 'walked' | 'pale' | 'unknown'

/** One station, ready to draw. */
export interface RailMark {
  id: string
  name: string
  /** The station's section on the page, „#entwurf"; null where the page renders none. */
  href: string | null
  dot: RailDot
  /** Null after the last station, which has nothing to connect to. */
  segment: RailSegment | null
}

/**
 * The classes of a dot and of a segment; size and place are the caller's.
 *
 * FORCED COLOURS replace every ground with the window's own, so a filled dot
 * would read as a hollow one and a segment would vanish. The system's colours
 * are kept, and each mark that is a ground names one (27.12.2026).
 */
export const RAIL_DOT: Record<RailDot, string> = {
  marked: 'border-ink bg-mark forced-colors:bg-[Highlight]',
  reached: 'border-ink bg-ink forced-colors:bg-[CanvasText]',
  hollow: 'border-baseline bg-surface',
}

/** The unknown one is a 2 px left border on the same 2 px wide box, so every segment keeps one geometry. */
export const RAIL_SEGMENT: Record<RailSegment, string> = {
  walked: 'bg-ink forced-colors:bg-[CanvasText]',
  pale: 'bg-hairline forced-colors:bg-[GrayText]',
  unknown: 'border-l-2 border-dashed border-hairline',
}

/** A station as far as its marks ask. */
interface RailStep {
  id: string
  name: string
  href?: string | null
  /** The one yellow dot: where the text is, or the last station it reached. */
  marked: boolean
  /** The text got here: the segment into it is ink. */
  reached: boolean
  /** Whether its dot is filled, where a rail's rule for that is narrower than `reached` (`spineMarks`). */
  filled?: boolean
  trail?: Station['trail']
}

/**
 * The segment into the next station is ink once that one has been reached, so
 * the line and the dots can never disagree about how far the text got —
 * except out of the Begutachtung of a law without a draft (`Station.trail`):
 * the path did not run through it (pale, `not-walked`), or nobody can tell
 * whether it did (pale and dashed, `unknown`). Neither takes a warning
 * colour, because „ohne Begutachtung" is a fact of the procedure and no
 * reproach, and on the card neither says it alone: the facts do.
 */
function segmentInto(step: RailStep, next: RailStep): RailSegment {
  if (step.trail === 'not-walked') return 'pale'
  if (step.trail === 'unknown') return 'unknown'
  return next.reached ? 'walked' : 'pale'
}

const marksOf = (steps: readonly RailStep[]): RailMark[] => steps.map((step, i) => {
  const next = steps[i + 1]
  return {
    id: step.id,
    name: step.name,
    href: step.href ?? null,
    dot: step.marked ? 'marked' : (step.filled ?? step.reached) ? 'reached' : 'hollow',
    segment: next ? segmentInto(step, next) : null,
  }
})

/**
 * The marks of a draft's or a law's stations (`SpineRail`), with the
 * sections the page renders for them. Only a station that is `done` is
 * filled: a second `current` one behind the marked (a Vorlage in the house
 * while the Frist still runs) keeps its ring, as the rail drew it before the
 * marks moved here, and as a list's strip draws it (`dotShapeOf`).
 */
export function spineMarks(stations: Station[], anchors?: Partial<Record<StationId, string>>): RailMark[] {
  const marked = markedStation(stations)
  return marksOf(stations.map(({ id, name, state, trail }) => ({
    id,
    name,
    href: anchors?.[id],
    marked: id === marked,
    reached: state === 'done' || state === 'current',
    filled: state === 'done',
    trail,
  })))
}

/** The marks of an Anliegen's steps (`AnliegenRail`). */
export const anliegenMarks = (rows: readonly AnliegenRailRow[]): RailMark[] =>
  marksOf(rows.map(({ id, name, href, marked, state }) => ({ id, name, href, marked, reached: state !== 'open' })))

/**
 * The marks of an EU act's stations (`EuRail`). Every station of an adopted
 * act was reached; on an initiative's page the ones after the Commission are
 * not (`EuRailStation.ahead`), and such a station has no section to lead to.
 */
export const euMarks = (stations: readonly EuRailStation[]): RailMark[] =>
  marksOf(stations.map(({ id, name, anchor, current, ahead }) => ({ id, name, href: ahead ? null : anchor, marked: current, reached: !ahead })))
