/**
 * A Landesgesetzblatt's RIS XML → its units, one per § or instruction.
 *
 * PURE MODULE — the XML comes in as text.
 *
 * The federal reader does the reading (`parseRisXml`, `segmentUnits`). What
 * stands here rewrites, before it, what the Länder set otherwise in their
 * Landesgesetzblatt than the Bund in its Bundesgesetzblatt, one named pass
 * per habit; `lgblBlocks` is their order. NOT in the federal parser: there
 * RIS types „I. TEIL" of a Verordnung as the Länder type their Artikel, and
 * read as one it renamed 105 units of federal drafts (245 cached RIS
 * documents, 22.10.2026, `scripts/corpus/artMapping.ts`).
 */
import { segmentUnits, type LawUnit, type TextBlock } from '../lawtext/lawUnits'
import { parseRisXml } from '../lawtext/risXml'
import { leadingArticleKey } from '../text/designation'
import { withAmendedLaws } from './amendedLaw'
import { AMENDING_RE, romanNumeral } from './draftPdfLaw'
import { withoutSignature } from './lgblSignature'
import { openQuotes, risPlainText } from './lgblXml'
import { raisedPowers } from './raisedPowers'

const HEADING_RE = /<ueberschrift typ="([^"]+)"([^>]*)>([\s\S]*?)<\/ueberschrift>/g
/** An instruction of a Novelle, as RIS types it. */
const INSTRUCTION_RE = /<absatz typ="novao[12]"/

interface Heading {
  typ: string
  attrs: string
  inner: string
  text: string
  at: number
  /** The last of what stands above it, and the first of what stands under it. */
  above: string
  below: string
}

/** Each heading of the document through `change`, which answers its new element or null for as it is. */
function mapHeadings(xml: string, change: (heading: Heading) => string | null): string {
  return xml.replace(HEADING_RE, (element: string, typ: string, attrs: string, inner: string, at: number) =>
    change({ typ, attrs, inner, text: risPlainText(inner), at, above: xml.slice(Math.max(0, at - 400), at), below: xml.slice(at + element.length, at + element.length + 200) }) ?? element)
}

// ---------------------------------------------------------------------------
// Headings: which is a §'s, which an Artikel's
// ---------------------------------------------------------------------------

/**
 * A heading that says „§ 7" is a §'s, whatever RIS types it (26.12.2026).
 * Burgenland and Steiermark set the number as an Artikel heading (`art`)
 * and the title below it as a § heading: 1,029 of them in 775 cached
 * Landesgesetzblätter, and every § of a new law under them read as nothing
 * (Burgenland LGBl. Nr. 79/2025).
 */
function paragraphHeadings(xml: string): string {
  return mapHeadings(xml, ({ typ, attrs, inner, text }) =>
    (typ !== 'para' && /^[„"]?\s*§\s*\d/.test(text) ? `<ueberschrift typ="para"${attrs}>${inner}</ueberschrift>` : null))
}

/**
 * A § heading RIS types as a paragraph (27.12.2026): Burgenland's „§ 30" and
 * the title under it, centred and bold like every § above them, are two
 * `erltext` in LGBl. Nr. 47/2022, and „§ 2" is a `satz` in LGBl. Nr. 29/2026.
 * Both §§ ran into the one before them, and stood as „entfallen" against the
 * draft. Read as a heading only where nothing else stands in the paragraph
 * and the number is the next after the last § heading's; a table's cells
 * have types of their own. The paragraph opens with the sign itself: a
 * centred title above the § is passed over, not taken for its number.
 */
function mistypedParagraphs(xml: string): string {
  let last: number | null = null
  return xml.replace(/<ueberschrift typ="[^"]+"[^>]*>([\s\S]*?)<\/ueberschrift>|<absatz typ="(?:satz|erltext)"[^>]*halign="c"[^>]*>(?=(?:\s|<(?!\/absatz)[^>]*>)*§)([\s\S]*?)<\/absatz>(?:\s*<absatz typ="erltext"[^>]*halign="c"[^>]*>([\s\S]*?)<\/absatz>)?/g,
    (element: string, heading: string | undefined, paragraph: string | undefined, below: string | undefined) => {
      const number = /^§\s*(\d+)([a-z]*)\.?/.exec(risPlainText(heading ?? paragraph!))
      if (heading !== undefined) {
        if (number) last = Number(number[1])
        return element
      }
      if (!number || number[2] || !PARAGRAPH_NUMBER_RE.test(risPlainText(paragraph!)) || last === null || Number(number[1]) !== last + 1) return element
      last = Number(number[1])
      return `<ueberschrift typ="para">§ ${last}</ueberschrift>${below === undefined ? '' : `<ueberschrift typ="para">${below}</ueberschrift>`}`
    })
}

/** „Artikel II" of the heading „Artikel II Änderung des …": what an Artikel is told by. */
export const articleDesignation = (heading: string): string | null => /^Artikel\s+(?:\d+|[IVXLC]+)[a-z]?(?![\p{L}\d])/u.exec(heading)?.[0] ?? null

/**
 * Two headings of an Artikel no reader knew for one, whose instructions stood
 * with the law above them, each beside that law's own of the same number
 * (Oberösterreich, 30.12.2026): „Artikel lI" with a small L for its numeral
 * (LGBl. Nr. 92/2018 and 16/2019), and „Artikel 31" set as the heading of an
 * Inhaltsverzeichnis, right above its clause (LGBl. Nr. 55/2018).
 */
const strayArticleHeadings = (xml: string): string => xml
  .replace(/(<ueberschrift typ="(?:art|g1|g1min|g2)"[^>]*>\s*Artikel(?:\s|\u00a0|<nbsp\s*\/>)+)([IVXl]*l[IVXl]*)(?![\p{L}\d])/gu, (_, above: string, numeral: string) => above + romanNumeral(numeral))
  .replace(/<inhaltsvz typ="ueberschrift"([^>]*)>(\s*Artikel\s(?:(?!<\/inhaltsvz>)[\s\S])*)<\/inhaltsvz>(?=\s*<absatz\b[^>]*>((?:(?!<\/absatz>)[\s\S])*)<\/absatz>)/g,
    (entry: string, attrs: string, inner: string, below: string) => (AMENDING_RE.test(risPlainText(below)) ? `<ueberschrift typ="g1"${attrs}>${inner}</ueberschrift>` : entry))

/** The types RIS gives an Artikel's heading, and a division's: which one it is, its text says. */
const DIVISION_TYPES: ReadonlySet<string> = new Set(['art', 'g1', 'g1min', 'g2'])

/**
 * The Landesgesetzblatt's own Artikel as `g1`, which the parser reads as
 * one, and an Artikel a Novelle quotes as a quoted § heading, which stays in
 * its instruction (26.12.2026: Tirol LGBl. Nr. 53/2017 writes a treaty's
 * Artikel 61 to 63 anew in its Z 9, and Z 10 to 12 stood under „Artikel
 * 63"). Quoted only where two signs agree, a quotation still open since the
 * last Artikel and a number that does not continue the count: RIS loses a
 * closing mark often enough that the open quotation alone took real ones.
 */
function markOwnArticles(xml: string): string {
  let last: string | null = null
  let lastAt = 0
  return mapHeadings(xml, ({ typ, attrs, inner, text, at }) => {
    if (!DIVISION_TYPES.has(typ) || !/^Artikel\b/.test(text)) return null
    const number = leadingArticleKey(text)
    if (last !== null && Number(number) !== Number(last) + 1 && openQuotes(xml.slice(lastAt, at)) > 0) return `<ueberschrift typ="para"${attrs}>${inner}</ueberschrift>`
    last = number
    lastAt = at
    return `<ueberschrift typ="g1"${attrs}>${inner}</ueberschrift>`
  })
}

const DIVISION_RE = /(?<!\p{L})(?:Abschnitt|Unterabschnitt|Teil|Hauptstück|ABSCHNITT|TEIL|HAUPTSTÜCK)(?!\p{L})/u

/**
 * Every other `art` heading is a division („7b. Abschnitt"): as `g1` the
 * parser takes it for a section heading, which it drops as payload. But the
 * title of the § right below it where the § sets its number apart, as Wien
 * did in LGBl. Nr. 21/2017: thirteen §§ stood without a title (26.12.2026).
 * And the title of a § an instruction quotes: right under its number or its
 * first title, or right under the instruction (Burgenland LGBl. Nr. 4/2017,
 * Z 6, 30/2021, Z 5, 63/2018, Artikel 6 Z 1; 27.12.2026).
 */
const UNDER_PARAGRAPH_OR_INSTRUCTION_RE = /(?:<ueberschrift typ="para"[^>]*>(?:(?!<\/ueberschrift>)[\s\S])*<\/ueberschrift>|<absatz typ="novao[12]"[^>]*>(?:(?!<\/absatz>)[\s\S])*:\s*<\/absatz>)\s*$/
const otherArtHeadings = (xml: string): string => mapHeadings(xml, ({ typ, attrs, inner, text, above, below }) => {
  if (typ !== 'art') return null
  const isTitle = !DIVISION_RE.test(text) && (/^\s*<absatz\b[^>]*>\s*<gldsym>/.test(below) || UNDER_PARAGRAPH_OR_INSTRUCTION_RE.test(above))
  return `<ueberschrift typ="${isTitle ? 'para' : 'g1'}"${attrs}>${inner}</ueberschrift>`
})

/**
 * The heading of a division RIS types as a §'s, above the § it opens
 * (30.12.2026): „„IV. Abschnitt" / „Von den Landesstraßen" / „§ 17" (Salzburg
 * LGBl. Nr. 143/2026, Artikel I Z 1). The PDF side leaves a division out
 * (`draftPdfLaw`), so its heading stood as added by the Landesgesetzblatt.
 * Told by its number, with its title in the same heading or in the next, and
 * only where a § follows in the same run: an instruction can state such a
 * heading for its own sake (LGBl. Nr. 51/2017, Z 4), and an Anlage has parts.
 * Under a division RIS types as one the next heading is the §'s own title
 * (LGBl. Nr. 130/2025, „2. Teil" above § 45c).
 */
const DIVISION_AND_TITLE_RE = /^[„"]?\s*(?:\d+[a-z]?|[IVXL]+)\.\s*(?:Abschnitt|Unterabschnitt|Hauptstück|Teil)(?!\p{L})\s*(.*)$/su
const HEADING_RUN_RE = /(?:<ueberschrift typ="(?:para|erlz|g2)"[^>]*>(?:(?!<\/ueberschrift>)[\s\S])*<\/ueberschrift>\s*){2,}/g
const divisionsAboveParagraphs = (xml: string): string => xml.replace(HEADING_RUN_RE, (run) => {
  let titleBelow = false
  return !/<ueberschrift typ="para"[^>]*>\s*(?:<[^>]+>\s*)*§/.test(run)
    ? run
    : mapHeadings(run, ({ typ, attrs, inner, text }) => {
        const division = DIVISION_AND_TITLE_RE.exec(text)
        const isPart = division !== null || (titleBelow && !text.startsWith('§'))
        titleBelow = typ !== 'g2' && division?.[1] === ''
        return isPart ? `<ueberschrift typ="g1"${attrs}>${inner}</ueberschrift>` : null
      })
})

/**
 * „(Verfassungsbestimmung)" right under the heading of a division or an
 * Artikel is a note on it, set as a § heading. It goes with that heading,
 * which a comparison leaves out on both sides (Salzburg LGBl. Nr. 98/2017,
 * Artikel II Z 21) and the law's page prints; under a §'s title it is the
 * §'s own and stays (LGBl. Nr. 98/2022, Z 84).
 */
const notesOnHeadings = (xml: string): string => xml.replace(
  /(<ueberschrift typ="(?:g1|g1min|g2)"[^>]*>(?:(?!<\/ueberschrift>)[\s\S])*<\/ueberschrift>\s*<ueberschrift typ=)"para"(?=[^>]*>\s*(?:<[^>]+>\s*)*\((?:Verfassungs|Grundsatz)bestimmung\))/g,
  '$1"g1"',
)

/**
 * A § heading that lost its sign (19.11.2026): Salzburg's LGBl. Nr. 82/2025
 * sets „Spielgeheimnis" and „36" as the two headings of its § 36 — its own
 * table of contents says „§ 36 Spielgeheimnis" — and the bare number read as
 * no §, so § 36 ran into § 35, as on the PDF side (`draftPdfLaw`,
 * `restoreLostSigns`). Read as „§ N" only where it is the next number after
 * the last § heading and the § opens with „(1)" right below it.
 */
function restoreLostSigns(xml: string): string {
  let last: number | null = null
  return xml.replace(/<ueberschrift typ="para"([^>]*)>\s*(?:§\s*(\d+)[a-z]*\.?|(\d+))\s*<\/ueberschrift>/g, (heading: string, attrs: string, signed: string | undefined, bare: string | undefined, at: number) => {
    if (signed !== undefined) {
      last = Number(signed)
      return heading
    }
    const below = xml.slice(at + heading.length, at + heading.length + 200)
    if (last === null || Number(bare) !== last + 1 || !/^\s*<absatz typ="abs"[^>]*>\s*\(1\)\s/.test(below)) return heading
    last = Number(bare)
    return `<ueberschrift typ="para"${attrs}>§ ${bare}</ueberschrift>`
  })
}

/**
 * Number and title of a § in two headings („§ 1" | „Geltungsbereich", Tirol
 * LGBl. Nr. 39/2026, 23.10.2026) as the one the other Länder write,
 * „§ 1<br />Geltungsbereich".
 */
const joinedTitles = (xml: string): string => xml.replace(
  /<ueberschrift typ="para"([^>]*)>\s*(§\s*\d+[a-z]*)\.?\s*<\/ueberschrift>\s*<ueberschrift typ="para"[^>]*>(?!\s*§)((?:(?!<\/ueberschrift>)[\s\S])*?)<\/ueberschrift>/g,
  '<ueberschrift typ="para"$1>$2<br />$3</ueberschrift>',
)

// ---------------------------------------------------------------------------
// A new law, whose §§ open units
// ---------------------------------------------------------------------------

const PARAGRAPH_NUMBER_RE = /^§\s*\d+[a-z]*\.?$/
const LINE_BREAK_RE = /<br\b[^>]*>/

/** The number of a § heading and the title it holds above or below it (Salzburg LGBl. Nr. 108/2024: „Anwesenheitspflicht<br />§ 8"); null for any other heading. */
function paragraphHeading(inner: string): { number: string; title: string } | null {
  const lines = inner.split(LINE_BREAK_RE)
  const at = [0, lines.length - 1].find((i) => PARAGRAPH_NUMBER_RE.test(risPlainText(lines[i]!)))
  return at === undefined ? null : { number: risPlainText(lines[at]!).replace(/\.?$/, '.'), title: lines.filter((_, i) => i !== at).join('<br />') }
}

/**
 * A new law sets „§ 1" in its § heading, the federal XML as `<gldsym>` in
 * the §'s first Absatz, which is where the parser opens a §. Moved into an
 * Absatz of its own right under the heading, whatever text follows: until
 * 26.12.2026 it went into the next Absatz of two types, and a § over any
 * other or over a list ran into the one before it, with its title on the
 * next (Kärnten LGBl. Nr. 40/2026 § 2), or was gone (Salzburg LGBl. Nr.
 * 123/2024 § 16). Only in a new law: in a Novelle the same heading is quoted
 * payload, and the PDF side keeps „§ 5 Schlichtungsverfahren" as text.
 */
const openParagraphs = (part: string): string => mapHeadings(part, ({ typ, attrs, inner }) => {
  const heading = typ === 'para' ? paragraphHeading(inner) : null
  return heading && `<ueberschrift typ="para"${attrs}>${heading.title}</ueberschrift><absatz typ="abs"><gldsym>${heading.number}</gldsym></absatz>`
})

/**
 * A new law's divisions („1. Abschnitt Allgemeine Bestimmungen") would name
 * the Artikel — the parser takes the first heading after it for its title —
 * and the PDF side drops them (`draftPdfLaw`).
 */
const withoutDivisions = (part: string): string => mapHeadings(part, ({ typ, text }) =>
  (DIVISION_TYPES.has(typ) && !/^Artikel\b/.test(text) && DIVISION_RE.test(text) ? '' : null))

/**
 * Where a part begins to amend, or its end where it enacts. At its start
 * where an instruction stands before the first § heading, and at its first
 * instruction where the § above that holds the clause: „§ 1 Die X-Verordnung
 * … wird wie folgt geändert:". Not at any instruction: Salzburg LGBl. Nr.
 * 83/2026 enacts a Verordnung of nine §§ and types a line of its Anlage as
 * one, and all nine read as quoted payload (26.12.2026).
 */
function amendsFrom(part: string): number {
  const instruction = part.search(INSTRUCTION_RE)
  if (instruction < 0) return part.length
  const above = [...part.slice(0, instruction).matchAll(HEADING_RE)].findLast((m) => m[1] === 'para' && paragraphHeading(m[3]!))
  if (!above) return 0
  const paragraphs = part.slice(above.index, instruction).match(/<absatz\b[^>]*>[\s\S]*?<\/absatz>/g) ?? []
  return paragraphs.some((p) => AMENDING_RE.test(risPlainText(p))) ? instruction : part.length
}

/** „Inhaltsverzeichnis" under an Artikel, which the parser took for its name too (Kärnten LGBl. Nr. 40/2026, Artikel II). */
const withoutContentsHeading = (part: string): string => part.replace(/<inhaltsvz\b[^>]*>\s*Inhalts(?:verzeichnis|übersicht)\s*<\/inhaltsvz>/g, '')

/** A new law, its §§ opened. */
const enacted = (part: string): string =>
  withoutContentsHeading(withoutDivisions(openParagraphs(part.replace(/<absatz typ="novao[12]"/g, '<absatz typ="abs"'))))

// ---------------------------------------------------------------------------
// The words
// ---------------------------------------------------------------------------

/**
 * A word broken over two lines of a table cell („Entlohnungs-" | „stufe"),
 * closed up (26.12.2026), whether the cell is set left or centred
 * (`tabtextz`). Lower case on both sides of the hyphen, and not before „und"
 * or „bis": „Verwendungs-" | „und Entlohnungsgruppe" stays.
 */
const closedUpWords = (xml: string): string =>
  xml.replace(/(\p{Ll})-<\/absatz>\s*<absatz typ="tabtextz?"[^>]*>(?=\p{Ll})(?!(?:und|oder|bzw|sowie|bis)(?!\p{L}))/gu, '$1')

/**
 * A formula and a number RIS's markup cuts in two (27.12.2026): „CO2" with
 * its 2 raised where the formula lowers it (Burgenland LGBl. Nr. 70/2021),
 * „BGBl. I Nr. 104/2018" with the link's end inside the year (LGBl. Nr.
 * 95/2019), and a fraction set raised and lowered, „75/100" (LGBl. Nr.
 * 61/2018). Read as „CO 2", „104/201 8" and „75 /100", each stood as changed
 * beside the draft's.
 */
const inOnePiece = (xml: string): string =>
  xml.replace(/(?<=(?<![\p{L}\d])(?:CO|NO|SO|O|N|CH|NH))<super>(\d)<\/super>/gu, '$1')
    .replace(/(?<!\d)<super>(\d+)<\/super>\/<sub>(\d+)<\/sub>/g, '$1/$2')
    .replace(/(?<=\d)<\/link>(\d+)/g, '$1</link>')

/**
 * An instruction RIS types as a sentence, an explanation or a heading, told
 * by what it says and by its number (27.12.2026): Burgenland LGBl. Nr.
 * 100/2023, Z 1 and 2, 59/2018, Z 1, and 56/2018, Z 1, were read as nothing,
 * so the comparison showed the draft's as „entfallen" or, where the draft has
 * none, nothing at all. Only where its number is the next in its law and the
 * next instruction does not carry it: a quoted item that reads like one
 * („4. In § 9 wird …") is out of turn.
 */
const MISTYPED_INSTRUCTION_RE = /^(\d+)([a-z]?)\.\s*(?:(?:Im|In|Dem|Den|Nach|Vor|Der|Die|Das)\s|§).*\s(?:laute[tn]|eingefügt|angefügt|ersetzt|entfällt|entfallen|vorangestellt)(?![\p{L}\d])/u
const NUMBER_RE = /^(\d+)[a-z]?\./
/** An item of a quoted list, „1. die Zuweisung von dem Land …", which RIS types as an instruction (Oberösterreich LGBl. Nr. 113/2019, § 62a in Z 29; 30.12.2026). */
const LIST_ITEM_RE = /^\d+[a-z]?\.\s+(?:der|die|das)\s/
function instructionsInTurn(xml: string): string {
  let last = 0
  return xml.replace(/<(absatz|ueberschrift) typ="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g, (element: string, tag: string, typ: string, inner: string, at: number) => {
    const text = risPlainText(inner)
    if (typ === 'promkleinlsatz' || (tag === 'ueberschrift' && /^Artikel\b/.test(text))) {
      last = 0
      return element
    }
    if (typ === 'novao1' || typ === 'novao2') {
      const number = Number(NUMBER_RE.exec(text)?.[1] ?? last)
      if (number <= last && LIST_ITEM_RE.test(text)) return `<absatz typ="satz">${inner}</absatz>`
      last = number
      return element
    }
    if (typ !== 'satz' && typ !== 'erltext' && !(tag === 'ueberschrift' && DIVISION_TYPES.has(typ))) return element
    const [, digits, letter] = MISTYPED_INSTRUCTION_RE.exec(text) ?? []
    if (!digits || Number(digits) !== last + (letter ? 0 : 1)) return element
    const next = /<absatz typ="novao[12]"[^>]*>([\s\S]*?)<\/absatz>/.exec(xml.slice(at + element.length))
    if (next && NUMBER_RE.exec(risPlainText(next[1]!))?.[0] === `${digits}${letter}.`) return element
    last = Number(digits)
    return `<absatz typ="novao1">${inner.replace(/(\d[a-z]?\.)\s*<tab\b[^>]*>/, '$1 ')}</absatz>`
  })
}

/**
 * The heading an instruction gives a division, where it is all the instruction
 * says: „Die Überschrift zum 1. Abschnitt lautet:" and „„Genehmigungs- und
 * Anzeigeverfahren“" (Burgenland LGBl. Nr. 23/2022, Z 1 and 20; 27.12.2026).
 * Set as a heading it was dropped with the divisions' own, and the draft's
 * words stood without their counterpart. Only between two instructions, with
 * its quotation opened and closed in it.
 */
const statedHeadings = (xml: string): string =>
  xml.replace(/(\blautet\b[^<]*:\s*<\/absatz>\s*)<(ueberschrift|inhaltsvz) typ="(?:g1|g2|spalte)"[^>]*>(\s*„[^„“<]*“\s*)<\/\2>(?=\s*(?:<absatz typ="novao[12]"|<\/abschnitt>))/g, '$1<absatz typ="satz">$3</absatz>')

/**
 * A formula RIS types as a § heading: „… wird nach folgender Formel
 * errechnet:" and „HOG(t) = 75/100 x Bemessungsgrundlage" (Burgenland LGBl.
 * Nr. 61/2018, § 2; 27.12.2026). Dropped with the headings, it stood as gone
 * against the draft. Only right behind a paragraph that ends in a colon, and
 * only where it holds a „=".
 */
const formulasSetAsHeadings = (xml: string): string => mapHeadings(xml, ({ typ, attrs, inner, text, above }) =>
  (typ === 'para' && text.includes('=') && /:\s*<\/absatz>\s*$/.test(above) ? `<absatz typ="satz"${attrs}>${inner}</absatz>` : null))

/**
 * Two headings of a quoted text under the type of something else, which the
 * reader drops (Burgenland, 27.12.2026). The heading of an Anlage that an
 * instruction writes anew, right under it and quoted: „Die Anlage des
 * Gesetzes lautet:" / „„Anlage" / „Leitfaden für …" (LGBl. Nr. 20/2016,
 * Z 70). And a § with its title as two centred entries of an
 * Inhaltsverzeichnis, alone between two paragraphs (LGBl. Nr. 73/2021, Z 54).
 */
const quotedHeadings = (xml: string): string => xml
  .replace(/(<absatz typ="novao[12]"[^>]*>(?:(?!<\/absatz>)[\s\S])*:\s*<\/absatz>\s*<ueberschrift typ=)"anlage"([^>]*>\s*„\s*Anlage\b(?:(?!<\/ueberschrift>)[\s\S])*<\/ueberschrift>)(\s*<ueberschrift typ=)?(?:"g[12]")?/g,
    (_, above: string, heading: string, below: string | undefined) => `${above}"para"${heading}${below === undefined ? '' : `${below}"para"`}`)
  .replace(/(<\/absatz>\s*)<inhaltsvz typ="eintrag"[^>]*halign="c"[^>]*>((?:(?!<\/inhaltsvz>)[\s\S])*)<\/inhaltsvz>\s*<inhaltsvz typ="eintrag"[^>]*halign="c"[^>]*>((?:(?!<\/inhaltsvz>)[\s\S])*)<\/inhaltsvz>(?=\s*<absatz\b)/g,
    (entries: string, above: string, number: string, title: string) => (PARAGRAPH_NUMBER_RE.test(risPlainText(number)) ? `${above}<ueberschrift typ="para">${number}</ueberschrift><ueberschrift typ="para">${title}</ueberschrift>` : entries))

/** „1. Im Inhaltsverzeichnis lautet der Eintrag zu § 118a:" */
const INSTRUCTION_LINE_RE = /^\d+[a-z]?\.\s*(?:Im|In)\s.*\slaute[tn]\s[^:]*:$/

/**
 * An instruction RIS types as a heading (Burgenland LGBl. Nr. 35/2025,
 * Artikel 4 Z 1) or as a list of one (Niederösterreich LGBl. Nr. 9/2022,
 * Artikel 6 Z 1), as the instruction it is (26.12.2026). The first was read
 * as nothing, the second as the end of the instruction before it.
 */
function mistypedInstructions(xml: string): string {
  const instruction = (inner: string): string | null =>
    (INSTRUCTION_LINE_RE.test(risPlainText(inner)) ? `<absatz typ="novao1">${inner}</absatz>` : null)
  return mapHeadings(xml, ({ typ, inner }) => (DIVISION_TYPES.has(typ) ? instruction(inner) : null))
    .replace(/<liste>\s*<aufzaehlung\b[^>]*>\s*<listelem>((?:(?!<\/?(?:listelem|liste)\b)[\s\S])*)<\/listelem>\s*<\/aufzaehlung>\s*<\/liste>/g, (list: string, inner: string) => instruction(inner) ?? list)
}

// ---------------------------------------------------------------------------

/**
 * The Landesgesetzblatt as the federal parser's blocks.
 *
 * What is a new law is decided per Artikel, not per document: a package can
 * enact a law in Artikel I and amend another in Artikel II (16087, 16099,
 * 16022 read one to two units of a whole new law while the gate was the
 * document).
 */
export function lgblBlocks(xml: string): TextBlock[] {
  const words = raisedPowers(inOnePiece(closedUpWords(quotedHeadings(formulasSetAsHeadings(statedHeadings(mistypedInstructions(instructionsInTurn(strayArticleHeadings(withoutSignature(xml))))))))))
  const headings = joinedTitles(restoreLostSigns(notesOnHeadings(divisionsAboveParagraphs(otherArtHeadings(markOwnArticles(paragraphHeadings(mistypedParagraphs(words))))))))
  return parseRisXml(atArticles(headings).map((part) => {
    const from = amendsFrom(part)
    return enacted(part.slice(0, from)) + part.slice(from)
  }).join(''))
}

/** Cut before each Artikel `markOwnArticles` marked. */
const atArticles = (xml: string): string[] => xml.split(/(?=<ueberschrift typ="g1"[^>]*>\s*(?:<[^>]+>\s*)*Artikel\b)/)

/** Whether anything but headings stands in it, in an element of whatever name. */
const holdsText = (xml: string): boolean => risPlainText(xml.replace(HEADING_RE, '')) !== ''

/**
 * What the headings of a Landesgesetzblatt name, read off RIS's XML as it
 * comes: the witness `lgblReading` holds the reading against. Of the passes
 * above it runs two, the one that takes out the signature and the one that
 * tells the law's own Artikel from a quoted one. A § or an Artikel only where
 * text stands under it („§ 12 entfällt" has none to read), a § only before
 * the first instruction, behind which it is quoted. Not a witness by the
 * instructions' numbers: the Länder themselves leave some out (Salzburg
 * LGBl. Nr. 61/2024, Z 38 to 40).
 */
export function namedInHeadings(xml: string): { article: string | null; paragraphs: string[] }[] {
  return atArticles(markOwnArticles(strayArticleHeadings(withoutSignature(xml)))).flatMap((part) => {
    const instruction = part.search(INSTRUCTION_RE)
    const headings = [...part.matchAll(HEADING_RE)].map((m) => ({ lines: m[3]!.split(LINE_BREAK_RE).map(risPlainText), at: m.index }))
    const numbered = headings.flatMap(({ lines, at }) => {
      const number = /^§\s*(\d+[a-z]*)/.exec(lines.find((line) => PARAGRAPH_NUMBER_RE.test(line)) ?? lines[0]!)?.[1]
      return number && (instruction < 0 || at < instruction) ? [{ id: `§${number}`, at }] : []
    })
    const paragraphs = numbered.filter(({ at }, i) => holdsText(part.slice(at, numbered[i + 1]?.at))).map(({ id }) => id)
    const article = articleDesignation(headings[0]?.lines[0] ?? '')
    return paragraphs.length || (article && holdsText(part)) ? [{ article, paragraphs }] : []
  })
}

/** Its units: of the whole document, since a clause can stand above „Artikel I" and open the instruction under it (Kärnten LGBl. Nr. 52/2025). */
export const unitsOfLgbl = (blocks: readonly TextBlock[]): LawUnit[] => withAmendedLaws(segmentUnits(blocks), blocks).map((unit) => ({ ...unit, text: unit.text.trim() }))

/** The Kundmachung's units, from the Landesgesetzblatt's RIS XML. */
export const lgblUnits = (xml: string): LawUnit[] => unitsOfLgbl(lgblBlocks(xml))
