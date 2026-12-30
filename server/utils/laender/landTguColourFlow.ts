/**
 * The §§ of a Textgegenüberstellung printed as ONE text with its changes
 * marked in it — 03.12.2026, moved here from Tirol's reader.
 *
 * Tirol (`landTguTirol.ts`, two columns like a newspaper), Vorarlberg and
 * the Steiermark (`landTguColour.ts`, one column) print the law as it would
 * read with the draft's changes marked in it. How a line comes off the page
 * is each reader's; what follows is shared: a § runs from its centred
 * heading („§ 4") to the next heading, elision note, division, Artikel or
 * Anlage, across columns and pages.
 *
 * WITHHELD, never guessed (the one error this layer must not make is a false
 * „entfällt", „neu" or „geändert"): a § with an unsure line; a § with a
 * character in a colour that is not this draft's (`because: 'foreign'`,
 * Vorarlberg's green, which marks another draft's changes); a § on a page
 * whose reading order is not known; a § that stands twice under the same
 * law other than as the struck old and the underlined new twin. A § whose
 * heading carries two numbers, „§ 72 74" or „§ 4950" — the old struck, the
 * new underlined — is renumbered, and read as one § under its new number
 * that comes from the old one (`TguParagraph.from`, 26.10.2026). Such a §
 * is handed on without text, so that `compareTgu` names it as not shown
 * wherever RIS knows its number. Everything else that comes out is still
 * checked against RIS (`compareTgu`).
 *
 * WHAT THE ONE-COLUMN DOCUMENTS ADDED (03.12.2026), each a no-op on Tirol's
 * documents (its harness, per § before and after, identical):
 *  - a footnote mark after the heading, „§ 22*)" (Vorarlberg's Baugesetz):
 *    read as § 22, where it had run into the § above;
 *  - an elision note in brackets, „[§§ 6 bis 13 unverändert]" (Steiermark),
 *    beside the bare „§§ 29 bis 30 unverändert": it closes the § above, and
 *    the §§ it names are left out, never „entfallen";
 *  - the law's table of contents (Steiermark): from „Inhaltsverzeichnis" to
 *    the first centred § heading nothing is a §'s text. Its entries, „§ 2a
 *    Gemeindekooperationen", already carry the draft's marks;
 *  - a division heading in capitals, „I. HAUPTSTÜCK";
 *  - a line that names the law the lines below belong to (`ColourLine.law`).
 */
import { CENTRED_INDENT, HEADING_OFFSET, headedLines, isTitleLine, joinLines, tguParagraphKey, type TguParagraph, type TguReading } from './landTgu'
import type { ColourLine } from './landTguColourLines'
import type { LawDiffSegment } from '../../../shared/types'

/**
 * „§ 4", „§ 22*)" — a heading with Vorarlberg's footnote mark — and „§ 28 a",
 * as three laws of Steiermark print the letter (30.12.2026): not known for a
 * heading, the § was the end of the § above it, and that § fell with it.
 */
export const PARA_RE = /^§\s*(\d+(?:[a-z]*|\s+[a-z]))\.?(?:\s*\*\))?$/
/** The number a § heading names, „28a"; undefined where the line is none. */
const paraNumber = (line: string): string | undefined => PARA_RE.exec(line)?.[1]!.replace(/\s+/g, '')
/**
 * A Landesverfassung is set in Artikel, „Artikel 67a" where another law has
 * „§ 67a" (30.12.2026). Taken for the Artikel of a package, two drafts of
 * Vorarlberg's (30114739, 33418700) had no § the monitor could read, and the
 * thirteen the Steiermark's Deregulierungsgesetz changes in its own
 * (94033248) stood on the page neither shown nor withheld.
 */
const SET_IN_ARTICLES_RE = /verfassung/i
/** „Artikel 67a", and „Art. 81a" once among thirteen (94033248). */
const OWN_ARTICLE_RE = /^Art(?:ikel|\.)\s+(\d+[a-z]*)$/
/** The line under a package's „Artikel 2": what it does to which law, or the law it enacts. */
const PACKAGE_TITLE_RE = /^(?:Änderung|Aufhebung|Gesetz|Verordnung|Landes(?:verfassungs)?gesetz|Verfassungsgesetz)(?!\p{L})/u
/** What a line opens in `law`, „28a" or „Art. 67a"; undefined where it opens none. `below`: the line under it. */
function unitNumber(raw: string, law: string | null, below: string | undefined): string | undefined {
  const article = law !== null && SET_IN_ARTICLES_RE.test(law) && !(below && PACKAGE_TITLE_RE.test(below)) ? OWN_ARTICLE_RE.exec(raw)?.[1] : undefined
  return article ? `Art. ${article}` : paraNumber(raw)
}
/** „§§ 1 bis 3 unverändert.", „§ 6 unverändert.", „Art. II unverändert.", „[§§ 6 bis 13 unverändert]" — what the document leaves out. */
const ELIDED_RE = /^\[?(?:§§?|Art(?:ikel|\.)?)\s[^.\]]{0,60}?\bunverändert\.?\]?$/
/** „4. Abschnitt", „II. Teil", „I. HAUPTSTÜCK": a division's designation, without anchors (`landTguColour.ts` reads what opens a law's text by it too). */
export const DIVISION_SOURCE = String.raw`(?:\d+[a-z]?|[IVXL]+)\.\s+(?:Hauptstück|Abschnitt|Teil|Unterabschnitt)`
/** A division's heading, which closes the § above it — „5. Unterabschnitt:" too (Vorarlberg 33667757, § 34; 30.12.2026). */
const DIVISION_RE = new RegExp(`^${DIVISION_SOURCE}:?$`, 'i')
/** „Artikel II": an Artikel's heading in a package, alone on its line. */
export const FLOW_ARTICLE_RE = /^Artikel\s+(?:[IVXL]+|\d+)$/
/** „Anlage 1 (§§ 39 Abs. 1 und 41)": an annex after the last §, which it would otherwise run on into (Tirol 730/2026). */
const ANNEX_RE = /^Anlage(?:\s+\d+[a-z]?)?(?:\s+\(.*\))?$/
const CONTENTS_RE = /^Inhaltsverzeichnis$/i

/** A division's heading runs over a few lines at most. */
const DIVISION_LINES = 6

/** A line of text begins or ends at an edge of its column; the widest heading stands three points in from both (Steiermark 94033248, Ortsbildgesetz). */
const INSET = 2

/**
 * Whether a line set in from both edges may be a heading over the next §:
 * with a word in it, read with certainty, and no sentence that ends there.
 * Whether it is one, the line below it says (`headingsOver`).
 */
const mayBeHeading = (line: ColourLine) => !line.unsure && /\p{L}/u.test(line.raw) && !/[.;,:!?“"]$/.test(line.raw)

/**
 * How many of a §'s last lines are headings over what the next line opens,
 * the „§ 4" or the division at `middle`: those in a row that stand centred
 * on it. „Abschnitt IV", „C. Soziale Dienste" and „II. Volksschulen" are no
 * designation `DIVISION_SOURCE` knows, and a law may set each §'s heading
 * over its number (Vorarlberg's Flurverfassungsgesetz, 34289504): each ended
 * the § above in both columns, and where it did, RIS refused that §.
 */
function headingsOver(tail: readonly ColourLine[], middle: number): number {
  const n = tail.findLastIndex((l) => Math.abs((l.x0 + l.x1) / 2 - middle) > HEADING_OFFSET)
  return tail.length - 1 - n
}

/** A column of a page, and where its text's left edge is (the leftmost line where not given). */
export interface FlowColumn {
  lines: readonly ColourLine[]
  left?: number
}

/**
 * A page as the flow reads it: its columns in reading order, or null where
 * the reading order is not known — then only its bare § headings, in the
 * order they stand, so that every § on it is named as withheld.
 */
export type FlowPage = { columns: readonly FlowColumn[] } | { columns: null; headings: readonly string[] }

/**
 * The law an Artikel's title names: „Änderung des Tiroler
 * Raumordnungsgesetzes 2022" → „Tiroler Raumordnungsgesetz 2022". One of
 * the laws the draft's title lists where it is one of them; else the name
 * itself — a draft „über weitere Anpassungen der Tiroler
 * Landesrechtsordnung" (Tirol 728/2026) lists none. A name RIS does not know
 * costs nothing: `compareTgu` then finds the § by its words.
 */
export function lawOfArticle(title: string, laws: readonly string[]): string | null {
  const m = /^Änderung (des|der) (.+)$/.exec(title.replace(/\s+/g, ' ').trim())
  if (!m) return null
  // The genitive back to the name: „-gesetzes" → „-gesetz", „des
  // Steiermärkischen" → „Steiermärkisches", „der Steiermärkischen" →
  // „Steiermärkische" (23.12.2026); a title that already prints the
  // nominative (Tirol 723/2026, Art. III) stays as it is.
  const name = m[2]!.replace(/(gesetz|Gesetz|statut|Statut)es\b/g, '$1').replace(/^(\p{Lu}\p{L}*ische)n\s+/u, m[1] === 'des' ? '$1s ' : '$1 ')
  const fold = (x: string) => x.replace(/\s+/g, ' ').toLowerCase()
  return laws.find((l) => fold(l) === fold(name)) ?? laws.find((l) => fold(name).startsWith(fold(l))) ?? name
}

interface Open {
  law: string | null
  /** How many Artikel of a package stand above it: what tells two laws' §§ apart where no law is named */
  article: number
  number: string
  /** The number a renumbered § has in force („§ 72 74" → number „74", from „72"); null where it keeps its own */
  from: string | null
  /** Whether the heading itself was struck („old") or underlined („neu") whole */
  side: 'both' | 'old' | 'neu'
  old: string[]
  neu: string[]
  marked: boolean
  /** Withhold: an unsure line, a renumbered heading, a page without its reading order */
  bad: boolean
  /** Withhold, said apart: a character in a colour that is not this draft's */
  foreign: boolean
  /** How many of `old` and `neu` are the §'s own heading: its centred lines right under „§ 4" */
  titled: { old: number; neu: number; done: boolean }
  /** The heading of a division the draft changes, over this § (`TguParagraph.division`) */
  division?: { old?: string; neu?: string }
  /** Its lines as the document marks them (`TguParagraph.marks`); null where one could not be traced */
  marks: LawDiffSegment[][] | null
}

/**
 * The §§ of the flow. Each § from its centred heading to the next heading,
 * elision note, division or Artikel; filed under the one law the draft
 * amends, under the law a line names (`ColourLine.law`), or in a package
 * under the law its Artikel names (null where it names none we know — RIS
 * decides then, `compareTgu`).
 */
export function colourFlow(pages: readonly FlowPage[], laws: readonly string[]): TguReading {
  const done: Open[] = []
  /** The Anlagen the draft changes, each once (`because: 'annex'`) */
  const annexes: TguParagraph[] = []
  let law: string | null = laws.length === 1 ? laws[0]! : null
  let article = 0
  let open: Open | null = null
  /** The line above named the law: an Artikel heading right under it is the law's own */
  let justNamed = false
  /** After „Artikel II": its title lines, until the first § */
  let articleTitle: string[] | null = null
  /** Inside the law's table of contents: no line is a §'s text until the first centred § heading */
  let contents = false
  /**
   * The heading lines since the last § of each side: where the draft marks
   * any of them they go to the § below, each side on its own, as
   * Oberösterreich's (`tguParagraphs`, 26.10.2026) — Tirol 728/2026 renames
   * its 2. to 4. Abschnitt, 723/2026 repeals its 7a. Abschnitt, and neither
   * stood on the page. `half`: a § struck or new as a whole has taken its
   * side of the line.
   */
  let division: (ColourLine & { half?: true })[] = []
  /** Where the last „§ 4" had its middle */
  let middle: number | null = null
  /** The last lines of the open §, kept back as long as each may be a heading over the next one */
  let tail: ColourLine[] = []
  const add = (o: Open, line: ColourLine, title: boolean) => {
    if (line.old) { o.old.push(line.old); if (title) o.titled.old++ }
    if (line.neu) { o.neu.push(line.neu); if (title) o.titled.neu++ }
    if ((line.old || line.neu) && o.marks) {
      if (line.segments) o.marks.push(line.segments)
      else o.marks = null
    }
    o.marked ||= line.marked
    o.bad ||= line.unsure
    o.foreign ||= line.foreign
  }
  /**
   * What a § struck whole leaves of its headings stands over the next one
   * only where the draft changes it: „B. Besondere Bestimmungen" over the
   * struck § 38 stood as new over § 47 (Steiermark 94033248, Landes-
   * Straßenverwaltungsgesetz).
   */
  const settle = () => {
    if (!division.some((l) => l.half && l.marked)) division = division.filter((l) => !l.half)
  }
  const overNext = (line: ColourLine) => {
    settle()
    division.push(line)
  }
  /** Ends the open §. `at`: the middle of the next § or division, whose headings the §'s last lines may be. */
  const close = (at: number | null = null) => {
    const over = at === null ? 0 : headingsOver(tail, at)
    const headings = tail.splice(tail.length - over)
    if (open) {
      for (const line of tail) add(open, line, false)
      done.push(open)
    }
    open = null
    tail = []
    for (const line of headings) overNext(line)
  }
  let dropped = 0
  for (const page of pages) {
    // No reading order: the page's would be ours. The § running into it,
    // and every § on it, is withheld — and named (26.10.2026): a § that
    // began on such a page was opened nowhere and vanished. What follows on
    // the next page is the last one's, withheld with it.
    if (!page.columns) {
      dropped++
      if (open) open.bad = true
      for (const heading of page.headings) {
        close()
        open = { law, article, number: paraNumber(heading)!, from: null, side: 'both', old: [], neu: [], marked: false, bad: true, foreign: false, titled: { old: 0, neu: 0, done: true }, marks: null }
      }
      continue
    }
    for (const column of page.columns) {
      const lines = column.lines
      const left = column.left ?? Math.min(...lines.map((l) => l.x0))
      const right = Math.max(...lines.map((l) => l.x1))
      for (const [at, line] of lines.entries()) {
        // A line that names the law below it (Vorarlberg's name over its
        // „LGBl.Nr." list): the law from here on, and no text.
        if (line.law !== undefined) {
          close()
          law = line.law
          justNamed = true
          articleTitle = null
          division = []
          contents = false
          continue
        }
        const ownArticle = justNamed
        justNamed = false
        const centred = line.x0 - left > CENTRED_INDENT
        const raw = line.raw
        if (CONTENTS_RE.test(raw)) {
          close()
          division = []
          contents = true
          // The table of contents ends an Artikel's title: its entries are no title lines.
          if (articleTitle) law = lawOfArticle(articleTitle.join(' '), laws)
          articleTitle = null
          continue
        }
        // An Artikel's title: its lines up to the first §, division or
        // elision, three at most. Not held to the centre: a long title is
        // wider than its column's indent (Tirol 728/2026, x 132 in a column from 85).
        const inTitle = articleTitle ? lawOfArticle(articleTitle.join(' '), laws) : law
        const opens = (text: string) => unitNumber(text, inTitle, lines[at + 1]?.raw)
        if (articleTitle && articleTitle.length < 3 && !opens(raw) && !ELIDED_RE.test(raw) && !DIVISION_RE.test(raw)) {
          articleTitle.push(raw)
          continue
        }
        law = inTitle
        articleTitle = null
        // A renumbered heading reads „§ 72 74" whole — 72 struck, 74
        // underlined (Tirol 723/2026) — so the two readings are asked as well.
        const para = centred ? opens(raw) ?? (line.marked ? opens(line.old) ?? opens(line.neu) : undefined) : undefined
        // The contents end at the law's first § heading, „§ 1" alone on its line, centred — or at the next Artikel
        // of a package, where the law whose contents these were has no § of its own: its §§ are another law's.
        if (contents && !para && !(centred && FLOW_ARTICLE_RE.test(raw))) continue
        contents = false
        if (para) {
          middle = (line.x0 + line.x1) / 2
          close(middle)
          let number = para
          let side: Open['side'] = 'both'
          let bad = line.unsure
          let from: string | null = null
          if (line.marked) {
            const o = opens(line.old)
            const nu = opens(line.neu)
            if (o && nu && o !== nu) {
              // „§ 72 74": the § in force as § 72 is § 74 now
              number = nu
              from = o
            } else if (o && nu) {
              number = o
            } else if (o) {
              number = o
              side = 'old'
            } else if (nu) {
              number = nu
              side = 'neu'
            } else {
              bad = true
            }
          }
          const opened: Open = { law, article, number, from, side, old: [], neu: [], marked: line.marked, bad, foreign: line.foreign, titled: { old: 0, neu: 0, done: false }, marks: [] }
          // The division's lines open the §'s marks where they go over it on both sides (`TguParagraph.marks`);
          // another draft's colour in them is in the § (`foreign`), as in its own lines.
          if (side === 'both') settle()
          if (division.some((l) => l.marked)) {
            opened.marks = side === 'both' && !division.some((l) => l.half) ? division.reduce<LawDiffSegment[][] | null>(withLine, []) : null
            opened.foreign ||= division.some((l) => l.foreign)
            for (const s of ['old', 'neu'] as const) {
              const over = division.map((l) => l[s]).filter(Boolean)
              if ((side === 'both' || side === s) && over.length) opened.division = { ...opened.division, [s]: joinLines(over) }
            }
          }
          division = side === 'both' ? [] : division.map((l) => ({ ...l, [side]: '', half: true as const })).filter((l) => l.old || l.neu)
          open = opened
          continue
        }
        const sideDivision = line.marked && (DIVISION_RE.test(line.old.trim()) || DIVISION_RE.test(line.neu.trim()))
        if (centred && (DIVISION_RE.test(raw) || sideDivision)) {
          close((line.x0 + line.x1) / 2)
          overNext(line)
          continue
        }
        if (ELIDED_RE.test(raw) || (centred && ANNEX_RE.test(raw))) {
          close(middle)
          division = []
          // An Anlage the draft rewrites or repeals is named, as withheld —
          // the monitor does not read Anlagen (`because: 'annex'`, as
          // Oberösterreich's). Dropped until 21.11.2026: Tirol 730/2026's
          // Anlagen 1 and 9 stood on the page neither shown nor withheld.
          const label = centred && line.marked ? /^Anlage(?:\s+\d+[a-z]?)?/.exec(raw)![0] : null
          if (label && !annexes.some((a) => a.law === law && a.number === label)) annexes.push({ law, number: label, old: [], neu: [], changed: true, unread: true, because: 'annex' })
          continue
        }
        if (centred && FLOW_ARTICLE_RE.test(raw)) {
          close()
          division = []
          // „(Spitalgesetz)" / „LGBl.Nr. 54/2005, …" / „Artikel I": the law is itself set in Artikel, and the
          // package's stands over its name. Read as the package's, 17 §§ lost their law and were held against
          // the other one's (Vorarlberg 34213298, 30.12.2026).
          if (ownArticle) continue
          law = null
          article++
          articleTitle = []
          continue
        }
        if (!open) {
          // A division's name, under its designation — wider than the centre's indent where it is long (Tirol 728/2026).
          if (division.length && division.length < DIVISION_LINES) overNext(line)
          else division = []
          continue
        }
        const o: Open = open
        const title = !o.titled.done && isTitleLine(line, { left, right }, middle)
        // Kept back until the line below says whose it is.
        if (!title && o.titled.done && line.x0 - left >= INSET && right - line.x1 >= INSET && mayBeHeading(line)) {
          tail.push(line)
          continue
        }
        for (const kept of tail) add(o, kept, false)
        tail = []
        if (!title) o.titled.done = true
        add(o, line, title)
      }
    }
  }
  close()
  return { paragraphs: [...pairTwins(done), ...annexes], ...(dropped ? { droppedPages: dropped } : {}) }
}

/** Marked lines with one more line's marks; null where one could not be traced. */
function withLine(marks: LawDiffSegment[][] | null, line: ColourLine): LawDiffSegment[][] | null {
  if (!marks || !(line.old || line.neu)) return marks
  return line.segments ? [...marks, line.segments] : null
}

/**
 * One entry per § and law. A § the draft rewrites whole may stand twice —
 * its struck heading and text, then its underlined heading and text (Tirol
 * 722/2026 § 26) — and is one provision. Any other second entry under the
 * same number is a reading we cannot vouch for: both are withheld.
 */
function pairTwins(entries: readonly Open[]): TguParagraph[] {
  const byKey = new Map<string, Open[]>()
  // A renumbered § is a group of its own: the new § that takes its old
  // number (Tirol 723/2026: § 72 new, the old § 72 now § 74) is another provision.
  // Under Artikel whose law the reader does not know, the same number is another law's §: Steiermark 17-0ddf78fe
  // prints three laws' § 6, and the page named one as withheld and said of another that the document lacks it.
  const keyOf = (e: Open) => `${e.law === null ? e.article : ''}|${tguParagraphKey({ law: e.law, number: e.number, from: e.from ?? undefined })}`
  for (const e of entries) byKey.set(keyOf(e), [...(byKey.get(keyOf(e)) ?? []), e])
  const out: TguParagraph[] = []
  for (const group of byKey.values()) {
    let p: Open | null = group[0]!
    if (group.length === 2) {
      const [a, b] = group as [Open, Open]
      p = a.side === 'old' && !a.neu.length && b.side === 'neu' && !b.old.length
        ? { ...a, side: 'both', neu: b.neu, titled: { ...a.titled, neu: b.titled.neu }, marks: a.marks && b.marks ? [...a.marks, ...b.marks] : null, bad: a.bad || b.bad, foreign: a.foreign || b.foreign, marked: true, ...(a.division || b.division ? { division: { ...b.division, ...a.division } } : {}) }
        : null
    } else if (group.length > 2) p = null
    // Withheld, and named as unsure (25.10.2026). Handed on without text
    // and without a reason, it was taken for a new § — shown, with nothing
    // to show, where RIS lacks its number, and where RIS has it refused as
    // „nicht wortgleich", which is not why (Tirol 728/2026, §§ 73 and 32).
    const moved = group[0]!.from
    const withheld = (because: 'unsure' | 'foreign'): TguParagraph => ({ law: group[0]!.law, number: group[0]!.number, ...(moved ? { from: moved } : {}), old: [], neu: [], changed: true, unread: true, because })
    // Another draft's colour in it: which change is this draft's is not read (03.12.2026).
    if (group.some((e) => e.foreign)) {
      out.push(withheld('foreign'))
      continue
    }
    if (!p || p.bad) {
      out.push(withheld('unsure'))
      continue
    }
    // A heading struck whole whose text is not, or the other way round: not a reading.
    if ((p.side === 'old' && p.neu.length) || (p.side === 'neu' && p.old.length)) {
      out.push(withheld('unsure'))
      continue
    }
    out.push({ law: p.law, number: p.number, ...(p.from ? { from: p.from } : {}), ...headedLines(p, p.titled), changed: p.marked || !!p.division, ...(p.division ? { division: p.division } : {}), ...(p.marks ? { marks: p.marks } : {}) })
  }
  return out
}
