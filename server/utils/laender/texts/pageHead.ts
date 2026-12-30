/**
 * The running head some drafts print over every page (30.12.2026): the Zahl
 * and the state of the draft, one or two lines, now and then with the page's
 * number behind them. Read as text it stood wherever the law runs over a
 * page's end: „… realisierbar ist. Beilage zu IKD-2024-115940/75 Stand:
 * 19.08.2026" (Oberösterreich, v560198), „… 25 Euro. Stand: Begutachtung"
 * (Niederösterreich), „GZ: 1083557-2026 1 von 9" / „Stand: 16. Dezember
 * 2026", „MA58-1668854-2025", „821297/2026" / „15. September 2026" (Wien).
 */
const DAY = String.raw`\d{1,2}\. ?(?:\d{1,2}\.|\p{Lu}\p{Ll}+) ?\d{4}`
const PAGE_OF = String.raw`(?:Seite )?\d+ von \d+`
const HEAD_LINE_RE = new RegExp(String.raw`^(?:${PAGE_OF}|(?:(?:GZ: ?|MA ?\d+-)\d+-\d{4}|\d{5,}\/\d{4}|Beilage zu [A-Z]+-\d{4}-\d+\/\d+|Stand: (?:Begutachtung|${DAY})|Entwurf, Stand ${DAY})(?: ${PAGE_OF})?)$`, 'u')
/** A day alone: part of the head only under another line of it, for a sentence can run over the page's end at a day. */
const DAY_LINE_RE = new RegExp(`^${DAY}$`, 'u')

/** How many of a page's first lines are its running head. */
export function headLines(lines: readonly string[]): number {
  const text = lines.findIndex((line, i) => !HEAD_LINE_RE.test(line) && !(i > 0 && DAY_LINE_RE.test(line)))
  return text < 0 ? lines.length : text
}
