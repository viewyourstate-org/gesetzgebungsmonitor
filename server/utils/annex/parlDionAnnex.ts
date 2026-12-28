/**
 * Parliament's own Textgegenüberstellung of an Antrag (12.11.2026): the
 * „Textgegenüberstellung (Arbeitsdokument ParlDion)" an Initiativantrag
 * carries as HTML, in Parliament's three-column template — the law in
 * force („Geltende Fassung lt. BKA/RIS"), the Antrag's instructions
 * („Änderungen laut Antrag") and the law as the Antrag would make it
 * („Eingearbeiteter Antrag", insertions and deletions marked as Word
 * revisions: `<span class=msoIns><ins>…`, `<span class=msoDel><del>…`).
 *
 * Read by turning it into the two-column table the ressorts' annexes are
 * (`parseTextComparison`): the first column stays, the instructions go,
 * and the third column loses what it marks as deleted — what is left is
 * the proposed wording. Everything after that is the draft's path: the same
 * parser, the same check of the column in force against RIS
 * (`readAndCheck`), the same refusals.
 *
 * PURE.
 */
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'
import { decodeEntities } from '../parliament/htmlText'

const HEADER_RE = /Geltende Fassung lt\. BKA\/RIS/i

/** Whether this HTML is one of Parliament's three-column working annexes. */
export function isParlDionAnnex(html: string): boolean {
  return HEADER_RE.test(html.replace(/\s+/g, ' ')) && /Eingearbeiteter Antrag/i.test(html)
}

/* A cell: `<td …>…</td>`, not nested (the template has no inner tables). */
const CELL_RE = /<td\b[^>]*>[\s\S]*?<\/td>/gi
const ROW_RE = /<tr\b[^>]*>[\s\S]*?<\/tr>/gi

/** What a revision marks as deleted, gone; what it inserts, kept as text. */
function proposedOf(cell: string): string {
  return cell
    .replace(/<span\s+class=["']?msoDel["']?[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<del\b[^>]*>[\s\S]*?<\/del>/gi, '')
    .replace(/<\/?ins\b[^>]*>/gi, '')
}

/** A cell without its tags, its characters as the document writes them: what goes back into the table. */
const plainOf = (cell: string) => cell.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * A cell's text as a reader sees it, which every test here asks about. The
 * working copies are Word's HTML and write „§", an umlaut and a quotation
 * mark as entities (`&sect;`, `&Auml;`, `&#8222;`). Decoding only the first
 * (until 28.12.2026) left an instruction uncut at its quoted text, so a §
 * cited inside the quotation counted as one it is about and the document was
 * refused (1201/A XXVIII), and dropped every „Änderung des …" line of a
 * package (81 lines in 24 of 103 documents).
 */
const textOf = (cell: string) => decodeEntities(plainOf(cell)).replace(/\s+/g, ' ').trim()

/**
 * A note of the Parlamentsdirektion in the column in force: a comment on the
 * line beside it („Hinweis der ParlDion: Richtig sollte die
 * Novellierungsanordnung lauten: …"), the link to RIS, or the sentence that
 * the document comes without a legal check, which stood in the table as law
 * text the Antrag removes (135, 698, 1020/A XXVIII). It fills its cell,
 * so the cell holds no law text; the row's other two cells are read as they
 * are. Dropping the row for it (until 28.12.2026) left the instruction
 * beside it unread (107 rows in 58 of 103 documents of GP XXVIII) and took
 * the text beside it along (18 rows).
 */
const NOTE_RE = /^(?:Hinweis der ParlDion|Link zur tagesaktuellen RIS-Fassung|Diese Textgegenüberstellung wird ohne juristische Kontrolle)/

/**
 * A line of a table of contents, by its class in the legistic Word template
 * (`30InhaltUeberschrift`, `32InhaltEintragEinzug`). Alone in its row it is
 * the package's own table of contents: „Artikel 1 Änderung des …" there
 * announces the heading below and is none. Taken for one, the entries stood
 * as the laws' boundaries before the first row, and every row went to the
 * last law of the package (22/A XXVIII; 19 such lines in 5 of 103
 * documents). Beside text it is a law's table of contents the Antrag
 * changes, and stays.
 */
const CONTENTS_LINE_RE = /<p\s+class=["']?3\dInhalt/i

/** The cell without what it holds: its place and its width stay, which the table reader reads the columns from. */
const emptied = (cell: string) => cell.replace(/^(<td\b[^>]*>)[\s\S]*(<\/td>)$/i, '$1<p class=51Abs>&nbsp;</p>$2')

/**
 * The insertion of one whole § („3. Nach § 67i wird folgender § 67j
 * eingefügt:", „… § 7a samt Überschrift eingefügt:", „… ein neuer § 23a …",
 * also behind „(Grundsatzbestimmung)"). It names two §§ and is about one:
 * the new §, whose text stands under it. The § it stands after only says
 * where.
 */
const INSERTS_PARAGRAPH_RE = new RegExp(
  String.raw`^\d+[a-z]?\.\s+(?:\(\s*(?:Verfassungs|Grundsatz)bestimmung\s*\)\s*)?Nach (?:dem )?§\s*${PARAGRAPH_NUMBER}\s+wird (?:folgender(?: neuer)?|ein neuer) §\s*(${PARAGRAPH_NUMBER})(?:\s+samt (?:Abschnitts)?[üÜ]berschrift)?\s+(?:eingefügt|angefügt)\s*:?$`,
)
/** A § an instruction names, its number whole: „§ 365m1" is not § 365m (`PARAGRAPH_NUMBER`). */
const NAMED_PARAGRAPH_RE = new RegExp(String.raw`§\s*(${PARAGRAPH_NUMBER})`, 'g')

/**
 * What an instruction („1. In § 34 Abs. 2 wird …", „2. Dem § 56a wird
 * folgender Abs. 5 angefügt:") is about, spelt as the text columns print a
 * Gliederungssymbol, without its full stop: „§ 34". It is the § the
 * instruction names before its quoted text, if it names exactly one, or the
 * new § of an insertion (`INSERTS_PARAGRAPH_RE`). Where it names no § and
 * exactly one Artikel („1. Artikel 148g Abs. 2 lautet:", „… des Art. 2 …",
 * „Art 49b …" without its full stop), the law counts in Artikeln, as the
 * B-VG does, and it is that Artikel. `undefined` for a line that is no
 * instruction, `null` for one that names none or several — a row under it
 * cannot be placed. „In den §§ 11 Abs. 5 und 180 Abs. 5 …" names several
 * with one sign: read as § 11 alone, it put § 180's rows under § 11
 * (408/A XXVIII).
 */
export function instructionDesignation(text: string): string | null | undefined {
  const t = text.replace(/\s+/g, ' ').trim()
  if (!/^\d+[a-z]?\.\s/.test(t)) return undefined
  const head = t.split('„')[0]!.trim()
  const inserted = INSERTS_PARAGRAPH_RE.exec(head)
  if (inserted) return `§ ${inserted[1]!}`
  if (head.includes('§§')) return null
  const paras = new Set([...head.matchAll(NAMED_PARAGRAPH_RE)].map((m) => m[1]!))
  if (paras.size > 0) return paras.size === 1 ? `§ ${[...paras][0]!}` : null
  const articles = new Set([...head.matchAll(/\bArt(?:ikel|\.)?\s*(\d+[a-z]*|[IVXLC]+)\b/g)].map((m) => m[1]!))
  return articles.size === 1 ? `Artikel ${[...articles][0]!}` : null
}

/**
 * The working annex as a two-column table — `null` where a row does not have
 * the template's three cells, an instruction cannot be placed on one §
 * (or one Artikel, `instructionDesignation`), or two instructions about
 * different §§ stand over the same text, so a document in another shape is
 * refused rather than misread.
 *
 * The template prints the § only in the instructions column; the two text
 * columns carry the Absätze bare. So each instruction's § is carried into
 * the first text row under it as the Word template's Gliederungssymbol
 * (`991GldSymbol`), which is how the ressorts' annexes print it and what the
 * parser opens a § with. Artikel lines of the instructions column stay, as
 * headings across both columns: they divide a package by law. The header
 * row becomes the mandated headings, which the parser takes for chrome.
 */
export function parlDionTwoColumns(html: string): string | null {
  if (!isParlDionAnnex(html)) return null
  let headerDone = false
  let bad = false
  let pending: string | null = null
  const out = html.replace(ROW_RE, (row) => {
    const cells = row.match(CELL_RE) ?? []
    if (cells.length !== 3) {
      bad = true
      return row
    }
    if (!headerDone && HEADER_RE.test(row.replace(/\s+/g, ' '))) {
      headerDone = true
      return '<tr><td><p>Geltende Fassung</p></td><td><p>Vorgeschlagene Fassung</p></td></tr>'
    }
    const note = NOTE_RE.test(textOf(cells[0]!))
    const leftCell = note ? emptied(cells[0]!) : cells[0]!
    const [left, middle, right] = [note ? '' : textOf(cells[0]!), textOf(cells[1]!), textOf(proposedOf(cells[2]!))]
    if (!left && !right) {
      if (CONTENTS_LINE_RE.test(cells[1]!)) return ''
      // An Artikel line of a package: a heading across both columns. Another
      // law starts, so an instruction still without text is over none of its rows.
      if (/^Artikel\s+[\dIVX]+\b/.test(middle) || /^Änderung de[rs]\s/.test(middle)) {
        pending = null
        return `<tr><td colspan=2><p>${plainOf(cells[1]!)}</p></td></tr>`
      }
      const about = instructionDesignation(middle)
      // Two instructions about different §§ with no text between them: whose the text under them is, the table does not say.
      if (about === null || (about && pending && about !== pending)) bad = true
      if (about) pending = about
      return ''
    }
    const gld = pending ? `<span class=991GldSymbol>${pending}.</span> ` : ''
    pending = null
    const lead = (cell: string) => (gld ? cell.replace(/(<p\b[^>]*>)/i, `$1${gld}`) : cell)
    return `<tr>${left ? lead(leftCell) : leftCell}${right ? lead(proposedOf(cells[2]!)) : proposedOf(cells[2]!)}</tr>`
  })
  return bad || !headerDone ? null : out
}
