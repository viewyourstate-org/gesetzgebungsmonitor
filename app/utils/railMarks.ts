/**
 * How a rail draws its stations: the dot of each and the segment into the next.
 * One place for the three rails of the detail pages (`SpineRail`,
 * `AnliegenRail`, `EuRail`), for the margin that repeats them in small
 * (`ChapterNav`) and for the strip on a list's row (`EntryPathStrip`), so
 * what a dot says on the card it says beside the text and in the list.
 *
 * Until 27.12.2026 each rail decided and coloured its own marks, three times
 * the same grammar in three spellings. What a rail knows of its stations
 * stays its own; here it is reduced to what is drawn.
 *
 * Pure module: no Nuxt auto-imports.
 */
import type { AnliegenRailRow } from './anliegenView'
import type { EuRailStation } from './euRail'
import { beyondJoinEnd, markedStation, type Station, type StationId } from './rail'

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

/**
 * The same marks lying down, 8 px a dot: the strip of a list's row
 * (`EntryPathStrip`; its dots and lines are `entryPath.ts`'s).
 *
 * TWO RINGS OF THE RAIL ARE CHANGED FOR THE SIZE. The strip lies on the
 * row's own ground, white or the page's, at rest and hovered, and the rail's
 * `baseline` ring stays under 3:1 on each of them
 * (`tests/entryPath.test.ts` computes it): at 8 px a dot's ring is all that
 * sets it off. So a hollow dot has an ink ring, half as thick as the marked
 * dot's: yellow against white alone would not part the two.
 */
export const RAIL_DOT_SMALL: Record<RailDot, string> = {
  marked: 'border-2 border-ink bg-mark forced-colors:bg-[Highlight]',
  reached: 'bg-ink forced-colors:bg-[CanvasText]',
  hollow: 'border border-ink bg-surface',
}

/**
 * The pale line is `fill-mid`, as in the margin (`ChapterNav`): the card's
 * `hairline` is 1.2:1 on the page, and `fill-mid` keeps 3:1 on each of the
 * row's four grounds (theme.css). The unknown one is a border on the same
 * 2 px high box as the other two.
 */
export const RAIL_SEGMENT_SMALL: Record<RailSegment, string> = {
  walked: 'bg-ink forced-colors:bg-[CanvasText]',
  pale: 'bg-fill-mid forced-colors:bg-[GrayText]',
  unknown: 'border-t-2 border-dotted border-ink-muted',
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
  /** Nobody can tell whether the text got here: the monitor has no record of it (state `unknown`), or stopped following the text before it (`beyondJoinEnd`). The way in and the way out are unknown. */
  unknown?: boolean
}

/**
 * The segment into the next station is ink once that one has been reached, so
 * the line and the dots can never disagree about how far the text got —
 * except out of the Begutachtung of a law without a draft (`Station.trail`):
 * the path did not run through it (pale, `not-walked`), or nobody can tell
 * whether it did (pale and dashed, `unknown`). Neither takes a warning
 * colour, because „ohne Begutachtung" is a fact of the procedure and no
 * reproach, and on the card neither says it alone: the facts do.
 *
 * Unknown too is the way into and out of a station the monitor has no record
 * of, or one past the row where it stopped following the text
 * (`Station.joinEnd`): until 28.12.2026 it was pale there, a station not
 * reached, while the row of a list drew the same station as unknown.
 */
function segmentInto(step: RailStep, next: RailStep): RailSegment {
  if (step.trail === 'not-walked') return 'pale'
  if (step.trail === 'unknown' || step.unknown || next.unknown) return 'unknown'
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
  return marksOf(stations.map(({ id, name, state, trail }, i) => ({
    id,
    name,
    href: anchors?.[id],
    marked: id === marked,
    reached: state === 'done' || state === 'current',
    filled: state === 'done',
    trail,
    unknown: state === 'unknown' || beyondJoinEnd(stations, i),
  })))
}

/** The marks of an Anliegen's steps (`AnliegenRail`). */
export const anliegenMarks = (rows: readonly AnliegenRailRow[]): RailMark[] =>
  marksOf(rows.map(({ id, name, href, marked, state }) => ({ id, name, href, marked, reached: state !== 'open' })))

/**
 * The marks of an EU act's stations (`EuRail`). Every station of an adopted
 * act was reached but a „Konsultation" nobody can prove
 * (`EuRailStation.unknown`); on an initiative's page the ones after the
 * Commission are not (`EuRailStation.ahead`), and such a station has no
 * section to lead to. Until 01.01.2027 the unproven one was filled, over a
 * sentence that said it could not be read.
 */
export const euMarks = (stations: readonly EuRailStation[]): RailMark[] =>
  marksOf(stations.map(({ id, name, anchor, current, ahead, unknown }) => ({ id, name, href: ahead ? null : anchor, marked: current, reached: !ahead && !unknown, unknown })))
