/**
 * The rules of the navigation beside a detail page's column (`ChapterNav`):
 * when it shows, the rows it lists, and the chapter it marks.
 * Pure module, no DOM types: the tests run it without one.
 */
import type { RailMark } from './railMarks'

/**
 * It shows once the page's head, the state card included, has left the
 * window at its top, and only where there is a choice: one chapter is no
 * navigation.
 */
export const chapterNavShown = (chapters: number, headPassed: boolean): boolean => headPassed && chapters > 1

/** What the order asks of a chapter's element. */
interface Placed { compareDocumentPosition(other: Placed): number }

/** `Node.DOCUMENT_POSITION_FOLLOWING`. */
const FOLLOWING = 4

/**
 * The page's order, not the order of registration: a chapter that a `v-if`
 * brings in later registers last, wherever it stands.
 */
export const inPageOrder = <T extends { readonly el: Placed }>(chapters: Iterable<T>): T[] =>
  [...chapters].sort((a, b) => (a.el.compareDocumentPosition(b.el) & FOLLOWING ? -1 : 1))

/** One row: a station of the state card's rail, or a chapter that is none (no `dot`). */
export interface NavRow<C> extends Pick<RailMark, 'name' | 'href' | 'segment'> {
  key: string
  dot: RailMark['dot'] | null
  /** The chapter the row stands for, marked while it is in view; null for a station without one. */
  chapter: C | null
}

/**
 * The stations in the rail's order and under its names. A chapter that is no
 * station stands below them (a draft's further laws), or above them where it
 * opens the page (a Land's law's „Das Gesetz"): there the row in view would
 * otherwise start at the bottom and jump to the top. Without a rail, the
 * chapters alone.
 *
 * A CHAPTER BELONGS TO ONE STATION, or two rows would be in view at once:
 * the station that links to its top, else the first one that links into it.
 * A motion's Begutachtung links to the committee's Stellungnahmen inside
 * „Im Parlament", which is the station „Parlament"'s.
 */
export function chapterNavRows<C extends { readonly id: string; readonly heading: string }>(
  marks: readonly RailMark[],
  /** In page order. */
  chapters: readonly C[],
  /** Whether the chapter contains the element with this id. */
  contains: (chapter: C, id: string) => boolean,
): NavRow<C>[] {
  const stationOf = new Map(chapters.map((c) => [
    c,
    marks.find((m) => m.href === `#${c.id}`) ?? marks.find((m) => m.href?.startsWith('#') && contains(c, m.href.slice(1))),
  ]))
  const stations = marks.map(({ id, ...mark }): NavRow<C> => ({
    ...mark,
    key: `station-${id}`,
    chapter: chapters.find((c) => stationOf.get(c)?.id === id) ?? null,
  }))
  const others = (list: readonly C[]) => list.filter((c) => !stationOf.get(c)).map((c): NavRow<C> =>
    ({ key: c.id, name: c.heading, href: `#${c.id}`, dot: null, segment: null, chapter: c }))
  const first = Math.max(chapters.findIndex((c) => stationOf.get(c)), 0)
  return [...others(chapters.slice(0, first)), ...stations, ...others(chapters.slice(first))]
}

/**
 * The line a chapter's top passes to become the one in view, as a share of
 * the window's height. Low enough that a chapter jumped to, which lands
 * 24 px under the window's top (`scroll-mt-6`), has passed it; high enough
 * that a short chapter's successor has not.
 */
export const READING_LINE = 0.2

/**
 * Which chapter is in view, by index; -1 above the first one.
 *
 * The last chapter whose top has passed the reading line. Chapters at the
 * page's end can be too short to ever reach it, so two cases go before: at
 * the page's very end it is the last chapter, and the chapter a link was
 * just followed to is marked wherever it came to stand, as long as its top
 * is in the window.
 */
export function chapterInView(
  /** Each chapter's top, in px from the window's top, in page order. */
  tops: readonly number[],
  { height, atEnd, followed }: { height: number; atEnd: boolean; followed: number },
): number {
  const top = tops[followed]
  if (top !== undefined && top >= 0 && top < height) return followed
  if (atEnd) return tops.length - 1
  return tops.findLastIndex((t) => t <= height * READING_LINE)
}
