/**
 * Steiermark's side-by-side Textgegenüberstellung, „Geltende Fassung" |
 * „Vorgeschlagene Fassung" (23.12.2026): the Bund's template, read by the
 * Bund's reader (`annex/annexPdf.ts`) as Salzburg's is. The survey of
 * 24.11.2026 saw five documents, all in one column and in colour
 * (`landTguColour.ts`), and none of this form: 29 of the 36 documents of the
 * XIX. period (since 2025) have it, none of 21 older ones. What the Bund's
 * reader has to be told of it:
 *
 * A § STANDS ALONE ON ITS LINE, centred in its column, without a full stop,
 * and its heading below it. „§ 5 Rechte an Fischwässern" on one line is the
 * table of contents, which most of these documents print, or a citation;
 * read as §§, its entries ran into the §§ themselves and RIS confirmed none
 * of them (Fischereigesetz, 22.05.2025: 22 of 40 §§).
 *
 * A DIVISION'S HEADING STANDS ABOVE THE § and says where in the law it is:
 * „2. Abschnitt Landesarchiv" over § 4, with § 3, where that division opens,
 * left out. RIS prints a division over its first § only, so the same line in
 * both columns is taken for orientation and not as the §'s text. The same
 * where the § below is left out too: „[…]", then the names of the divisions
 * passed over, then „[…]" (Raumordnungsgesetz, 08.08.2025, § 14).
 *
 * BEFORE ABOUT THE MIDDLE OF 2013 RIS keeps few of the versions a later
 * novel replaced (29.12.2026: 8,738 documents of Styrian law in force on a
 * day of 2005, 14,118 in July 2013, level from then on). The text in force of
 * a draft from June 2008 on is therefore often one RIS does not hold, and the
 * § is withheld: a gap of the archive, not a fault of this reader. Of the 79
 * drafts from before June 2015 with a Textgegenüberstellung 38 show 309 §§,
 * 1,282 are withheld, half of them for want of RIS's text (29.12.2026).
 */
import type { AnnexPage } from '../annex/annexPdf'
import { DIVISION_NAME, isTitleLine, rowsOfItems, textEdges, TITLE_LINES, type ColumnRow } from './landTgu'

/** The two columns' items of a page. */
const columnsOf = (page: AnnexPage): AnnexPage['items'][] => [page.items.filter((i) => i.x < page.width / 2), page.items.filter((i) => i.x >= page.width / 2)]

/**
 * The pages as the Bund's reader takes them: a designation that is all of
 * its column's line gets the full stop that opens a § there („§ 64" →
 * „§ 64."); one with text beside it stays as it is and opens none.
 */
export function stmkColumnPages(pages: readonly AnnexPage[]): AnnexPage[] {
  return pages.map((page) => {
    const swap = new Map<AnnexPage['items'][number], AnnexPage['items'][number] | null>()
    for (const column of columnsOf(page)) {
      const inked = column.filter((i) => i.text.trim() !== '')
      for (const sign of inked) {
        if (!sign.text.trim().startsWith('§') || swap.has(sign)) continue
        const line = inked.filter((i) => Math.abs(i.y - sign.y) < 2).sort((a, b) => a.x - b.x)
        const number = /^§(\d+[a-z]*)$/.exec(line.map((i) => i.text).join('').replace(/\s+/g, ''))?.[1]
        if (!number) continue
        const last = line.at(-1)!
        for (const i of line) swap.set(i, null)
        swap.set(line[0]!, { ...line[0]!, width: last.x + last.width - line[0]!.x, text: `§ ${number}.` })
      }
    }
    return { ...page, items: page.items.flatMap((i) => (swap.has(i) ? (swap.get(i) ? [swap.get(i)!] : []) : [i])) }
  })
}

/** The titles the document prints under each §'s designation, by the §'s number: a package prints a „§ 5" per law. */
type TitlesUnder = ReadonlyMap<string, readonly string[]>

/** A designation alone on its line, as `stmkColumnPages` sets it: „§ 64.". */
const DESIGNATION_RE = /^§\s*(\d+[a-z]*)\.$/

/** A column's lines from the top: their text and where they stand. */
function linesOf(column: AnnexPage['items']): { raw: string; x0: number; x1: number }[] {
  return rowsOfItems(column).map((items) => {
    const [first, last] = [items[0]!, items.at(-1)!]
    return { raw: items.map((i) => i.text).join('').trim(), x0: first.x, x1: last.x + last.width }
  })
}

/**
 * The title under each designation of the pages `stmkColumnPages` gives. It
 * is told by where it stands, as in the one-column documents (`isTitleLine`,
 * `headedLines`); once the reader has joined the lines, „Ziel Ziel dieses
 * Gesetzes ist …" does not say where the title ends (30.12.2026).
 */
export function titlesUnder(pages: readonly AnnexPage[]): TitlesUnder {
  const titles = new Map<string, string[]>()
  for (const side of [0, 1] as const) {
    const columns = pages.map((page) => linesOf(columnsOf(page)[side]!))
    const edges = textEdges(columns.flat())
    if (!edges) continue
    for (const lines of columns) {
      lines.forEach((line, at) => {
        const number = DESIGNATION_RE.exec(line.raw)?.[1]
        if (!number) return
        const next = lines.findIndex((l, i) => i > at && DESIGNATION_RE.test(l.raw))
        const below = lines.slice(at + 1, Math.min(at + 2 + TITLE_LINES, next < 0 ? lines.length : next))
        const text = below.findIndex((l) => !/\p{L}/u.test(l.raw) || !isTitleLine(l, edges, (line.x0 + line.x1) / 2))
        // Titles down to the column's end: the text is on the next page.
        const n = Math.max(text < 0 && below.length <= TITLE_LINES ? below.length : text, below.findIndex((l) => /^\(1\)/.test(l.raw)))
        if (n > 0) titles.set(number, [...(titles.get(number) ?? []), below.slice(0, n).map((l) => l.raw).join(' ')])
      })
    }
  }
  return titles
}

/** Two printings of one title, whatever the line breaks did to its spaces and hyphens. */
const unbroken = (text: string) => text.replace(/[\s\u00AD-]+/g, '')
/** The longest a line of `columnParagraphs` may be and still be read as the § above its designation. */
const TITLE_LENGTH = 120

/** How many of the words from the first on spell `title`; 0 where they begin otherwise. No further than the title is long: the words are the whole §'s. */
function wordsSpelling(title: string, words: readonly string[]): number {
  let read = ''
  for (let k = 0; k < words.length && read.length < title.length; k++) {
    read += unbroken(words[k]!)
    if (read === title) return k + 1
  }
  return 0
}

/** A § with the title it prints below its designation above it, where the Bund's template has it and `columnParagraphs` looks for it. */
function titleAbove(text: string, titles: TitlesUnder): string {
  const [above, own] = atDesignation(text)
  const m = /^§\s*(\d+[a-z]*)\.\s*/.exec(own)
  if (!m) return text
  const words = own.slice(m[0].length).split(/\s+/)
  let end = 0
  for (const title of titles.get(m[1]!) ?? []) {
    // The longest: „Verfahren" and „Verfahren bei Gefahr" may be the titles of two laws' § 5.
    end = Math.max(end, wordsSpelling(unbroken(title), words))
  }
  const over = [above, ...words.slice(0, end)].filter(Boolean).join(' ')
  return end && end < words.length && over.length <= TITLE_LENGTH ? `${over} ${m[0].trim()} ${words.slice(end).join(' ')}` : text
}

/** A column's text of a § in two: what stands above its designation, and the § from its designation on. */
function atDesignation(text: string): [above: string, rest: string] {
  const at = /§\s*\d+[a-z]*\./.exec(text)?.index ?? 0
  return [text.slice(0, at).replace(/\s+/g, ' ').trim(), text.slice(at)]
}

/** After an omission, the headings of divisions whose §§ are left out — up to the column's end, and with no Absatz of a § in it. */
const DIVISIONS_AFTER_OMISSION_RE = new RegExp(String.raw`(?<=(?:…|\.\.\.)\]?)\s+(?:${DIVISION_NAME}|(?:Teil|TEIL|Hauptstück|HAUPTSTÜCK|Abschnitt|ABSCHNITT|Unterabschnitt)\s+(?:\d+|[IVXL]+)[a-z]?)(?=\s)(?!.*\(\d).*$`, 'su')

/** Both columns without those headings, where they print the same ones — each may leave out more behind them („[…] […]" beside „[…]", 5b05a145, § 80b). */
function withoutDivisionsAfter(old: string, proposed: string): [string, string] {
  const [a, b] = [old, proposed].map((t) => DIVISIONS_AFTER_OMISSION_RE.exec(t))
  const heading = (m: RegExpExecArray) => m[0].replace(/(?:\s*\[?(?:…|\.\.\.)\]?)+\s*$/, '').replace(/\s+/g, ' ').trim()
  return a && b && heading(a) === heading(b) ? [old.slice(0, a.index), proposed.slice(0, b.index)] : [old, proposed]
}

/**
 * The rows without what stands above a § and is not its text: the division's
 * heading both columns print alike, the divisions passed over after it, and
 * the table of contents. A heading the columns print differently stays: the
 * draft changes or adds the division.
 */
export function withoutOrientation(rows: readonly ColumnRow[], titles: TitlesUnder): ColumnRow[] {
  return rows.map((row) => {
    if (row.kind !== 'pair' || !row.para) return row
    const r = withoutDivisions(row)
    return { ...r, current: titleAbove(r.current, titles), proposed: titleAbove(r.proposed, titles) }
  })
}

function withoutDivisions(r: ColumnRow): ColumnRow {
  const [current, right] = withoutDivisionsAfter(r.current, r.proposed)
  const [aboveOld, old] = atDesignation(current)
  const [aboveNew, proposed] = atDesignation(right)
  const contents = (above: string) => /^Inhaltsverzeichnis\b/i.test(above)
  if (aboveOld === aboveNew) return { ...r, current: old, proposed }
  return { ...r, current: contents(aboveOld) ? old : current, proposed: contents(aboveNew) ? proposed : right }
}
