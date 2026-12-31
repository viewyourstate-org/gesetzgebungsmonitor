/**
 * A Land's draft, from the text of its PDF, as the blocks `segmentUnits`
 * reads (22.10.2026) — so the § comparison the Bund's drafts have can hold a
 * Land's Begutachtungsentwurf against its Kundmachung in the
 * Landesgesetzblatt (RIS XML, which the existing parser reads).
 *
 * PURE MODULE — the PDF's text comes in as pages; extracting it is the
 * caller's.
 *
 * A Land publishes its drafts only as PDF: there is no RIS Begutachtung for
 * Landesrecht. What the PDF's text layer gives is clean on the drafts read
 * (Oberösterreich, 2026): page numbers, Salzburg's running head (`pageLines`),
 * no split words but the ordinary hyphenation, and the legal text in the legistic form the
 * Landesgesetzblatt prints — Artikel, the clause „… wird wie folgt geändert:",
 * numbered instructions, the new wording in quotes.
 *
 * So no layout is reconstructed. Lines are joined into paragraphs, and two
 * kinds are typed: the Artikel, because it resets the numbering per law,
 * and the instruction — a paragraph that opens with a number, stands
 * outside any quote, and follows a clause „… wird wie folgt geändert:" in
 * the same Artikel. All three, because a new law's own Ziffern („1. die
 * …") are numbered and unquoted too, and a quoted § can hold a numbered list.
 * Where a draft leaves out the clause, a closing quote or the right number,
 * the paragraph must say itself what it does and to which place (`instructs`).
 * Everything else is plain text, which `segmentUnits` appends to the open
 * unit.
 */
import type { TextBlock } from '../lawtext/lawUnits'
import { ANNEX_CLS } from './annexesApart'
import { RUNS_ON_RE } from './landTgu'
import { HYPHEN_STAYS_RE } from './landTguMarks'
import { SIGNING_OFFICE } from './lgblSignature'
import { headLines } from './texts/pageHead'

/** Running header and footer lines of the Land's draft template. */
/* Tirol's running head is its Geschäftszahl and version: „VD-173/2-2026 Fassung vom 9. März 2026" (23.10.2026),
   and a Geschäftszahl of three parts, „VD-1590/1/33-2026 Fassung vom 24. August 2026" (21.11.2026: 26 lines in the
   1,365 cached Land PDFs, read as law in 575/2026's §§ until then; every other line with „Fassung vom" runs on). */
export const NOISE_RE = /^(?:Seite \d+(?: von \d+)?|\d+ von \d+|- ?\d+ ?-|\d+|[A-Z]:\\.*\.docx?\b.*|E n t w u r f|[A-Z]{2,5}-\d+(?:\/\d+){1,2}-\d{4} Fassung vom \d{1,2}\. \p{L}+ \d{4})$/u

/**
 * A page's number, standing alone: page furniture only as the page's first
 * or last line of text (19.11.2026). Dropped wherever it stood until then,
 * and with it every table value printed on a line of its own — the
 * percentages of Salzburg's Landesbedienstetengesetz § 130 (34234), the
 * Tarifposten of its Kehrtarif (34874): against the Landesgesetzblatt, which
 * keeps them, the Landtag read as having inserted them; between two PDFs a
 * changed value read as unchanged. The rule the Salzburg
 * Textgegenüberstellung's reader applies (`withoutPageNumber`). Old against
 * new over 848 cached Land PDFs (606 with law text): 23 change, each a number
 * restored — a table cell, a Tarifpost, a year in a title („für das Jahr
 * 2026") — or a running head dropped (below); no page number entered a block.
 */
const BARE_NUMBER_RE = /^\d+$/
/**
 * Salzburg's running head — the file's path and Word's save stamp, „Q:\2003\
 * GESETZ-BEARBEITEN-AKTUELL\….docx \ 27.11.2025 07:29:00" — tested line by
 * line (19.11.2026): wrapped onto two lines, neither line held both the path
 * and „.docx", `NOISE_RE` passed both, and the head read as law (33547). A
 * network path „\\land-sbg\…" too (a 2024 draft). Not every line that names
 * „.docx": law text can name a file format. Steiermark's template of 2011
 * prints its own name over the first page, „LegHB_VorA1_V2.0_10/2011 1".
 */
const RUNNING_HEAD_RE = /^(?:[A-Z]:\\|\\\\)\S|^LegHB_\S+(?: \d+)?$|\.docx?\s*\\\s*\d{2}\.\d{2}\.\d{4}\s+\d{2}:\d{2}(?::\d{2})?$/

/**
 * Kärnten's session stamp, „REG.SITZG.", over every page of a Vorlage for
 * the Regierungssitzung (20.11.2026). Joined to the line before it, it read
 * as law: in an instruction across a page break, in an Artikel's title
 * („Artikel II Änderung des Kärntner Dienstrechtsgesetzes 1994 REG.SITZG.")
 * — against the draft and against the Landesgesetzblatt 198 units of
 * Kärnten's station pairs showed it inserted or removed, 128 changed by
 * nothing else (ktn-104907-2025-32). Measured over 848 cached Land PDFs:
 * 170 lines in 34 PDFs, every one Kärnten's, every one the stamp alone —
 * „REG.SITZG." 161, „REG.SITZG" 7, „REG-SITZG." 2 — and every one the
 * page's first line once its page number („1 von 20") is dropped. So only
 * there: a page's own furniture by its place, as the bare number is.
 * Kärnten's Textgegenüberstellung carries it too (`ktnLines`, 13.12.2026).
 */
export const SESSION_STAMP_RE = /^REG[.-]SITZG\.?$/

/**
 * The number Burgenland's Landtag stamps on the first page of every
 * document it registers, „22 - 940" and since 2025 „2100-0343"
 * (27.12.2026): that page's first line of text or its last, and there also
 * behind the last word without a space („… §§ 8 bis 10.“22 - 1282"). Against
 * the draft it read as inserted into the § at the page's foot, in 7 of 24
 * sampled Vorlagen. So the first page's edges only: over the 1,012 cached
 * Land PDFs it takes a line from 43, every one Burgenland's.
 */
const LANDTAG_STAMP_RE = /(?<![\d\s–-])\d{2}(?:00)? ?- ?\d{3,4}$/
export function withoutLandtagStamp(page: string): string {
  const lines = page.trim().split('\n')
  if (LANDTAG_STAMP_RE.exec(lines[0]!.trim())?.index === 0) return lines.slice(1).join('\n')
  return [...lines.slice(0, -1), lines.at(-1)!.trim().replace(LANDTAG_STAMP_RE, '')].join('\n')
}

/**
 * An instruction's number with its full stop set off or doubled, „34 . § 24
 * Abs. 6 lautet:", „2 .Im § 52", „13.. § 19 Abs 7" (30.12.2026: six drafts of
 * three Länder lost the instruction into the one above it). Only before a §:
 * Salzburg's „1.. Im Abs 4 wird …" is a „1.1." short of its second number.
 */
const NUMBER_STOP_RE = /^(\d+[a-z]?)(?: \.|\.\.)\s?(?=(?:\p{Lu}\p{Ll}+ )?§)/u

/** The heading over a law's list of its §§, „Inhaltsverzeicnis" in the Vorlage to Salzburg LGBl. Nr. 95/2022 (30.12.2026). */
const CONTENTS_RE = /^Inhaltsverzeich?nis$/i

/** An Artikel's numeral typed with a small L, „Artikel lI" (Oberösterreich LGBl. Nr. 92/2018 and its Vorlage; 30.12.2026). */
export const withCapitalI = (numeral: string): string => numeral.replaceAll('l', 'I')
const ARTICLE_WITH_L_RE = /^Artikel [IVXl]*l[IVXl]*(?=\.?$)/

/** A page's lines of law text: without its running head and footer (`headLines` too), a session stamp at its head, and a bare number at its edge (`BARE_NUMBER_RE`). */
function pageLines(page: string): string[] {
  const all = page.split('\n').map((l) => l.replace(/\s+/g, ' ').trim().replace(NUMBER_STOP_RE, '$1. ').replace(ARTICLE_WITH_L_RE, (line) => `Artikel ${withCapitalI(line.slice(8))}`))
    .filter((l) => l && !RUNNING_HEAD_RE.test(l) && (BARE_NUMBER_RE.test(l) || !NOISE_RE.test(l)))
  const stamped = SESSION_STAMP_RE.test(all[0] ?? '') ? all.slice(1) : all
  const lines = stamped.filter((l, k) => !BARE_NUMBER_RE.test(l) || (k > 0 && k < stamped.length - 1))
  return lines.slice(headLines(lines))
}

/** A row of a table of figures by its first cell, a year or a step: „2001 1,674", „2 - 2427,1 2610,1 -". */
const FIGURES_ROW_RE = /^(\d{1,4})(?: (?:[\d.,]*\d|[-–]))+$/
const rowNumber = (line: string | undefined): number => Number(FIGURES_ROW_RE.exec(line ?? '')?.[1] ?? NaN)

/**
 * A page's lines without the head of a table that runs on from the page
 * before (27.12.2026): Word prints it again on each page, „Jahr Faktor"
 * above 2002 as above 1973, and against the Landesgesetzblatt, which has no
 * pages, it read as struck (Burgenland LGBl. Nr. 38/2025, § 1). Only where
 * the rows' numbers go on across the break and the page before prints the
 * same head: a head of the next table stands above its own first row, and a
 * title may stand twice. Over the 2,136 cached Land PDFs it takes a head
 * from 10 pages, each read.
 */
function withoutRepeatedHead(page: readonly string[], before: readonly string[]): readonly string[] {
  const head = page.findIndex((line) => !Number.isNaN(rowNumber(line)))
  if (head < 1 || rowNumber(page[head]) !== rowNumber(before.at(-1)) + 1) return page
  const printed = before.some((_, at) => page.slice(0, head).every((line, k) => before[at + k] === line))
  return printed ? page.slice(head) : page
}

/** Where the legal text begins: the enacting clause. */
/* A Verordnung is issued, not resolved: „Auf Grund des § … wird verordnet:".
   Kärnten and Steiermark name their Landtag inside the clause („Der Landtag
   von Kärnten hat beschlossen:", 71 lines in the 849 cached Land PDFs; „Der
   Landtag Steiermark hat beschlossen:", 35), and until 21.11.2026 the reader
   started at the title fallback below and left their single laws unnamed.
   Niederösterreich dates its clause and leaves the day blank („Der Landtag
   von Niederösterreich hat am …………… beschlossen:"), and its Verordnungen
   end the clause without „wird" („Die NÖ Landesregierung hat am … aufgrund
   des § 8 Abs. 2 des NÖ Bestattungsgesetzes 2007, LGBl. 9480 in der
   Fassung LGBl. Nr. 104/2025, verordnet:", „… LGBl. Nr. 81/2022
   verordnet:"): until 13.12.2026 none of its ten cached drafts had a law
   text, all ten have one now, the tenth through `enactingLineOf`
   (`corpus:eu-laender`; every other Land's reading unchanged). The dated
   form only with its colon: „Der Landtag hat am 5. Mai 2024 beschlossen"
   at a line's end in prose is no clause (no cached line moves). */
const ENACTING_RE = /(?:Landtag(?: von (?:Kärnten|Niederösterreich)| Steiermark)? hat (?:beschlossen:?|am [^:]{1,60} beschlossen:)|wird verordnet:?)$|[,\d] verordnet:$/

/**
 * The line of the enacting clause, or -1. A clause the PDF wraps before its
 * last word is read across that one break by the same rule: „…, LGBl.
 * Nr. 104/2025," and then „verordnet:" alone (NÖ's tenth cached draft, the
 * Totenbeschau-Vergütungsverordnung), and since 26.12.2026 „… wird" /
 * „verordnet:": eight Verordnungen of Burgenland and four of Salzburg had
 * no text for it.
 *
 * A Landtag's clause that names what it carries out runs over as many as
 * four lines, and the first of them is returned (29.12.2026): „Der Landtag
 * Steiermark hat – teilweise in Ausführung der Grundsatzbestimmungen des
 * Krankenanstalten- und" / „Kuranstaltengesetzes, … BGBl. I Nr. 49/2008, -
 * beschlossen:". Over 1,066 cached Land PDFs, 31 drafts of Steiermark and
 * one of Kärnten got their title by it, and one its whole law text.
 */
export function enactingLineOf(lines: readonly string[]): number {
  for (const [i, l] of lines.entries()) {
    if (ENACTING_RE.test(l) || (l.trim() === 'verordnet:' && /(?:[,\d]|\bwird)$/.test(lines[i - 1]?.trim() ?? ''))) return i
    if (!/(?:^|\s)beschlossen:$/.test(l.trim())) continue
    const above = lines.slice(Math.max(0, i - 3), i).findLastIndex((o) => LANDTAG_HAS_RE.test(o))
    if (above >= 0) return Math.max(0, i - 3) + above
  }
  return -1
}
const LANDTAG_HAS_RE = /^\s*Der (?:\p{L}+ )?Landtag(?: (?:von )?\p{L}+)? hat\b/u
/** The forms a document prints a heading in: as written, in capitals, letter-spaced. */
const asHeading = (heading: string): string => [heading, heading.toUpperCase()].flatMap((h) => [h, [...h].join(' ')]).join('|')

/** Where it ends, if the PDF goes on: the explanations or the comparison after it. */
/* And at a Vorblatt (15.11.2026). Burgenland and Wien print one between the
   law and its Erläuterungen, and the reader went on into it — its
   „Problem", „Ziel", „Finanzielle Auswirkungen" read as law, in the Länder
   comparison, the Textgegenüberstellung guard (Wien) and the EU reader's
   blocks (Burgenland's Verordnung on the Windkraft- und Photovoltaikabgabe,
   85a6a5d5). Measured over 697 cached Land PDFs: the word stands on 144
   lines in 142 of them; 110 lie inside the law as the reader takes it, every
   one the bare heading „Vorblatt", and none stands before a law the reader
   finds. In running text it reads „siehe Vorblatt", „im Vorblatt", „auf das
   Vorblatt" — never at the line's start — so only the heading ends the law:
   alone on its line, or „Vorblatt und Erläuterungen …" (Steiermark). Old
   against new over those PDFs: 108 change, each one the law cut at its
   Vorblatt with every block before it unchanged; the EU reader, which cuts
   there itself (`landGesetzestext.ts`), reads the same.

   „Erläuterungen" too only as a heading (26.12.2026): alone, with a colon,
   or „Erläuterungen zum Entwurf …". Two laws have the word at the start of
   a wrapped line, „die erforderlichen / Erläuterungen samt den vorgebrachten
   Erinnerungen", and lost every § behind it (Burgenland's
   Raumplanungsgesetz 21 of 31). And in every form such a heading is printed
   in, „Vorblatt:", „ERLÄUTERNDE BEMERKUNGEN", „E r l ä u t e r u n g e n":
   five drafts, three of them Salzburg's, had their Erläuterungen in the last
   unit. */
export const AFTER_LAW_RE = new RegExp(String.raw`^(?:(?:${asHeading('Erläuterungen')})(?=$|:|\s+zu[mr]?\b)|(?:${asHeading('Erläuternde Bemerkungen')})(?=$|:)|(?:${asHeading('Vorblatt')})(?=$|:|\s+und\s+Erläuterungen)|Textgegenüberstellung\b|[AB]\.\s+(?:Allgemeiner|Besonderer)\s+Teil\b)`)

/**
 * The signature that closes a law, an office that signs: „Für die
 * Landesregierung:", „Der Landeshauptmann:", in Vienna two on one line, „Der
 * Landeshauptmann: Der Landesamtsdirektor:" (26.12.2026).
 */
const SIGNATURE_RE = new RegExp(String.raw`^(?:(?:${SIGNING_OFFICE}:(?: |$))+|(?=Für )${SIGNING_OFFICE})$`, 'u')

/** An Anlage's heading, at the line's start. */
const ANNEX_LINE_RE = /^(?:Anlagen?|Anhang|Beilagen?)\b/

/** The lines behind this one, up to the Erläuterungen. */
function linesBehind(lines: readonly string[], at: number): readonly string[] {
  const end = lines.findIndex((line, i) => i > at && AFTER_LAW_RE.test(line))
  return lines.slice(at + 1, end < 0 ? undefined : end)
}

/** Whether the lines hold law still: a §, an instruction, or the end of a quotation opened above them. */
const lawGoesOn = (lines: readonly string[]): boolean => quoteDepth(lines.join(' ')) < 0 ||
  lines.some((line) => BARE_PARAGRAPH_RE.test(line) || (NUMBERED_RE.test(line) && opensInstruction(line)))

/**
 * The law without its signature. The Landesgesetzblatt's side takes its own
 * out (`lgblSignature.ts`); left in, it read as text the Kundmachung struck
 * from the last §. Without its colon an office signs only below the end of a
 * sentence. It closes the law only where no law follows it: a form that a
 * Novelle quotes has a signature of its own, inside the quotation. Read over
 * the 1,973 cached Land PDFs: 162 drafts lose one, every line left out a
 * signature. An Anlage printed behind it stays (`opensAnnexes`).
 */
function lawUnsigned(lines: readonly string[]): readonly string[] {
  const at = lines.findIndex((line, i) => SIGNATURE_RE.test(line) && (line.endsWith(':') || /[.“”]$/.test(lines[i - 1] ?? '')) && !lawGoesOn(linesBehind(lines, i)))
  if (at < 0) return lines
  const behind = linesBehind(lines, at)
  const annex = behind.findIndex((line) => ANNEX_LINE_RE.test(line))
  return [...lines.slice(0, at), ...(annex < 0 ? [] : behind.slice(annex))]
}

const ARTICLE_LINE_RE = /^Artikel\s+(?:[IVXL]+|\d+[a-z]?)\.?$/
/**
 * An Artikel of the law that is amended, quoted in its new wording (30.12.2026):
 * „7. Art. 48 und Art. 49 lauten:" / „„Artikel 48" / … / „Artikel 49". The
 * second stands without a quote of its own, opened a law of the package, and
 * every instruction behind it was lost: against the Landesgesetzblatt twelve
 * of Steiermark's Landes-Verfassungsgesetz read as inserted by the Landtag
 * (LGBl. Nr. 69/2025). Told by its number, for a package counts its Artikel
 * from one and a quote is not always closed. Of 3,992 Artikel in the 3,259
 * cached Land PDFs, 6 in 4 documents, each a Landesverfassung's.
 */
const isQuotedArticle = (line: string, articlesBefore: number): boolean =>
  Number(/^Artikel\s+(\d+)/.exec(line)?.[1] ?? 0) > articlesBefore + MOST_SKIPPED
/** What an Artikel's title line says — never the amending clause under an untitled Artikel. */
const ARTICLE_TITLE_RE = /^(?:Änderung|Inkrafttreten|Außerkrafttreten|Übergangs|Schluss|Aufhebung|Erlassung|Umsetzung|Verweis|(?:Landes)?[Gg]esetz\b|Verordnung\b)/
/** The clause that turns the paragraphs after it into instructions. */
/* „wird wie folgt geändert:" (Oberösterreich), „wird geändert wie folgt:"
   (Salzburg) — and without the „wird" a Salzburg draft dropped (31136). */
export const AMENDING_RE = /(?:(?:wie folgt|folgendermaßen) geändert|geändert wie folgt):?$/
/* „7.§ 13a Abs. 2 lautet:" like „7.Im § 8": the space after a number is lost
   before a § too (26.12.2026: ten drafts of five Länder). */
const NUMBERED_RE = /^(\d+)[a-z]?\.(?:\s|(?=[\p{Lu}§]))/u
/**
 * A sub-instruction's number: a number, a dot, and a digit straight after —
 * „15.1.1.", „26a.1.", „18.1a.", „1.1.a", „2.1 Abs", „19.1.Nach" — or the
 * draft's „2. 2." (19.11.2026). Salzburg nests its instructions three levels
 * deep, letters them and drops a dot or a space; RIS sets the inner ones as
 * `novao2`. Only „2.2. " joined its instruction until then: every other
 * form opened a unit of its own on the Landesgesetzblatt's side only —
 * `segmentUnits` took „15." for the number and named the rest „Z15#dup" —
 * while the PDF reader keeps the same lines inside instruction 15
 * (`NUMBERED_RE` refuses a number a digit follows). Identical texts read
 * as the instruction „geändert" and each sub-instruction „neu" (Salzburg
 * 32075: Z15 and 13 „Z15#dup"), and where the instruction's own line was
 * short, the table-of-contents rule of `segmentUnits` dropped it. Old
 * against new over 309 cached Land XMLs: 39 move, every one Salzburg's, 227
 * „#dup" units joined to their instruction; none of the 23 Oberösterreich
 * XMLs moves, nor any PDF's blocks. Not an instruction whose division is an
 * ordinal with no space after it, „2. 3.Teil Z 16 lautet:": that is
 * instruction 2, and the 3. Teil its address (review, 19.11.2026).
 */
const SUB_INSTRUCTION = String.raw`\d+[a-z]?\.(?:\d|\s\d+[a-z]?\.(?!\s?(?:Teil|Abschnitt|Unterabschnitt|Hauptstück)))`
/* A sub-instruction of a nested numbering („2.1.", and the draft's „2. 2."):
   part of instruction 2, as the Landesgesetzblatt reads it (Salzburg). */
const SUB_NUMBERED_RE = new RegExp(`^${SUB_INSTRUCTION}`)
/* An instruction whose number lost its dot („2 Im § 34 …", Salzburg) — taken
   only as the next number of the sequence, saying what it does. */
const UNDOTTED_RE = /^(\d+)\s+(?=(?:Im|Dem|Nach|Vor|Der|Die|Das|In|§)\s)/
/** What an instruction does to its place, as the participle of „wird … eingefügt". */
const DONE = 'eingefügt|angefügt|ersetzt|eingeführt|aufgehoben|vorgenommen|(?:ab)?geändert|bezeichnet|gestrichen|vorangestellt|vorangesetzt|ergänzt'
/** What an instruction says it does — the second signal beside the number; „lautete" is a draft's slip (Burgenland LGBl. Nr. 35/2021), and so is „nach Abs 1eingefügt" (Salzburg LGBl Nr 85/2024). */
const INSTRUCTION_VERB_RE = new RegExp(String.raw`(?<!\p{L})(?:lautete?|lauten|entfällt|entfallen|erhält|erhalten|(?:ein|an)zufügen|${DONE})(?!\p{L})`, 'u')
/**
 * A law cited with its last amendment, „…, zuletzt geändert durch das
 * Gesetz BGBl. I Nr. 117/2025," (12.12.2026): „geändert" there names an
 * earlier act, not what this paragraph does. Tirol 2026-274 and 2026-278
 * quote a new Absatz that lists the Bundesgesetze it refers to, one
 * numbered line each; inside the open quote, item „4." was the next number
 * after instruction 3 and, by this „geändert", said what it does, so the
 * list's last items each opened an instruction (seven „entfallen" against
 * the Landesgesetzblatt, which keeps the list in one instruction).
 */
const CITED_AMENDMENT_RE = /\bgeändert\s+durch\b/g

/** Whether a paragraph says what an instruction does, its citations of earlier amendments aside. */
function saysInstruction(para: string): boolean {
  return INSTRUCTION_VERB_RE.test(para.replace(CITED_AMENDMENT_RE, ''))
}

/** The place an instruction names. */
const NAMES_PLACE_RE = /§|\bArt\.?\s?[\dIVXL]|\b(?:Abs|Anlagen?|Artikel|Abschnitt|Hauptstück|Inhaltsverzeichnis|Titel|Promulgationsklausel)\b/
/** The words before a place: „Im § 9", „Nach dem IV. Hauptstück". */
const PLACE_LEAD = String.raw`(?:In|Im|Dem|Den|Der|Die|Das|Nach|Vor)\s+(?:(?:dem|den|der)\s+)?`
/** The place right behind the number: „5. Im § 9", „2. Die Überschrift", „4. Nach dem IV. Hauptstück" — a division only behind such a word, for „1. Hauptstück" is a heading. */
const OPENS_WITH_PLACE_RE = new RegExp(String.raw`^\d+[a-z]?\.\s?(?:(?:${PLACE_LEAD})?(?:§|(?:Abs|Anlage|Artikel|Inhaltsverzeichnis|Titel|Überschrift)\b)|${PLACE_LEAD}(?:[IVXL]+|\d+)[a-z]?\.\s+(?:Abschnitt|ABSCHNITT|Unterabschnitt|Hauptstück|HAUPTSTÜCK|Teil|TEIL)\b)`)

/** As many numbers as a draft may skip where the next instruction shows by its words that it is one. */
const MOST_SKIPPED = 5

/** Whether a paragraph says what it does and where: an instruction by its words alone. */
const instructs = (para: string): boolean => saysInstruction(para) && NAMES_PLACE_RE.test(para)

/** The word an instruction opens with where its place comes further on: „Der bisherige § 7", „Im ersten Satz des § 5", „Das Wort „a" in § 4". */
const OPENS_WITH_LEAD_RE = /^\d+[a-z]?\.?\s?(?:\(Verfassungsbestimmung\)\s)?(?:In|Im|Dem|Den|Der|Die|Das|Nach|Vor|Am|An|Anstelle|Bei|Es|Art)\b/

/**
 * Whether a numbered paragraph opens as an instruction and not as an item of
 * a list, which opens in lower case or with its noun: „2. durch Verzicht",
 * „6. Flächen, die im Plan als Grünland bezeichnet sind". An item can hold
 * an instruction's verb and a place as well, so its first word decides
 * (26.12.2026, read over the 1,973 cached Land PDFs).
 */
const opensInstruction = (para: string): boolean =>
  OPENS_WITH_PLACE_RE.test(para) || (OPENS_WITH_LEAD_RE.test(para) && instructs(para))

/** Whether a numbered paragraph can be an instruction at all: it says what one does, or opens with a place, whatever its verb. */
const mayInstruct = (para: string): boolean =>
  saysInstruction(para) || OPENS_WITH_PLACE_RE.test(para) || (OPENS_WITH_LEAD_RE.test(para) && NAMES_PLACE_RE.test(para))

/**
 * Whether a paragraph instructs on the table of contents, whose entries the
 * lines under it are. One that only names it lists what comes into force,
 * „1. das Inhaltsverzeichnis, § 5 Abs. 2," / „§ 7 mit 1. Jänner 2025;"
 * (26.12.2026: 16 drafts of Steiermark, Salzburg and Burgenland had lost up
 * to 178 words of that list, read as entries). Nor where the list says what
 * falls away with it: „1. der Titel, das Inhaltsverzeichnis, …" (Burgenland
 * LGBl. Nr. 61/2025, Z 53; 27.12.2026), and not „1. im Inhaltsverzeichnis
 * wird …", an instruction (Salzburg 32075).
 */
const amendsContents = (para: string): boolean => /Inhaltsverzeichnis/.test(para) && !/^\d+[a-z]?\.\s+(?:das|der|die)\s/.test(para) && saysInstruction(para)

/** How many quotes a text opens minus how many it closes; a quote can close with the English mark, „…” (26.12.2026: two drafts of Oberösterreich lost instructions behind one). */
function quoteDepth(text: string): number {
  const open = (text.match(/[„»]/g) ?? []).length
  const close = (text.match(/[“”«]/g) ?? []).length
  return open - close
}
/** A line that opens a paragraph of its own. „7.Im § 8 …": the PDF drops
 *  the space after a number now and then (16120). */
const OPENS_RE = /^(?:\d+\.\s?\d+\.\s|\d+\s+(?:Im|In|Dem|Nach|Vor)\s|[„"»]?\d+[a-z]?\.(?:\s|(?=[\p{Lu}§]))|[„"»]?\(\d+[a-z]?\)\s|[„"»]?§{1,2}\s*\d|[–-]\s|[„"»]?Artikel\s)/u
/**
 * What the RIS parser leaves out of the Landesgesetzblatt, left out here too
 * so the two sides compare like with like (measured on 16120, 22.10.2026):
 * a quoted division heading — „4. Abschnitt", „V. ABSCHNITT", „6.Abschnitt",
 * Salzburg's „IVa. Umsetzungshinweis, …" — and the title lines under it —
 * which RIS sets as a heading and `segmentUnits` drops as payload, and the
 * § entries of a table of contents, which RIS sets as `inhaltsvz`.
 */
const DIVISION_RE = /^[„"»]?(?:\d+[a-z]?|[IVXL]+)\.\s*(?:Abschnitt|Unterabschnitt|Hauptstück|Teil):?(?:\s.*)?$/i
/** Without its full stop and alone on its line: „7 Abschnitt" (Burgenland LGBl. Nr. 102/2019; 27.12.2026). */
const DIVISION_UNSTOPPED_RE = /^\d{1,2} (?:Abschnitt|Unterabschnitt|Hauptstück|Teil)$/
/** With its number behind it, alone on its line: „Abschnitt 2" (Burgenland LGBl. Nr. 69/2023; 27.12.2026). */
const DIVISION_NUMBER_BEHIND_RE = /^(?:Abschnitt|Unterabschnitt|Hauptstück|Teil) (?:\d{1,2}|[IVXL]+)$/i
/** The title of a division can go on with a date: „… Gemeindeamtsleiter ab" / „1. Jänner 2024" (LGBl. Nr. 34/2024). */
const DATE_LINE_RE = /^\d{1,2}\. (?:Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\b/
/* Nor a cross-reference wrapped onto its own line (15.11.2026): „… Soweit
   jedoch Förderungsmaßnahmen nach dem / 4. Unterabschnitt geboten sind, …"
   (Tirol 2026-135, § 7) took the pattern above for a heading, and the reader
   dropped it and every line after it up to the next opener — the rest of the
   Absatz, gone from the Länder comparison and the EU reader. A heading has
   nothing after the division word, or a title; running text goes on in
   lower case. A separate test, case-sensitive: under the `i` the pattern
   above needs for „ABSCHNITT", a case test is none (see 12.11.2026 below).
   It holds for the Roman pattern below too, which takes „II. Abschnitt bei
   den Bestimmungen …" for a title. Measured over 692 cached Land PDFs:
   1.498 lines matched, 1.368 a bare heading, 114 a title (each in capitals
   or a repeated „2. ABSCHNITT"), 3 instructions kept anyway, and 11 running
   text — each going on in lower case, none of the headings. Old against new
   over those PDFs and Tirol 2026-135's two: 7 change, every change text
   restored, no block lost, no heading kept. Nor one that names the division's
   title in brackets and goes on behind a comma: „7. Abschnitt
   (Dienstfreistellungen), der 8. Abschnitt …" (Burgenland LGBl. Nr. 95/2019;
   27.12.2026). */
const DIVISION_RUNNING_RE = /^[„"»]?(?:\d+[a-z]?|[IVXL]+[a-z]?)\.\s*(?:[Aa]bschnitt|ABSCHNITT|[Uu]nterabschnitt|UNTERABSCHNITT|[Hh]auptstück|HAUPTSTÜCK|[Tt]eil|TEIL)\s+(?:\p{Ll}|\([^)]*\),)/u
/* A Roman numeral and a title on the same line („IVa. Umsetzungshinweis,
   Verweisungen auf das Unionsrecht", „VIIa. ABSCHNITT") — case-sensitive
   (12.11.2026): under the `i` the first pattern needs, „lit. a, …" and „lt.
   Verteiler" read as a numeral „li"/„l", a letter and a title, and the reader
   dropped them and every line after them up to the next opener — law text,
   gone from the Länder comparison and the EU reader (ooe-2025-16101 § 12
   Abs. 1). Nor is it a numeral the next word declines or counts — a
   cross-reference wrapped onto its own line („I. Teiles dieses Hauptstückes
   zuzulassen, …", „IV. Abschnitts, soweit …") or a row of a salary table
   („I. Dienstklasse"), whose cells RIS reads as text (`risXml.ts`). Measured
   over 1.232 cached Land PDFs: 16 change, every change law text restored,
   no line dropped that was kept before. */
const ROMAN_DIVISION_RE = /^[„"»]?[IVXL]+[a-z]?\.\s+(?!(?:Abschnitt|Unterabschnitt|Hauptstück|Teil)e?s\b|Ordnung\b|Dienstklasse\b)\p{Lu}\D*$/u
const isDivision = (line: string) => (DIVISION_RE.test(line) || DIVISION_UNSTOPPED_RE.test(line) || DIVISION_NUMBER_BEHIND_RE.test(line) || ROMAN_DIVISION_RE.test(line)) && !DIVISION_RUNNING_RE.test(line)
const TOC_ENTRY_RE = /^[„"»]?§{1,2}\s*\d+[a-z]*(?:\s+\S|[“"«]?$)/

/** A new law's § designation alone on its line („§ 2"); its title follows. */
const BARE_PARAGRAPH_RE = /^§\s*(\d+[a-z]*)\.?$/

/** Two lines of one text as one. */
export function joinTwoLines(a: string, b: string): string {
  if (!a.endsWith('-') || a.endsWith(' -')) return `${a} ${b}`
  // A suspended compound part („Arbeits- und …") keeps its hyphen and its space.
  if (HYPHEN_STAYS_RE.test(b)) return `${a} ${b}`
  // „Gleich-" + „behandlung": the line break split one word.
  if (/^\p{Ll}/u.test(b)) return `${a.slice(0, -1)}${b}`
  // „Agrarrecht-" + „Organisationsgesetz": a compound, hyphen and all.
  return `${a}${b}`
}

/**
 * A § whose sign the PDF lost (19.11.2026): Salzburg's Glücksspielgesetz
 * prints „Spielgeheimnis" / „§ 36" like every § around it, and the text
 * layer holds „Spielgeheimnis" / „36". Kept as text, the heading and the
 * number ran into § 35 („… jährlich zu berichten. Spielgeheimnis 36"), and
 * against the Landesgesetzblatt § 35 read as changed and § 36 as inserted
 * (sbg-31605). A bare number is the lost „§ N" only where all three say so:
 * it is the next number after the last § the text set, the line above is a
 * title (no closing punctuation), and the § opens below it with „(1)". A
 * table cell meets none of these by itself.
 */
function restoreLostSigns(lines: string[]): string[] {
  let last: number | null = null
  return lines.map((line, k) => {
    const sign = BARE_PARAGRAPH_RE.exec(line)
    if (sign) {
      last = Number.parseInt(sign[1]!, 10)
      return line
    }
    if (!BARE_NUMBER_RE.test(line) || last === null || Number(line) !== last + 1) return line
    const above = lines[k - 1] ?? ''
    if (!above || /[.,;:)]$/.test(above) || !/^\(1\)\s/.test(lines[k + 1] ?? '')) return line
    last = Number(line)
    return `§ ${line}`
  })
}

/**
 * A line that opens like a paragraph of its own and is the sentence's next
 * word where the line above runs on (`RUNS_ON_RE`, 21.11.2026): a cited §
 * („… § 27 Abs. 7 Z 1," / „§ 29 Abs. 4, … ersetzt.", Oö. 2026-16118; „…
 * aus einem der im" / „§ 3 Abs. 1 genannten Gründe“ ersetzt.", 2026-16120)
 * or a date („… bis zum" / „31. August des aktuellen Jahres“ …", Tirol
 * 2026-730). Opened, each cut its instruction in two, and the § it named
 * was named by no instruction. Not a numbered item of a list, which opens
 * after „und", „oder" or a comma as well.
 */
const WRAPPED_OPENER_RE = /^(?:§{1,2}\s*\d|\d{1,2}\.\s+(?:Jänner|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\b)/

/**
 * How the second instruction of a draft opens that numbers none of them:
 * „In § 11d Abs. 1 wird in der lit.d nach dem Zitat …" behind the closing
 * quote of the first (Wien's Pflanzenschutzmittelgesetz, 2026003;
 * 30.12.2026). It read as the last words of the first, so the check of the
 * Textgegenüberstellung held § 5 against the text of § 11d and found
 * nothing for § 11d.
 */
const OPENS_UNNUMBERED_RE = /^(?:In|Im|Dem|Den|Der|Die|Das|Nach|Vor)\s+§\s*\d/
/** Over as many lines an instruction's first sentence says what it does. */
const INSTRUCTION_LINES = 3

/** The first Absatz of a §, on its line. */
const FIRST_ABSATZ_RE = /^\(1\)\s/

/**
 * Where a new law sets the titles of its §§: above „§ 2" (Salzburg,
 * Steiermark), below it, or nowhere.
 */
type TitlePlace = 'above' | 'below' | 'nowhere'

/** A line this long fills the measure: text that wraps, not a title set on its own line. */
const TEXT_MEASURE = 85
/** The same in a law none of whose §§ has a title („Die Gemeindegrenze zwischen der Stadtgemeinde …", Burgenland): the last word before the break can be long. */
const UNTITLED_MEASURE = 60

/** The titles stand above where at least this share of the §§ has a line there that can be one; in a law that sets them there, a § without is the exception. */
const TITLED_ABOVE_SHARE = 0.6

/** A row of a table of amounts, „> 220 m² 5.513 € 2.756 €": the end of the § above, not the title of the one below (Salzburg 35661, whose §§ have none). Two figures: a title can end in one, „… des Frauenanteiles von 40 %". */
const AMOUNTS_RE = /\d(?:\s?(?:m²|€|%|Euro))?\s+\d[\d.,]*(?:\s?(?:€|%|Euro)|,\d+)$/

/** Whether a line can be a §'s title by its looks alone. */
const looksLikeTitle = (line: string | undefined): line is string =>
  !!line && line.length <= 90 && !/[.;:,)]$/.test(line) && !AMOUNTS_RE.test(line) && !OPENS_RE.test(line) && !isDivision(line)

/**
 * A heading over the next §§ without a division's number, where every § has
 * its own title below: „Nachweise beim Verkehr mit Eiern von Federwild" over
 * „§ 4" / „Nachweis von Herkunft …" (Burgenland LGBl. Nr. 26/2017;
 * 27.12.2026). It stood as the last words of § 3. Behind a finished
 * sentence, in upper case: the last words of one are neither.
 */
const isGroupHeading = (before: string | null, line: string | null): boolean =>
  before !== null && line !== null && /\.$/.test(before) && /^\p{Lu}/u.test(line) && looksLikeTitle(line)

/** A line of a paragraph, and the paragraph as it stood before it: null for its first. */
interface JoinedLine {
  before: string | null
  line: string
}

/** A title set above its § can fill the width of the page: Salzburg's pass 90 characters. */
const TITLE_MEASURE = 110
/** Not a division told by a letter („C. Gemeinschafts- und Funktionsflächen …"), and not a page's foot („J-EuropaschutzgebietsVO … \\ Verordnungen"). */
const NO_TITLE_RE = /^\p{Lu}\.\s|\s[/\\]\s/u
const canBeTitleLine = (line: string): boolean =>
  line.length <= TITLE_MEASURE && !/[.;:]$/.test(line) && !AMOUNTS_RE.test(line) && !OPENS_RE.test(line) && !isDivision(line) && !NO_TITLE_RE.test(line)
/** The end of a sentence, or of a table of amounts, whose last cell can be a dash: „12 3935,1 - 5769,9 8329,2 -". */
const TEXT_END_RE = /(?:[.;:€%]|\d,\d+|[\d-]\s-)$/

/** Whether a line of a title reads as wrapped onto the next: broken at a hyphen, a comma or a word in lower case, filling the measure, or the next going on in lower case or with a bracket. */
const readsOn = (line: string, next: string): boolean =>
  /[-,]$|(?:^|\s)\p{Ll}+$/u.test(line) || line.length >= UNTITLED_MEASURE || /^[\p{Ll}(]/u.test(next)

/**
 * The lines of a title above its „§ N" in a law that sets them there, told
 * by the text above, which ends (a sentence, a row of a table), and by each
 * line reading on to the next (`readsOn`). None where they do not say so.
 *
 * „Verarbeitung personenbezogener Daten durch den Konzessionsinhaber,
 * Beschränkung des Zu-" / „gangs zu personenbezogenen Daten" / „§ 38"
 * (sbg-31605, 19.11.2026): taken back by its last line alone, the § before
 * ended in „… Beschränkung des Zu". Until 30.12.2026 two lines at most, none
 * before an upper-case word and no line that ends in a bracket or passes 90
 * characters: „Pflichten der institutionellen Einrichtungen (Aufsichts-,
 * Melde- und Verschwiegenheitspflichten)" stood as the last words of the §
 * before it, struck on the page against the Landesgesetzblatt.
 */
function titleLinesAbove(lines: readonly JoinedLine[]): readonly JoinedLine[] {
  for (let n = 1; n <= TITLE_LINES + 1; n++) {
    const first = lines.at(-n)
    if (!first || first.before === null || !canBeTitleLine(first.line)) return []
    const { line, before } = first
    if (n > 1 && !readsOn(line, lines.at(1 - n)!.line)) return []
    if (TEXT_END_RE.test(before)) return /^[\p{Lu}(]/u.test(line) ? lines.slice(-n) : []
  }
  return []
}

/** A division's heading that holds nothing but its number: „4. Abschnitt". */
const UNTITLED_DIVISION_RE = /(?:Abschnitt|Unterabschnitt|Hauptstück|Teil):?$|^\p{L}+ (?:\d+|[IVXL]+)$/iu

/**
 * The title of the § that opens a division, among the lines under the
 * division's number: „4. Abschnitt" / „Begleitregelung zur
 * EU-Urkunden-Verordnung" / „Zentralbehörde" / „§ 13" (Salzburg LGBl.
 * Nr. 76/2019, Z 4). Dropped with the division's own title until 30.12.2026,
 * an amended law's stood on the page as added by the Landtag (47 instructions in 38 of
 * Salzburg's comparisons) and a new law's not at all. Null where the lines may be one title.
 */
function titleUnderDivision(lines: readonly string[]): string | null {
  const from = lines.findLastIndex((line, k) => k < lines.length - 1 && !readsOn(line, lines[k + 1]!)) + 1
  const own = lines.slice(from)
  return from > 0 && own.every(canBeTitleLine) ? own.reduce(joinTwoLines) : null
}

/**
 * Where the titles of one law stand, told by all its §§ together
 * (26.12.2026). By itself a line does not say whether it is the title of the
 * § below it or the last of the § above: the table row over the next number
 * („b) einen Monat 46,90 Euro" / „§ 2" / „Geltungsbereich") and the last
 * words of a list of Gemeinden were taken from their § and printed as the
 * next one's title, in 17 of Burgenland's drafts and 14 of other Länder.
 * Asked per Artikel, because the laws of a package differ.
 */
function titlePlace(law: readonly string[]): TitlePlace {
  const numbers = law.flatMap((line, i) => (BARE_PARAGRAPH_RE.test(line) ? [i] : []))
  const above = numbers.filter((i) => looksLikeTitle(law[i - 1])).length
  const below = numbers.filter((i) => looksLikeTitle(law[i + 1]) && law[i + 1]!.length < UNTITLED_MEASURE).length
  if (above > below && above >= TITLED_ABOVE_SHARE * numbers.length) return 'above'
  return below ? 'below' : 'nowhere'
}

/**
 * The line under a new law's „§ N" that is the first line of its text, not
 * its title (20.11.2026): a line closed by a full stop or a colon
 * („Diese Verordnung tritt mit 1. Jänner 2027 in Kraft.", „Im Sinn dieser
 * Verordnung bedeuten die Begriffe:"), or one that fills the measure („Für
 * die Ausübung der sicherheitsrelevanten Tätigkeiten des
 * Rauchfangkehrergewerbes im Sinn des" / „§ 120 Abs 1 …", Salzburg 31933).
 * Taken for the title, it stood on the page as a heading the
 * Landesgesetzblatt inserted, and the text lost its first line. What stands
 * above a „(1)" never comes here (`titleLinesToAbsatz`).
 *
 * Measured over the 849 cached Land PDFs: the title rule kept 1,433 lines
 * as titles, 45 of them first lines of text read by hand; this check takes
 * 36 of them back and no real title. No real title ends in one of these
 * marks; real titles run to 90 characters with „(1)" under them, to 83
 * without. Between 60 and 85 a line does not tell its kind by itself, and
 * the law tells it: where no § has a title, it is text (26.12.2026: ten
 * drafts, most of them Burgenland's on the borders of a Gemeinde).
 */
const isFirstTextLine = (line: string, place: TitlePlace): boolean =>
  /[.:]$/.test(line) || line.length >= (place === 'nowhere' ? UNTITLED_MEASURE : TEXT_MEASURE)

/**
 * The words over a list, in a law that sets its titles above „§ N":
 * „Bediensteten, die sich" / „1. um das Amt der Bundespräsidentin …" (sbg-34234,
 * § 65), „Die Berufsschule hat die Aufgabe," / „a) …" (Salzburg LGBl.
 * Nr. 53/2018, § 19). The § itself has its title among the lines of the
 * division above it, and these words, taken for a title, stood as added by
 * the Landtag (30.12.2026). A law with its titles below keeps them:
 * „Begriffsbestimmungen" / „1. …".
 */
const LIST_ITEM_RE = /^(?:\d+[a-z]?\.|[a-z]\)|[●•–-])\s/
const isOverList = (next: string | undefined, place: TitlePlace): boolean => place === 'above' && LIST_ITEM_RE.test(next ?? '')

/** As many lines as a title takes at most. */
const TITLE_LINES = 3
/** The words over a list of definitions, with no colon behind them: „Im Sinne dieser Verordnung bedeuten" / „(1) …" (Burgenland LGBl. Nr. 18/2017, § 2). */
const IN_THIS_LAW_RE = /^Im Sinne? dies(?:es|er)\s/

/**
 * How many lines from here to the „(1)" are the title: between a „§ N" and
 * its first Absatz nothing else stands (26.12.2026). Without the rule 22
 * drafts read a title as text: one whose first line fills the measure or
 * ends in a semicolon („Öffentliche Versteigerung von
 * Genossenschaftsjagdgebieten;"), or the second and third line of one. 0
 * where a line ends a sentence: that is text.
 */
function titleLinesToAbsatz(law: readonly string[], from: number): number {
  const count = law.slice(from, from + TITLE_LINES + 1).findIndex((line) => FIRST_ABSATZ_RE.test(line))
  if (count < 0) return 0
  const isText = (line: string) => /[.:]$/.test(line) || OPENS_RE.test(line) || IN_THIS_LAW_RE.test(line)
  return law.slice(from, from + count).some(isText) ? 0 : count
}

/**
 * A new law's § title that goes on over its next line, whose first word is
 * a noun (21.11.2026): the title breaks off mid-phrase — „Beiträge … von mit
 * inländischen Pensionsleistungen (Ruhe- und" / „Versorgungsbezüge)
 * vergleichbaren ausländischen Renten", „Beziehungen … und zu den" /
 * „Sozialversicherungsträgern" — and the § opens below it („(1)"); or the
 * „title" is the note „(Verfassungsbestimmung)", which the Landesgesetzblatt
 * sets before the title in one heading, „(Verfassungsbestimmung)
 * Inkrafttreten". Read as text until then, the second line stood in the
 * §'s first Absatz against the Landesgesetzblatt (Oberösterreich's KFG,
 * 16087, §§ 24, 43 and 72 of its null comparison). Or it breaks off at a
 * comma, which ends no title: „… Vordrucke für Jagdkarten," / „Jagdgastkarten
 * und Jagderlaubnisscheine" (Burgenland LGBl. Nr. 34/2017, § 2; 27.12.2026).
 *
 * Where the § has no Absatz, its text opens with a capital under a line that
 * ends the phrase short of the measure (31.12.2026): „… abzuhaltende
 * Sitzungen von" / „Kollegialorganen" / „Wären Sitzungen …"
 * (Oberösterreich LGBl. Nr. 110/2020, § 1).
 */
function titleRunsOn(title: string, line: string, next: string | undefined): boolean {
  if (OPENS_RE.test(line) || BARE_PARAGRAPH_RE.test(line) || /[.;:,]$/.test(line) || line.length > 90) return false
  if (/^\(Verfassungsbestimmung\)$/.test(title)) return true
  if (title.endsWith(',')) return true
  if (!RUNS_ON_RE.test(title) && !/\([^)]*$/.test(title)) return false
  return OPENS_RE.test(next ?? '') || (line.length < UNTITLED_MEASURE && !RUNS_ON_RE.test(line) && /^\p{Lu}/u.test(next ?? ''))
}

/**
 * The bare heading „Anlagen" over a law's annexes, where the line above ends
 * a sentence (21.11.2026): in Oberösterreich's 16110 it stands between the
 * Oö. EEffG's last § and Artikel II, and the reader took it for the last
 * words of § 19, which the Landesgesetzblatt does not print there. Not a
 * title's last line, „… bestehende bauliche" / „Anlagen".
 */
const ANNEXES_HEADING_RE = /^Anlagen$/

/**
 * „Anlage 1" and „Anlage 2" under the last §, with nothing under them: the
 * Land files the Anlagen themselves apart (Burgenland LGBl. Nr. 26/2017,
 * § 12; 27.12.2026). Read as the last words of the §, they stood as gone
 * against the Landesgesetzblatt. Only where the law ends with such lines: an
 * Anlage with a text keeps both.
 */
const BARE_ANNEX_RE = /^An(?:lage|hang)(?:\s+(?:\d+[a-z]?|[IVX]+|[A-Z]))?$/
const endsInBareAnnexes = (body: readonly string[], from: number): boolean => {
  const end = body.findIndex((line, i) => i >= from && (AFTER_LAW_RE.test(line) || ARTICLE_LINE_RE.test(line)))
  return body.slice(from, end < 0 ? undefined : end).every((line) => BARE_ANNEX_RE.test(line))
}

/**
 * The heading of the first Anlage behind the law: „Anlage 1", „Anhang", with
 * its title on the line or the § it belongs to, under the end of a sentence.
 * Its blocks stay the last §'s text, as the Landesgesetzblatt's are where it
 * prints its Anlagen; the heading's class says where they begin
 * (`annexesApart.ts`). Not an Anlage that an instruction above sets („Die
 * Anlage lautet:"), not one that law follows, and no sentence about one:
 * „Anlage 1 Z 3 tritt mit 1. Jänner 2022 in Kraft."
 */
const ANNEX_HEADING_RE = /^(?:(?:Anlage|ANLAGE|Anhang|ANHANG|Beilage|BEILAGE)(?:\s+(?:\d[\d./]*[a-z]?|[IVX]+|[A-Z]))?(?:\s*[(:–-].*|\s+zu\s.*|\s+\p{Lu}.*)?|Anlagen(?:\s*:.{0,40}|\s+[\d ,./undbis–-]+)?)$/u
const ABOUT_ANNEX_RE = /\.$|^\S+\s+\S+\s+(?:Z|Ziffer|Abs\.|Absatz|Abschnitt|Teil|Punkt|lit\.)\s*[\dA-Z]/
const opensAnnexes = (body: readonly string[], at: number): boolean =>
  ANNEX_HEADING_RE.test(body[at]!) && !ABOUT_ANNEX_RE.test(body[at]!) && /[.;“”"]$/.test(body[at - 1] ?? '') &&
  !lawGoesOn(linesBehind(body, at)) && !linesBehind(body, at).some((line) => ARTICLE_LINE_RE.test(line))

/**
 * Where a document that has neither title nor enacting clause begins with
 * the law itself, or -1 (29.12.2026), as the „Gesetzestext" of Steiermark's
 * Regierungsvorlagen did till 2010 and that of its Beschlüsse till 2012 at
 * least, whose title stands in the register alone. Three openings:
 * - the clause: „Das Steiermärkische Rettungsdienstgesetz, LGBl.
 *   Nr. 20/1990, zuletzt in der Fassung LGBl. Nr. 96/2005, wird wie folgt
 *   geändert:";
 * - a package's „Artikel 1" with its title and clause, first or under the
 *   package's contents;
 * - the contents of a new law, whose „§ 1" stands on a line of its own
 *   further down (EZ 1290/4 of 2012).
 * No further in, where Erläuterungen quote a clause.
 */
const OPENS_WITH_LAW_RE = /^(?:Das|Die|Der) (?:[^.„]|\b(?:Abs|Z)\.)*? (?:LGBl|StGBl|BGBl)\.? /u
const amendsAt = (lines: readonly string[], at: number): boolean => {
  const opening = lines.slice(at, at + 5)
  const end = opening.findIndex((_, k) => AMENDING_RE.test(opening.slice(0, k + 1).join(' ')))
  return end >= 0 && OPENS_WITH_LAW_RE.test(opening.slice(0, end + 1).join(' '))
}
function headlessStart(lines: readonly string[]): number {
  if (amendsAt(lines, 0)) return 0
  const contents = /^„?Inhaltsverzeichnis$/.test(lines[0] ?? '')
  const first = contents ? lines.findIndex((l) => ARTICLE_LINE_RE.test(l)) : ARTICLE_LINE_RE.test(lines[0] ?? '') ? 0 : -1
  // „Artikel 1", its title over one to three lines, the clause.
  if (first >= 0) return [1, 2, 3, 4].some((k) => amendsAt(lines, first + k)) ? first : -1
  return contents && lines.includes('§ 1') ? 0 : -1
}

/**
 * The legal text of a draft PDF as blocks, or null where no enacting clause
 * marks it — then the PDF is not a draft law this reader can take apart.
 */
export function lawBlocksFromPdfPages(pages: readonly string[]): TextBlock[] | null {
  const paged = pages.map((page, n) => pageLines(n === 0 ? withoutLandtagStamp(page) : page))
  const lines = restoreLostSigns(paged.flatMap((page, n) => (n === 0 ? page : withoutRepeatedHead(page, paged[n - 1]!))))
  // Where a draft leaves out the enacting clause (Salzburg's S.WFG 2025),
  // its title „Gesetz vom …… über/, mit dem …" marks the start instead.
  const clause = enactingLineOf(lines)
  const titled = clause >= 0 ? clause : lines.findIndex((l) => /^(?:Landes)?(?:[Gg]esetz|Verordnung)\s+vom\b/.test(l))
  // The title of a package's first law stands under its „Artikel 1", which is the law's (Steiermark, EZ 3780/1 of 2010; 29.12.2026).
  const start = titled < 0 ? headlessStart(lines) : clause < 0 && ARTICLE_LINE_RE.test(lines[titled - 1] ?? '') ? titled - 1 : titled
  if (start < 0) return null

  const blocks: TextBlock[] = []
  /* A law without Artikel is named by its title above the enacting clause
     („Landesgesetz über die Regelung der Krankenfürsorge …"): the name the
     Landesgesetzblatt gives its Artikel when it bundles the law with
     another (16087), so the two pair by title. */
  const titleStart = lines.slice(0, start).findLastIndex((l) => /^(?:Landes)?[Gg]esetz\b|^Verordnung\b/.test(l))
  if (titleStart >= 0 && start - titleStart <= 6) {
    blocks.push({ kind: 'title', cls: 'pdf', text: lines.slice(titleStart, start).reduce((a, l) => joinTwoLines(a, l)), gld: null })
  }
  let para: string | null = null
  /* The last line added to the paragraph — Salzburg sets a § title ABOVE
     its „§ 1" („Begriffsbestimmungen" / „§ 1"), so the line before a bare §
     can be its title rather than the end of the § before. */
  let lastLine: string | null = null
  let lastLineAt = -1
  /* The paragraph's last lines, each with the paragraph as it stood before
     the line was joined on — a title can run over several lines (below).
     No more than a title can take: each holds the whole paragraph again. */
  let joined: JoinedLine[] = []
  const joinLine = (line: string, before: string) => { joined = [...joined, { before, line }].slice(-(TITLE_LINES + 1)) }
  /* A NEW law (no amending clause): „§ 2" opens a §, the line after it is
     its title, the paragraph after that carries the symbol — the shape the
     Landesgesetzblatt's XML has once its heading is taken apart
     (`lgblUnits`). Measured on the seven new laws of the oracle. */
  let paraGld: string | null = null
  let pendingGld: string | null = null
  let title: string | null = null
  let titledAbove = false
  /* How many of the next lines are the title as well (`titleLinesToAbsatz`). */
  let titleLines = 0
  /* Quote depth before the paragraph being built, and whether this Artikel
     has said that it amends. */
  let depth = 0
  let amending = false
  let lastNumber = 0
  /* Whether the last instruction carries no number: the next may carry none either (`OPENS_UNNUMBERED_RE`). */
  let isUnnumbered = false
  /* Outside a quote the number must go on from the last one — the next, one
     skipped, or the same with a letter („2a.") — or a numbered row of a table
     in the payload, unquoted in the PDF, opens instruction 46 after 7
     (Salzburg Zulagenverordnung 2024). The number alone does not make one
     (27.12.2026): under „24. Anhang 2 lautet:" row „25. Phosphin" goes on as
     well, and 18 substances stood as instructions, „entfallen" against the
     Landesgesetzblatt (Burgenland LGBl. Nr. 25/2016). Over the 2,136 cached
     Land PDFs, 10 change by it, half of them Kärnten's with a list of EU acts
     under „§ 38 lautet:"; no instruction is lost. */
  const goesOn = (text: string, n: number) =>
    ((n === lastNumber + 1 || n === lastNumber + 2) && mayInstruct(text)) || (n === lastNumber && /^\d+[a-z]\./.test(text)) ||
    // More than one skipped, „72. § 48 lautet:" behind „69." (Burgenland LGBl. Nr. 73/2021; 27.12.2026): 23 instructions stood in the 69th.
    (n > lastNumber && n <= lastNumber + MOST_SKIPPED && instructs(text) && OPENS_WITH_PLACE_RE.test(text))
  /* Inside one it must also open as an instruction and say what it does: the
     quoted text can hold a list. A draft is a draft, and forgets to close
     a quote: 16120 opens „§ 4 „Auswahlverfahren" with one too many, and by
     quotes alone its instruction 13 swallowed the 19 after it. The next
     number or one skipped (26.12.2026: three drafts that skip one there lost
     every instruction behind it, one of Kärnten's 42 of 83). */
  const saysNext = (text: string, n: number) =>
    saysInstruction(text) && opensInstruction(text) &&
    (n === lastNumber + 1 || n === lastNumber + 2 || (n === lastNumber && /^\d+[a-z]\./.test(text)))
  /* A Novelle that leaves out its clause: „1. § 3 entfällt." right under
     „… wird verordnet:", the Artikel, or a clause in other words („… wird
     geändert wir folgt:"; 26.12.2026: seven drafts of three Länder, all of
     which read as empty). Not under a list's own introduction: „… treten
     außer Kraft:" / „1. § 5 des X-Gesetzes, der … geändert wurde". */
  const opensWithoutClause = (text: string) => {
    const above = blocks.at(-1)
    return instructs(text) && OPENS_WITH_PLACE_RE.test(text) &&
      (above?.kind === 'article' || /\b(?:beschlossen|verordnet|geändert)\b[^.:]*[.:]?$/.test(above?.text ?? ''))
  }
  /* What a number met again means (26.12.2026). A draft counts one twice now
     and then, and the second is an instruction as well (19 drafts, most of
     them Salzburg's): nothing to take back. Or what was taken for the
     instructions since are the items of a list that the draft quotes without
     marks, as Kärnten's do: „2. durch Verzicht." under instruction 1, and
     then „2. § 4 entfällt.": those items, to be text again. Null where it
     opens no instruction: a lower number below real ones is an item too,
     „1. eine der Voraussetzungen nach Abs. 1 entfällt," (18 drafts). */
  const itemsBeforeRepeat = (text: string, n: number): TextBlock[] | null => {
    if (n > lastNumber || !instructs(text)) return null
    const open = blocks.slice(blocks.findLastIndex((b) => b.kind === 'article') + 1).filter((b) => b.kind === 'novao')
    const since = open.slice(open.findLastIndex((b) => Number.parseInt(b.text, 10) < n) + 1)
    if (!since.some((b) => opensInstruction(b.text))) return since
    return n === lastNumber ? [] : null
  }
  const flush = () => {
    if (para) {
      const undotted = Number(UNDOTTED_RE.exec(para)?.[1] ?? 0)
      const n = SUB_NUMBERED_RE.test(para)
        ? 0
        : Number(NUMBERED_RE.exec(para)?.[1] ?? (undotted === lastNumber + 1 && saysInstruction(para) ? undotted : 0))
      // A law amended in one respect: its instruction carries no number and
      // stands directly under the clause (16039, 16017).
      const single = amending && n === 0 && depth === 0 && saysInstruction(para) &&
        (lastNumber === 0 ? blocks.at(-1)?.kind === 'ziff' && AMENDING_RE.test(blocks.at(-1)!.text) : isUnnumbered && OPENS_UNNUMBERED_RE.test(para))
      if (n === 1 && depth === 0 && opensWithoutClause(para)) amending = true
      const next = amending && n > 0 && (depth === 0 ? goesOn(para, n) : saysNext(para, n))
      const items = amending && n > 0 && depth === 0 && !next ? itemsBeforeRepeat(para, n) : null
      for (const item of items ?? []) item.kind = 'ziff'
      const instruction = single || next || items !== null
      if (instruction) {
        depth = 0
        isUnnumbered = single
        // A draft that counts its instructions from „0." (Salzburg 35591): its „1." is the next.
        lastNumber = /^0\.\s/.test(para) ? 0 : Math.max(n, 1)
      }
      // Plain paragraphs as `ziff`: appended to the open unit, and never
      // promoted to an instruction by `segmentUnits` behind this reader's back.
      // The first paragraph of a new law's § carries its symbol, as `abs`.
      blocks.push({ kind: instruction ? 'novao' : paraGld ? 'abs' : 'ziff', cls: 'pdf', text: para, gld: paraGld })
      paraGld = null
      depth = Math.max(0, depth + quoteDepth(para))
      if (depth === 0 && AMENDING_RE.test(para)) amending = true
    }
    para = null
  }
  /* The Artikel's own title („Änderung des Oö. …") is part of its heading,
     as the Landesgesetzblatt sets it: one heading, two lines. */
  let titleOf: TextBlock | null = null
  /* Dropping a division heading's title lines, up to the next opener. */
  let inDivisionTitle = false
  let divisionLines: string[] = []
  let inTocEntry = false
  let inContents = false
  let firstInContents: string | null = null
  /* A dropped line is payload all the same: its quotes still count, or a
     closing quote dropped with a table of contents leaves every instruction
     after it „inside" (16018). */
  const drop = (line: string) => {
    depth = Math.max(0, depth + quoteDepth(line))
  }
  const body = lawUnsigned(lines.slice(start))
  const lawAt = (from: number) => {
    const next = body.findIndex((line, i) => i >= from && ARTICLE_LINE_RE.test(line))
    return body.slice(from, next < 0 ? undefined : next)
  }
  let placeOfTitles = titlePlace(lawAt(0))
  let annexes = false
  for (const [i, line] of body.entries()) {
    // The law ends at its Erläuterungen — also a law of two §§, whose blocks
    // are still few when they begin (Salzburg 33878, 23.10.2026).
    if ((blocks.length > 2 || pendingGld !== null || paraGld !== null) && AFTER_LAW_RE.test(line)) break
    // A paragraph that ends in a colon is complete: settle it before the
    // payload under it is weighed.
    if (para !== null && /:$/.test(para) && !ARTICLE_LINE_RE.test(line)) flush()
    if (ANNEXES_HEADING_RE.test(line) && /[.;:]$/.test(body[i - 1] ?? '')) {
      drop(line)
      continue
    }
    if (BARE_ANNEX_RE.test(line) && endsInBareAnnexes(body, i)) {
      drop(line)
      continue
    }
    if (!annexes && opensAnnexes(body, i)) {
      annexes = true
      flush()
      blocks.push({ kind: 'ziff', cls: ANNEX_CLS, text: line, gld: null })
      continue
    }
    // Not where the line above runs on into it: „… sowie der 2. bis" / „8. Abschnitt (§§ 5 bis 40)." cites it (Burgenland LGBl. Nr. 40/2018; 27.12.2026). A list's comma is no such line.
    const cited = para !== null && lastLineAt === i - 1 && lastLine !== null && !lastLine.endsWith(',') && RUNS_ON_RE.test(lastLine)
    if (isDivision(line) && !INSTRUCTION_VERB_RE.test(line) && !cited) {
      inDivisionTitle = true
      divisionLines = UNTITLED_DIVISION_RE.test(line) ? [] : [line]
      drop(line)
      continue
    }
    /* The title of the § this line opens, from the lines under a division's heading. */
    let underDivision: string | null = null
    if (inDivisionTitle) {
      if (!OPENS_RE.test(line) || DATE_LINE_RE.test(line)) {
        divisionLines.push(line)
        drop(line)
        continue
      }
      inDivisionTitle = false
      const own = placeOfTitles === 'above' && BARE_PARAGRAPH_RE.test(line) && !titleLinesToAbsatz(body, i + 1) ? titleUnderDivision(divisionLines) : null
      if (own !== null && amending) {
        flush()
        para = own
      } else underDivision = own
    }
    // Within an instruction on the table of contents, its § entries.
    const instruction = [...blocks].reverse().find((b) => b.kind === 'novao' || b.kind === 'article')
    const inToc = (para !== null && NUMBERED_RE.test(para) && amendsContents(para)) || (instruction?.kind === 'novao' && amendsContents(instruction.text))
    if (inToc && TOC_ENTRY_RE.test(line) && !INSTRUCTION_VERB_RE.test(line)) {
      inTocEntry = true
      drop(line)
      continue
    }
    // An entry's title wrapped onto the next line goes with it (16113).
    if (inTocEntry && inToc && !OPENS_RE.test(line) && !INSTRUCTION_VERB_RE.test(line)) {
      drop(line)
      continue
    }
    inTocEntry = false
    if (ARTICLE_LINE_RE.test(line) && !(amending && isQuotedArticle(line, blocks.filter((b) => b.kind === 'article').length))) {
      flush()
      depth = 0
      amending = false
      // A package's list of its Artikel has no § to wait for: it ends at the first Artikel (26.12.2026).
      inContents = false
      lastNumber = 0
      isUnnumbered = false
      placeOfTitles = titlePlace(lawAt(i + 1))
      titleOf = { kind: 'article', cls: 'pdf', text: line.replace(/\.$/, ''), gld: null }
      blocks.push(titleOf)
      continue
    }
    if (titleOf) {
      const article = titleOf
      // The title's first line names what it is; a law's title runs on
      // („Landesgesetz über … / (Oö. Energieeffizienzgesetz - Oö. EEffG)")
      // up to its first §, division or clause.
      const titled = article.text !== article.text.replace(/^(Artikel\s+\S+).*$/, '$1')
      const continues = titled && !OPENS_RE.test(line) && !isDivision(line) && !BARE_PARAGRAPH_RE.test(line) &&
        !CONTENTS_RE.test(line) &&
        !/^(?:Das|Die|Der|Dieses|Diese)\s/.test(line) && !line.endsWith(':')
      // Or the bare name of the law its clause goes on to change: „Flurverfassungs-Landesgesetz" (Burgenland LGBl. Nr. 63/2018, Artikel II; 27.12.2026).
      const isName = /^(?:Das|Die|Der) /.test(body[i + 1] ?? '') && body[i + 1]!.slice(4).startsWith(`${line}, `)
      if ((!titled && (ARTICLE_TITLE_RE.test(line) || isName) && !line.endsWith(':')) || continues) {
        article.text = joinTwoLines(article.text, line)
        continue
      }
      titleOf = null
    }
    // A new law's table of contents can print its §§ as the law does
    // („§ 94" / „Übergangsbestimmungen", 16053): skipped until its first §
    // comes round again, as the law itself.
    // Only a contents list of §§ or divisions — a package's list of Artikel
    // is followed by no § to wait for, and skipping it swallowed whole
    // Novellen (16072, 16060, 2021-16023).
    if (!amending && CONTENTS_RE.test(line) && /^(?:§|\d+\.\s*(?:Abschnitt|Teil|Hauptstück))/i.test(body[i + 1] ?? '')) {
      flush()
      inContents = true
      firstInContents = null
      continue
    }
    if (inContents) {
      const n = /^§\s*(\d+[a-z]*)\b/.exec(line)?.[1] ?? null
      if (n && firstInContents === null) {
        firstInContents = n
        drop(line)
        continue
      }
      if (!(n && n === firstInContents && BARE_PARAGRAPH_RE.test(line))) {
        drop(line)
        continue
      }
      inContents = false
    }
    // Per Artikel: a package can enact a law in Artikel I and amend others
    // after it (16110: the Oö. Energieeffizienzgesetz beside two Novellen).
    if (!amending) {
      const bare = BARE_PARAGRAPH_RE.exec(line)
      /* A § the sentence above cites, wrapped onto a line of its own — „…
         entsprechen den Aufnahmevoraussetzungen gemäß" / „§ 8." (Salzburg
         34234, § 81 Abs. 2; 19.11.2026) — is the sentence's end, not a §:
         opened, it split § 81 into a § 81 „entfallen" and a „§ 8#dup"
         rewritten as § 81 on the page, though draft and Vorlage print the
         same § 81. Only where the line directly above runs on (`RUNS_ON_RE`,
         the Textgegenüberstellung's test): a § title above its „§ 1" ends in
         a noun. No test of the number's order — a table of contents echoed
         before the law numbers below the § before it too, and refused it
         swallowed the law's real §§ (two Salzburg Grundverkehrsgesetz
         drafts). Measured over 922 cached law PDFs: 34234 alone changes.
         Nor where a title and „(1)" follow it (27.12.2026): the last item of
         Burgenland's § 4 before it ends in a comma (LGBl. Nr. 50/2021). */
      if (bare && para !== null && lastLineAt === i - 1 && lastLine !== null && RUNS_ON_RE.test(lastLine) && !titleLinesToAbsatz(body, i + 1)) {
        joinLine(line, para)
        para = joinTwoLines(para, line)
        lastLine = line
        lastLineAt = i
        continue
      }
      if (bare) {
        // A § whose only line was taken for its title has none: that line
        // was its text — „§ 1 / Das … Gesetz … wird … aufgehoben." of a
        // repeal (33878), which vanished with the next „§ 2".
        if (pendingGld && title !== null && !titledAbove) {
          paraGld = pendingGld
          para = title
          pendingGld = null
        }
        // A short line without closing punctuation right before the §:
        // its title, taken back from the paragraph it was joined to.
        let titleAbove: string | null = null
        const titleLike = (l: string) => placeOfTitles === 'above' && looksLikeTitle(l)
        // Only the line DIRECTLY above: with dropped lines between (a
        // division and its title), the last contents entry is no title
        // („Anlage 4 Datenübermittlung" over § 1 of 16110).
        const adjacent = lastLineAt === i - 1
        const above = adjacent && placeOfTitles === 'above' ? titleLinesAbove(joined) : []
        const beforeLast = joined.at(-1)?.before ?? null
        if (underDivision !== null) {
          titleAbove = underDivision
        } else if (above.length) {
          titleAbove = above.map((l) => l.line).reduce(joinTwoLines)
          para = above[0]!.before
        } else if (adjacent && para !== null && lastLine && para !== lastLine && para.endsWith(lastLine) && titleLike(lastLine)) {
          titleAbove = lastLine
          para = para.slice(0, -lastLine.length).trimEnd()
        } else if (adjacent && para !== null && para === lastLine && titleLike(para) && pendingGld === null) {
          titleAbove = para
          para = null
        } else if (adjacent && placeOfTitles === 'below' && isGroupHeading(beforeLast, lastLine) && titleLinesToAbsatz(body, i + 1)) {
          // Over the § and its own title below: dropped as a division's heading is.
          para = beforeLast
        }
        flush()
        pendingGld = `§ ${bare[1]}.`
        title = titleAbove
        titledAbove = titleAbove !== null
        titleLines = titledAbove ? 0 : titleLinesToAbsatz(body, i + 1)
        continue
      }
      if (pendingGld && titleLines > 0) {
        title = title === null ? line : joinTwoLines(title, line)
        titleLines--
        continue
      }
      if (pendingGld && title === null && !titledAbove && !OPENS_RE.test(line) && !isFirstTextLine(line, placeOfTitles) && !isOverList(body[i + 1], placeOfTitles)) {
        title = line
        continue
      }
      // A title that breaks off mid-phrase goes on whatever the case of its
      // next line (`titleRunsOn`).
      if (pendingGld && title !== null && !titledAbove && titleRunsOn(title, line, body[i + 1])) {
        title = joinTwoLines(title, line)
        continue
      }
      // A title wrapped onto a second line goes on in lower case — unless
      // the two lines end a sentence: then they were the §'s text.
      if (pendingGld && title !== null && !titledAbove && /^\p{Ll}/u.test(line)) {
        const wholeTitle = joinTwoLines(title, line)
        if (/[.;:]$/.test(wholeTitle)) {
          flush()
          paraGld = pendingGld
          pendingGld = null
          title = null
          titledAbove = false
          para = wholeTitle
          joined = [{ before: null, line }]
          lastLine = line
          lastLineAt = i
          continue
        }
        title = wholeTitle
        continue
      }
      if (pendingGld) {
        if (title) blocks.push({ kind: 'para_head', cls: 'pdf', text: title, gld: null })
        flush()
        paraGld = pendingGld
        pendingGld = null
        title = null
        titledAbove = false
        para = line
        joined = [{ before: null, line }]
        lastLine = line
        lastLineAt = i
        continue
      }
    }
    const wrapped = para !== null && lastLineAt === i - 1 && lastLine !== null && RUNS_ON_RE.test(lastLine) && WRAPPED_OPENER_RE.test(line)
    const nextUnnumbered = amending && isUnnumbered && para !== null && /[“”"]$/.test(para) && depth + quoteDepth(para) === 0 &&
      OPENS_UNNUMBERED_RE.test(line) && saysInstruction(body.slice(i, i + INSTRUCTION_LINES).join(' '))
    if (para === null || (OPENS_RE.test(line) && !wrapped) || nextUnnumbered || /[:]$/.test(para)) {
      flush()
      para = line
      joined = [{ before: null, line }]
      lastLine = line
      lastLineAt = i
      continue
    }
    joinLine(line, para)
    para = joinTwoLines(para, line)
    lastLine = line
    lastLineAt = i
  }
  flush()
  return blocks
}
