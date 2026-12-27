/**
 * The two rules of the navigation beside a detail page's column
 * (`ChapterNav`): the order of its links, and the chapter it marks.
 * Pure module, no DOM types: the tests run it without one.
 */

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
