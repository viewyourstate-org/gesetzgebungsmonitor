/** Parliament's three-column working annex of an Antrag, read as two columns (`parlDionAnnex.ts`). */
import { describe, expect, it } from 'vitest'
import { instructionDesignation, parlDionTwoColumns } from '../server/utils/annex/parlDionAnnex'

const td = (s: string) => `<td valign=top><p class=51Abs>${s}</p></td>`
const doc = (rows: string[]) => `<html><body><table class=MsoTableGrid><thead><tr>${td('Geltende Fassung lt. BKA/RIS<br> (Bundesrecht konsolidiert)')}${td('Änderungen laut Antrag vom 09.07.2025')}${td('Eingearbeiteter Antrag<br> (konsolidierte Fassung)')}</tr></thead>${rows.join('')}</table></body></html>`

describe('parlDionTwoColumns', () => {
  it('keeps the column in force and the proposed wording, without the instructions and the deletions', () => {
    const html = doc([
      `<tr>${td('&nbsp;')}${td('Bundesgesetz, mit dem das Waffengesetz 1996 geändert wird')}${td('&nbsp;')}</tr>`,
      `<tr>${td('(2) … erst drei Werktage nach …')}${td('In § 33 Abs. 2 werden …')}${td('(2) … erst <span class=msoDel><del cite="x">drei Werktage</del></span><span class=msoIns><ins cite="x">nach Ablauf von vier Wochen</ins></span> nach …')}</tr>`,
    ])
    const out = parlDionTwoColumns(html)!
    expect(out).toContain('<td><p>Geltende Fassung</p></td><td><p>Vorgeschlagene Fassung</p></td>')
    expect(out).not.toContain('In § 33 Abs. 2 werden')
    expect(out).toContain('nach Ablauf von vier Wochen')
    expect(out).not.toContain('drei Werktage</del>')
    expect(out.match(/drei Werktage/g)).toHaveLength(1) // only the column in force
  })
  it('refuses another shape', () => {
    expect(parlDionTwoColumns('<table><tr><td>Geltende Fassung</td><td>Vorgeschlagene Fassung</td></tr></table>')).toBeNull()
    expect(parlDionTwoColumns(doc([`<tr>${td('a')}${td('b')}</tr>`]))).toBeNull()
  })
})

/** A cell in a class of the Word template, as the working copy sets every line. */
const cell = (cls: string, s: string) => `<td width="33%" valign=top><p class=${cls}>${s}</p></td>`
const EMPTY = cell('21NovAo1', '&nbsp;')
/** A line of the instructions column alone, as the template sets an instruction, an Artikel line or a title. */
const instruction = (s: string, left = EMPTY) => `<tr>${left}${cell('21NovAo1', s)}${EMPTY}</tr>`

// The working copies are Word's HTML: „§" is `&sect;`, an umlaut `&Auml;`, a
// quotation mark `&#8222;`. The first fixtures above spell them as letters,
// and the reader had learnt only that spelling (28.12.2026).
describe('parlDionTwoColumns — the document writes its characters as entities', () => {
  it('cuts an instruction at its quoted text, so a § cited inside the quotation is not one it is about', () => {
    const html = doc([
      instruction('15. In &sect;&nbsp;6 Abs.&nbsp;9 wird das Zitat &#8222;&sect;&nbsp;5 Abs&nbsp;1&#8220; durch das Zitat &#8222;&sect;&nbsp;5 Abs.&nbsp;1&#8220; ersetzt.'),
      `<tr>${cell('51Abs', '(9) Im Fall des &sect;&nbsp;5 Abs&nbsp;1 gilt …')}${EMPTY}${cell('51Abs', '(9) Im Fall des &sect;&nbsp;5 <span class=msoDel><del>Abs&nbsp;1</del></span><span class=msoIns><ins>Abs.&nbsp;1</ins></span> gilt …')}</tr>`,
    ])
    expect(instructionDesignation('15. In § 6 Abs. 9 wird das Zitat „§ 5 Abs 1“ durch das Zitat „§ 5 Abs. 1“ ersetzt.')).toBe('§ 6')
    const out = parlDionTwoColumns(html)
    expect(out).not.toBeNull()
    expect(out!.match(/<span class=991GldSymbol>§ 6\.<\/span>/g)).toHaveLength(2) // carried into both columns of the row under it
  })
  it('keeps „Änderung des …“ of a package as a heading across both columns', () => {
    const out = parlDionTwoColumns(doc([instruction('Artikel 2'), instruction('&Auml;nderung des Waffengesetzes 1996')]))!
    expect(out).toContain('<tr><td colspan=2><p>Artikel 2</p></td></tr>')
    // As the document writes it: the parser decodes, and nothing decoded goes back into markup.
    expect(out).toContain('<tr><td colspan=2><p>&Auml;nderung des Waffengesetzes 1996</p></td></tr>')
  })
})

// The Parlamentsdirektion comments on an Antrag in the column in force, in a
// cell of its own beside the line it comments on. A row was dropped whole
// for such a cell (until 28.12.2026): the instruction beside it went unread
// and the text under it stood under no § or under the § before it, and a new
// § beside a note was gone.
describe('parlDionTwoColumns — a note of the Parlamentsdirektion in the column in force', () => {
  const NOTE = cell('83ErlText', 'Hinweis der ParlDion: Richtig sollte die Novellierungsanordnung lauten: 2. Dem &sect;&nbsp;5 wird folgender Abs.&nbsp;3 angef&uuml;gt:')
  it('reads the instruction beside it', () => {
    const out = parlDionTwoColumns(doc([
      instruction('2. Am Ende von &sect;&nbsp;5 wird folgender Abs.&nbsp;3 angef&uuml;gt:', NOTE),
      `<tr>${EMPTY}${cell('51Abs', '&#8222;(3) Neuer Absatz.&#8220;')}${cell('51Abs', '<span class=msoIns><ins>(3) Neuer Absatz.</ins></span>')}</tr>`,
    ]))!
    expect(out).toContain('<span class=991GldSymbol>§ 5.</span> <span class=msoIns>(3) Neuer Absatz.')
    expect(out).not.toContain('Hinweis der ParlDion')
  })
  it('keeps the text beside it and empties only the note’s cell', () => {
    const out = parlDionTwoColumns(doc([
      instruction('1. In &sect;&nbsp;4 wird folgender Abs.&nbsp;2 angef&uuml;gt:'),
      `<tr>${NOTE}${cell('51Abs', '&#8222;(2) Neuer Absatz.&#8220;')}${cell('51Abs', '<span class=msoIns><ins>(2) Neuer Absatz.</ins></span>')}</tr>`,
    ]))!
    expect(out).toContain('(2) Neuer Absatz.')
    expect(out).not.toContain('Hinweis der ParlDion')
    // The cell keeps its place and its width, which the table reader reads the columns from.
    expect(out).toContain('<td width="33%" valign=top><p class=51Abs>&nbsp;</p></td>')
  })
  it('does not take the sentence that the document comes without a legal check for law text the Antrag removes', () => {
    const out = parlDionTwoColumns(doc([
      `<tr>${cell('83ErlText', 'Diese Textgegen&uuml;berstellung wird ohne juristische Kontrolle als Arbeitsdokument zur Verf&uuml;gung gestellt.')}${cell('11Titel', 'Bundesgesetz, mit dem das Waffengesetz 1996 ge&auml;ndert wird')}${EMPTY}</tr>`,
      instruction('1. In &sect;&nbsp;4 wird folgender Abs.&nbsp;2 angef&uuml;gt:'),
      `<tr>${EMPTY}${cell('51Abs', '&#8222;(2) Neuer Absatz.&#8220;')}${cell('51Abs', '<span class=msoIns><ins>(2) Neuer Absatz.</ins></span>')}</tr>`,
    ]))!
    expect(out).not.toContain('ohne juristische Kontrolle')
    expect(out.match(/<tr\b/g)).toHaveLength(2) // the header and the one row of law text
  })
})

describe('instructionDesignation — the insertion of a whole §', () => {
  it('is about the new §, not about the § it stands after', () => {
    expect(instructionDesignation('3. Nach § 67i wird folgender § 67j eingefügt:')).toBe('§ 67j')
    expect(instructionDesignation('2. Nach § 7 wird folgender § 7a samt Überschrift eingefügt:')).toBe('§ 7a')
    expect(instructionDesignation('1. Nach dem § 1 wird folgender § 1a eingefügt:')).toBe('§ 1a')
    expect(instructionDesignation('2. Nach § 63 wird folgender § 64 samt Abschnittsüberschrift angefügt:')).toBe('§ 64')
    expect(instructionDesignation('2. Nach § 23 wird ein neuer § 23a eingefügt:')).toBe('§ 23a')
    expect(instructionDesignation('1. Nach dem § 160 wird folgender neuer § 160a samt Überschrift eingefügt:')).toBe('§ 160a')
    expect(instructionDesignation('1. ( Grundsatzbestimmung ) Nach § 6 wird folgender § 6a eingefügt:')).toBe('§ 6a')
  })
  it('stays unplaced where the instruction is about more than one §', () => {
    expect(instructionDesignation('6. Nach § 3 werden folgende § 4 und § 5 samt Überschrift eingefügt:')).toBeNull()
    expect(instructionDesignation('1. In § 9 Abs. 3 und § 24 Abs. 1 Z 3 wird jeweils die Zahl „8 100“ durch die Zahl „8 600“ ersetzt.')).toBeNull()
    expect(instructionDesignation('5. Die bisherigen § 4 und § 5 erhalten die Paragraphenbezeichnungen „§ 6“ und „§ 7“.')).toBeNull()
    expect(instructionDesignation('3. In den §§ 11 Abs. 5 und 180 Abs. 5 wird die Wortfolge „Eine Vereinbarung“ durch die Wortfolge „Vereinbarungen“ ersetzt.')).toBeNull()
    expect(instructionDesignation('72. Die §§ 367 bis 369 lauten:')).toBeNull()
  })
  it('reads a document with one, the new § under its own number', () => {
    const out = parlDionTwoColumns(doc([
      instruction('1. In &sect;&nbsp;7 Abs.&nbsp;2 wird das Wort &#8222;drei&#8220; durch das Wort &#8222;vier&#8220; ersetzt.'),
      `<tr>${cell('51Abs', '(2) … drei …')}${EMPTY}${cell('51Abs', '(2) … vier …')}</tr>`,
      instruction('2. Nach &sect;&nbsp;7 wird folgender &sect;&nbsp;7a eingef&uuml;gt:'),
      `<tr>${EMPTY}${cell('51Abs', '&#8222;<span class=991GldSymbol>&sect;&nbsp;7a.</span> Neuer Text.&#8220;')}${cell('51Abs', '<span class=991GldSymbol><span class=msoIns><ins>&sect;&nbsp;7a.</ins></span></span><span class=msoIns><ins> Neuer Text.</ins></span>')}</tr>`,
    ]))
    expect(out).not.toBeNull()
    expect(out!).toContain('<p class=51Abs><span class=991GldSymbol>§ 7.</span> (2) … vier …</p>')
    // The § carried into the row is the new one, as the row itself prints it — never the § it stands after.
    expect(out!).toContain('<p class=51Abs><span class=991GldSymbol>§ 7a.</span> <span class=991GldSymbol><span class=msoIns>&sect;&nbsp;7a.</span></span>')
  })
})

// The B-VG and the Staatsgrundgesetz count in Artikeln. An instruction about
// one names no § at all, and the reader could not place it (28.12.2026).
describe('instructionDesignation — a law that counts in Artikeln', () => {
  it('is about the Artikel it names, spelt as the columns print it', () => {
    expect(instructionDesignation('1. Artikel 148g Abs. 2 lautet:')).toBe('Artikel 148g')
    expect(instructionDesignation('1. Der bisherige Text des Art. 2 erhält die Absatzbezeichnung (1) und folgender Abs. 2 wird angefügt:')).toBe('Artikel 2')
    expect(instructionDesignation('2. In Artikel 49b B‑VG wird nach Absatz 1 ein neuer Absatz 1a eingefügt:')).toBe('Artikel 49b')
    expect(instructionDesignation('1. Art. III samt Überschrift lautet:')).toBe('Artikel III')
    expect(instructionDesignation('1. Art 49b Abs. 1 Satz 1 B‑VG lautet wie folgt:')).toBe('Artikel 49b')
  })
  it('gives way to a §, and stays unplaced for two Artikel or none', () => {
    expect(instructionDesignation('3. In Art. II § 4 Abs. 1 wird das Wort „drei“ durch das Wort „vier“ ersetzt.')).toBe('§ 4')
    expect(instructionDesignation('4. In Art. 10 Abs. 1 Z 3 und Art. 11 Abs. 1 Z 7 entfällt jeweils das Wort „und“.')).toBeNull()
    expect(instructionDesignation('1. Im Titel entfällt das Wort „finanzielle“.')).toBeNull()
    expect(instructionDesignation('2. Die Überschrift des 6. Abschnitts lautet:')).toBeNull() // no „Art“ in „Abschnitts“, no number behind a word that only ends in it
  })
  it('carries the Artikel into an Absatz printed bare', () => {
    const out = parlDionTwoColumns(doc([
      instruction('1. Artikel 148g Abs.&nbsp;2 lautet:'),
      `<tr>${cell('51Abs', '(2) Alter Text.')}${cell('51Abs', '&#8222;(2) Neuer Text.&#8220;')}${cell('51Abs', '(2) <span class=msoIns><ins>Neuer</ins></span> Text.')}</tr>`,
    ]))!
    expect(out.match(/<span class=991GldSymbol>Artikel 148g\.<\/span>/g)).toHaveLength(2)
  })
})

// 408/A XXVIII: the instruction about § 180 is followed at once by one about
// another §, and the text of § 180 stands under both. Read by position, the
// rows of § 180 went to the second instruction's § (28.12.2026).
describe('parlDionTwoColumns — two instructions over the same text', () => {
  const text = `<tr>${EMPTY}${cell('51Abs', '&#8222;(4) Neuer Absatz.&#8220;')}${cell('51Abs', '<span class=msoIns><ins>(4) Neuer Absatz.</ins></span>')}</tr>`
  it('refuses the document where they are about different §§', () => {
    expect(parlDionTwoColumns(doc([instruction('2. In &sect;&nbsp;180 wird nach Abs.&nbsp;3 folgender Abs.&nbsp;4 eingef&uuml;gt:'), instruction('3. In &sect;&nbsp;11 Abs.&nbsp;5 entf&auml;llt das Wort &#8222;nicht&#8220;.'), text]))).toBeNull()
  })
  it('reads it where they are about the same §', () => {
    const out = parlDionTwoColumns(doc([instruction('2. In &sect;&nbsp;180 wird nach Abs.&nbsp;3 folgender Abs.&nbsp;4 eingef&uuml;gt:'), instruction('3. In &sect;&nbsp;180 Abs.&nbsp;5 entf&auml;llt das Wort &#8222;nicht&#8220;.'), text]))
    expect(out).toContain('<span class=991GldSymbol>§ 180.</span> <span class=msoIns>(4) Neuer Absatz.')
  })
})

// A package's Artikel line starts another law. An instruction that stands
// last in its Artikel without text under it („§ 12 entfällt" of a § the
// columns do not print) is over no row of the next law: held across the
// line, it refused the package for the next law's first instruction, or
// lent its § to that law's first row.
describe('parlDionTwoColumns — an instruction without text at the end of an Artikel', () => {
  const last = instruction('7. &sect;&nbsp;12 entf&auml;llt.')
  const row = `<tr>${cell('51Abs', '(1) Alter Absatz.')}${EMPTY}${cell('51Abs', '(1) <span class=msoIns><ins>Neuer</ins></span> Absatz.')}</tr>`
  it('reads the next law under its own instruction', () => {
    const out = parlDionTwoColumns(doc([last, instruction('Artikel 2'), instruction('1. &sect;&nbsp;3 Abs.&nbsp;1 lautet:'), row]))
    expect(out).not.toBeNull()
    expect(out!.match(/<span class=991GldSymbol>§ 3\.<\/span>/g)).toHaveLength(2)
    expect(out).not.toContain('§ 12.')
  })
  it('does not lend its § to a row of the next law', () => {
    const out = parlDionTwoColumns(doc([last, instruction('&Auml;nderung des Waffengesetzes 1996'), row]))
    expect(out).not.toBeNull()
    expect(out).not.toContain('991GldSymbol')
  })
})

// The Gewerbeordnung has § 365m1 beside § 365m. Read with a pattern of the
// reader's own, „§ 365m1" was § 365m, and its rows stood under the other §
// (3/A XXVIII, 28.12.2026).
describe('instructionDesignation — the number of a § whole', () => {
  it('keeps the digits a law sets behind the letter', () => {
    expect(instructionDesignation('2. § 365m1 Abs. 5 Z 1 und 2 lautet:')).toBe('§ 365m1')
    expect(instructionDesignation('3. Nach § 365m wird folgender § 365m1 eingefügt:')).toBe('§ 365m1')
    expect(instructionDesignation('4. In § 365m Abs. 1 und § 365m1 Abs. 2 entfällt jeweils das Wort „nicht“.')).toBeNull()
  })
  it('does not take a word glued to the number for a part of it', () => {
    expect(instructionDesignation('5. In § 42wird nach Abs. 1 folgender Abs. 1a eingefügt:')).toBe('§ 42')
  })
})

// A package opens with a table of contents of its own: „Artikel 1 Änderung
// des Apothekengesetzes", „Artikel 2 …". Taken for the headings they
// announce, its entries stood as the laws' boundaries at the top of the
// table, and every row went to the last law of the package (22/A XXVIII on
// main; 3/A and 101/A once they were read, 28.12.2026).
describe('parlDionTwoColumns — the table of contents of a package', () => {
  const line = (cls: string, s: string) => `<tr>${EMPTY}${cell(cls, s)}${EMPTY}</tr>`
  it('is no heading: the Artikel lines of the body are', () => {
    const out = parlDionTwoColumns(doc([
      line('30InhaltUeberschrift', 'Inhaltsverzeichnis'),
      line('32InhaltEintragEinzug', 'Artikel 1 &Auml;nderung des Apothekengesetzes'),
      line('32InhaltEintragEinzug', 'Artikel 2 &Auml;nderung des Gesundheitstelematikgesetzes 2012'),
      line('41UeberschrG1', 'Artikel 1'),
      line('43UeberschrG2', '&Auml;nderung des Apothekengesetzes'),
      instruction('1. Dem &sect;&nbsp;68a wird folgender Abs.&nbsp;24 angef&uuml;gt:'),
      `<tr>${EMPTY}${cell('51Abs', '&#8222;(24) Neuer Absatz.&#8220;')}${cell('51Abs', '<span class=msoIns><ins>(24) Neuer Absatz.</ins></span>')}</tr>`,
      line('41UeberschrG1', 'Artikel 2'),
      line('43UeberschrG2', '&Auml;nderung des Gesundheitstelematikgesetzes 2012'),
    ]))!
    expect(out.match(/<td colspan=2>/g)).toHaveLength(4)
    expect(out).not.toContain('Artikel 1 &Auml;nderung')
    expect(out).not.toContain('Inhaltsverzeichnis')
    expect(out.indexOf('<td colspan=2><p>Artikel 1</p>')).toBeLessThan(out.indexOf('§ 68a.'))
    expect(out.indexOf('§ 68a.')).toBeLessThan(out.indexOf('<td colspan=2><p>Artikel 2</p>'))
  })
  it('stays law text where the Antrag changes a law’s own table of contents', () => {
    const out = parlDionTwoColumns(doc([
      instruction('1. Im Inhaltsverzeichnis wird nach dem Eintrag zu &sect;&nbsp;36 folgender Eintrag eingef&uuml;gt:'),
      `<tr>${EMPTY}${cell('32InhaltEintragEinzug', '&#8222;&sect;&nbsp;36a. Stellung von Antr&auml;gen&#8220;')}${cell('32InhaltEintragEinzug', '<span class=msoIns><ins>&sect;&nbsp;36a. Stellung von Antr&auml;gen</ins></span>')}</tr>`,
    ]))!
    expect(out).toContain('Stellung von Antr&auml;gen')
  })
})
