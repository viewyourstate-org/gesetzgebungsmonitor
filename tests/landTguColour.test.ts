import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { colourTguDated, colourTguLines, colourTguReading, documentForm, formMarker, lawNamed } from '../server/utils/laender/landTguColour'
import type { ColourRun, ColourTguPage, Hue } from '../server/utils/laender/landTguColourPages'
import type { ColourLine, InkChar, InkLine } from '../server/utils/laender/landTguColourLines'
import { tguUnits, withDocumentMarks, withHeadings, type TguParagraph } from '../server/utils/laender/landTgu'
import { diffLawUnits } from '../server/utils/diff/lawDiff'

/*
 * Synthetic pages in the geometry of Vorarlberg's Kunsttext (03.12.2026):
 * portrait, 595 wide, the text from x 85, § headings centred (x 287), every
 * glyph 5 pt wide at a font size of 10. A piece carries a hue and a rule: a
 * rule 1.1 pt under its baseline underlines it, one 2.3 pt above strikes it.
 */
const LEFT = 85
const CENTRE = 287

interface Piece { s: string; hue?: Hue; rule?: 'under' | 'strike' }

function line(x: number, y: number, ...pieces: (string | Piece)[]): { runs: ColourRun[]; rules: ColourTguPage['rules'] } {
  const runs: ColourRun[] = []
  const rules: ColourTguPage['rules'] = []
  let at = x
  for (const p of pieces.map((q) => (typeof q === 'string' ? { s: q } : q))) {
    const w = p.s.length * 5
    runs.push({ s: p.s, x: at, y, w, h: 10, colour: [...p.s].map(() => p.hue ?? null), widths: [...p.s].map((c) => (c === ' ' ? -1 : 500)) })
    if (p.rule === 'under') rules.push([at, y - 1.3, at + w, y - 0.9])
    if (p.rule === 'strike') rules.push([at, y + 2.1, at + w, y + 2.5])
    at += w
  }
  return { runs, rules }
}

function page(...lines: { runs: ColourRun[]; rules: ColourTguPage['rules'] }[]): ColourTguPage {
  return { width: 595, runs: lines.flatMap((l) => l.runs), rules: lines.flatMap((l) => l.rules) }
}

/** Vorarlberg's marks: red underlined, blue struck. */
const ins = (s: string): Piece => ({ s, hue: 'red', rule: 'under' })
const del = (s: string): Piece => ({ s, hue: 'blue', rule: 'strike' })
/** The Steiermark's newer form: red without a rule. */
const bare = (s: string, hue: Hue = 'red'): Piece => ({ s, hue })

/** A body of plain lines, so that the document's text sets its left edge. */
const body = (y: number, n = 3) => Array.from({ length: n }, (_, k) => line(LEFT, y - 12 * k, 'Die Behörde hat den Antrag ohne unnötigen Aufschub zu prüfen und zu entscheiden,'))

const byNumber = (ps: readonly TguParagraph[], n: string) => ps.filter((p) => p.number === n)

/** A character as the line builder hands it to a marker: 5 pt wide, under the given share of rule. */
const ch = (hue: Hue | null | undefined, under = 0, strike = 0): InkChar => ({ c: 'x', hue, span: [0, 5], under: under * 5, strike: strike * 5 })
const inkLine = (...chars: InkChar[]): InkLine => ({ chars, x0: LEFT, x1: LEFT + 5 * chars.length, y: 400, size: 10, page: 1 })
const many = (n: number, c: InkChar) => Array.from({ length: n }, () => c)

describe('documentForm: the form decided once per document', () => {
  it('reads Vorarlberg’s form as ruled, red adding and blue deleting', () => {
    expect(documentForm([inkLine(...many(40, ch('red', 1)), ...many(30, ch('blue', 0, 1)))])).toEqual({ kind: 'ruled', ins: 'red', del: 'blue' })
  })

  it('reads the Steiermark’s newer form as colour only: red without a rule, blue struck', () => {
    expect(documentForm([inkLine(...many(40, ch('red')), ...many(30, ch('blue', 0, 1)))])).toEqual({ kind: 'colourOnly', ins: 'red', del: 'blue' })
  })

  it('keeps the colour-only form where a few red characters stand underlined (Baugesetznovelle 2027: 257 of 27,997)', () => {
    expect(documentForm([inkLine(...many(100, ch('red')), ch('red', 1), ...many(30, ch('blue', 0, 1)))]).kind).toBe('colourOnly')
  })

  it('knows no form where neither holds, so that every coloured character is unsure', () => {
    const form = documentForm([inkLine(...many(20, ch('red', 1)), ...many(30, ch('red')), ...many(10, ch('blue', 0, 1)))])
    expect(form.kind).toBe('unknown')
    expect(formMarker(form)(ch('red', 1)).unsure).toBe(true)
  })

  it('reads a document that sets both sides in red, with their rules (Steiermark 2017)', () => {
    expect(documentForm([inkLine(...many(40, ch('red', 1)), ...many(30, ch('red', 0, 1)))])).toEqual({ kind: 'ruled', ins: 'red', del: 'red' })
  })

  it('never takes another draft’s hue for this draft’s, however often it is struck', () => {
    // Four pages of Betreiberpflichten (34773103): the green of the other draft is struck more often than this draft's blue — and stands without a rule more often still.
    const form = documentForm([inkLine(...many(40, ch('red', 1)), ...many(10, ch('blue', 0, 1)), ...many(30, ch('green', 0, 1)), ...many(40, ch('green')))])
    expect(form).toEqual({ kind: 'ruled', ins: 'red', del: 'blue' })
    expect(formMarker(form)(ch('green', 0, 1)).foreign).toBe(true)
  })
})

describe('formMarker: the colour as the second witness', () => {
  const ruled = formMarker({ kind: 'ruled', ins: 'red', del: 'blue' })
  const colourOnly = formMarker({ kind: 'colourOnly', ins: 'red', del: 'blue' })

  it('reads the hue’s side where the rule of that side touches the character', () => {
    expect(ruled(ch('red', 1))).toMatchObject({ ins: true, del: false, unsure: false })
    expect(ruled(ch('blue', 0, 1))).toMatchObject({ ins: false, del: true, unsure: false })
    // Where a deletion meets an addition the width estimate puts a red „§" 0.61 under the strike and 0.39 under the underline (34773103).
    expect(ruled(ch('red', 0.39, 0.61))).toMatchObject({ ins: true, unsure: false })
    expect(ruled(ch('red', 0.02))).toMatchObject({ ins: true, unsure: false })
  })

  it('takes a mark without its side’s rule as unsure', () => {
    expect(ruled(ch('red')).unsure).toBe(true)
    expect(ruled(ch('red', 0, 1)).unsure).toBe(true)
    expect(ruled(ch('blue', 1)).unsure).toBe(true)
  })

  it('reads an uncoloured character under most of a rule, and one of unknown colour, as unsure', () => {
    expect(ruled(ch(null, 0.9)).unsure).toBe(true)
    expect(ruled(ch(null, 0.3)).unsure).toBe(false)
    expect(ruled(ch(undefined)).unsure).toBe(true)
  })

  it('reads only in the colour-only form a red character without a rule as an addition', () => {
    expect(colourOnly(ch('red'))).toMatchObject({ ins: true, unsure: false })
    expect(colourOnly(ch('blue', 0, 1))).toMatchObject({ del: true, unsure: false })
    expect(colourOnly(ch('blue')).unsure).toBe(true)
  })

  it('marks a third colour as foreign, never as a change of this draft', () => {
    expect(ruled(ch('green'))).toMatchObject({ ins: false, del: false, foreign: true })
  })
})

describe('colourTguReading: Vorarlberg’s Kunsttext', () => {
  it('names the law by the lines over its „LGBl.Nr." list and reads its §§ in one column', () => {
    const p = page(
      line(193, 760, 'Textgegenüberstellung (Kunsttext)'),
      line(242, 745, 'Entwurf – Stand: 6.11.2026'),
      line(276, 700, 'Baugesetz'),
      line(LEFT, 685, 'LGBl.Nr. 52/2001, 23/2003, 27/2005,'),
      line(LEFT, 674, '12/2014, 17/2014'),
      line(CENTRE, 640, '§ 1*)'),
      line(263, 628, 'Geltungsbereich'),
      line(105, 610, '(1) Die Frist beträgt ', del('zehn'), ins('vierzehn'), ' Tage.'),
      ...body(598),
      line(LEFT, 560, '*) Fassung LGBl.Nr. 44/2007, 11/2014'),
      line(CENTRE, 540, '§ 22*)'),
      line(105, 525, '(1) Pläne sind zu unterfertigen.'),
      ...body(513),
      line(459, 67, 'Seite 1 von 16'),
    )
    const reading = colourTguReading([p], [])
    const [one] = byNumber(reading.paragraphs, '1')
    expect(one).toMatchObject({ law: 'Baugesetz', changed: true })
    expect(one!.old.join(' ')).toContain('Die Frist beträgt zehn Tage.')
    expect(one!.neu.join(' ')).toContain('Die Frist beträgt vierzehn Tage.')
    // The note under § 1 is RIS's „Fassung", not the law's text; the page's foot is no text either.
    expect(one!.old.join(' ')).not.toMatch(/Fassung|Seite/)
    // „§ 22*)" opens § 22: until 03.12.2026 it ran into the § above it.
    expect(byNumber(reading.paragraphs, '22')).toHaveLength(1)
    expect(colourTguDated([p])).toBe('2026-11-06')
  })

  it('reads „§ 4950", 49 struck and 50 underlined, as § 50 that comes from § 49', () => {
    const p = page(line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), line(CENTRE - 5, 640, '§ ', del('49'), ins('50')), line(263, 628, 'Nachträgliche Aufträge'), ...body(610))
    const [fifty] = colourTguReading([p], []).paragraphs
    expect(fifty).toMatchObject({ number: '50', from: '49', law: 'Baugesetz' })
  })

  it('withholds a § with a third colour in it, with its own reason, and reads its neighbours', () => {
    const p = page(
      line(276, 700, 'Baugesetz'),
      line(LEFT, 685, 'LGBl.Nr. 52/2001'),
      line(CENTRE, 640, '§ 2'),
      line(105, 625, '(1) Die Behörde ', ins('hat'), del('kann'), ' zu prüfen.'),
      line(LEFT, 613, 'Sie entscheidet ', { s: 'ohne Verhandlung', hue: 'green' }, '.'),
      ...body(601, 8),
      line(CENTRE, 500, '§ 3'),
      line(105, 485, '(1) Die Frist beträgt ', del('zehn'), ins('vierzehn'), ' Tage.'),
      ...body(473, 8),
    )
    const reading = colourTguReading([p], [])
    expect(byNumber(reading.paragraphs, '2')).toEqual([expect.objectContaining({ unread: true, because: 'foreign', old: [], neu: [] })])
    expect(byNumber(reading.paragraphs, '3')[0]).toMatchObject({ changed: true })
    expect(byNumber(reading.paragraphs, '3')[0]!.unread).toBeUndefined()
  })

  it('withholds a § under a division heading the draft changes where another draft’s colour stands in that heading', () => {
    const p = page(
      line(276, 700, 'Baugesetz'),
      line(LEFT, 685, 'LGBl.Nr. 52/2001'),
      line(250, 655, '3. ', del('Abschnitt'), ins('Unterabschnitt')),
      line(230, 643, 'Pflichten der ', { s: 'Betreiber', hue: 'green' }),
      line(CENTRE, 620, '§ 7'),
      line(105, 605, '(1) Die Behörde ', ins('hat'), del('kann'), ' zu prüfen.'),
      ...body(593, 8),
    )
    expect(byNumber(colourTguReading([p], []).paragraphs, '7')).toEqual([expect.objectContaining({ unread: true, because: 'foreign' })])
  })

  it('keeps the lines of a page set wholly below the text’s size: no last line of text for them to stand under as footnotes', () => {
    const small = (l: { runs: ColourRun[]; rules: ColourTguPage['rules'] }) => ({ ...l, runs: l.runs.map((r) => ({ ...r, h: 9 })) })
    const one = page(line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), line(CENTRE, 640, '§ 3'), line(105, 625, '(1) Die Frist beträgt ', del('zehn'), ins('vierzehn'), ' Tage.'), ...body(613, 8))
    const two = page(small(line(105, 700, '(2) Die Gebühr beträgt nach der Tabelle zwölf Euro.')), small(line(105, 688, '(3) Die Gebühr ist binnen eines Monats zu entrichten.')))
    const [three] = colourTguReading([one, two], []).paragraphs
    expect(three!.old.join(' ')).toContain('binnen eines Monats')
  })

  it('names each law of a package under its Artikel, by the short title in brackets and without its abbreviation', () => {
    const lines = [
      ['Artikel I', 277], ['Gesetz', 282], ['über die Bezüge der Mitglieder des Landtages und der', 109], ['Bürgermeister', 263], ['(Bezügegesetz 1998)', 251],
      ['LGBl.Nr. LGBl.Nr. 3/1998, 46/1999,', LEFT], ['32/2010, 70/2010', LEFT], ['§ 3', 291], ['(1) Die Bezüge sind auszuzahlen.', 105],
      ['Artikel VI', 275], ['Landesverwaltungsgerichtsgesetz, LVwG-G', 200], ['LGBl.Nr. 19/2013', LEFT], ['§ 27', 291], ['(1) Text.', 105],
    ].map(([raw, x]): ColourLine => ({ raw: raw as string, old: raw as string, neu: raw as string, marked: false, unsure: false, foreign: false, x0: x as number, x1: 510, page: 1 }))
    expect(lawNamed(lines, LEFT).filter((l) => l.law !== undefined).map((l) => l.law)).toEqual(['Bezügegesetz 1998', 'Landesverwaltungsgerichtsgesetz'])
  })

  // Vorarlberg 34213298 (30.12.2026): the Spitalgesetz is itself set in Artikel.
  it('keeps the law where its own „Artikel I“ stands right under its name, and lets go of it at the next Artikel', () => {
    const one = page(line(277, 740, 'Artikel I'), line(250, 725, '(Patientenschutzgesetz)'), line(LEFT, 713, 'LGBl.Nr. 26/1999'), line(CENTRE, 690, '§ 12'), ...body(675, 8))
    const two = page(
      line(277, 740, 'Artikel II'), line(270, 725, '(Spitalgesetz)'), line(LEFT, 713, 'LGBl.Nr. 54/2005, Nr. 7/2006, Nr.'), line(LEFT, 701, '14/2013, Nr. 60/2024'), line(277, 685, 'Artikel I'),
      line(CENTRE, 660, '§ 12'), ...body(645, 8),
      line(277, 500, 'Artikel II'), line(CENTRE, 480, '§ 1'), ...body(465, 8),
    )
    expect(colourTguReading([one, two], []).paragraphs.map((p) => [p.law, p.number])).toEqual([['Patientenschutzgesetz', '12'], ['Spitalgesetz', '12'], [null, '1']])
  })

  // Vorarlberg 33418700 and 30114739 (30.12.2026): the Landesverfassung has Artikel where another law has §§.
  it('reads the Artikel of a Landesverfassung as units of their own, each with its title', () => {
    const { paragraphs } = colourTguReading([page(
      line(200, 760, 'Textgegenüberstellung'), line(260, 730, 'Landesverfassung'), line(LEFT, 715, 'LGBl.Nr. 9/1999, 58/2001'),
      line(270, 690, 'Artikel 67'), line(262, 678, 'Prüfung'), line(105, 660, '(1) Der Rechnungshof ', del('kann'), ins('hat'), ' zu prüfen.'), ...body(645, 4),
      line(268, 580, 'Artikel 67a'), line(262, 568, 'Bericht'), line(105, 550, '(1) Der Bericht ist vorzulegen.'), ...body(535, 4),
      line(276, 470, 'Art. 68'), line(262, 458, 'Kundmachung'), ...body(440, 4),
    )], [])
    expect(paragraphs.map((p) => [p.law, p.number, p.changed])).toEqual([['Landesverfassung', 'Art. 67', true], ['Landesverfassung', 'Art. 67a', false], ['Landesverfassung', 'Art. 68', false]])
    expect(paragraphs[0]!.old.join(' ')).toContain('Der Rechnungshof kann zu prüfen.')
    expect(paragraphs[0]!.neu.join(' ')).not.toContain('Bericht')
  })

  // Steiermark 94033248 (30.12.2026): one Artikel of the package changes the Landes-Verfassungsgesetz, the next another law.
  it('tells a Landesverfassung’s own Artikel from the Artikel of the package that changes it', () => {
    const { paragraphs } = colourTguReading([page(
      line(277, 760, 'Artikel 1'), line(180, 748, 'Änderung des Landes-Verfassungsgesetzes 2010'),
      line(270, 720, 'Artikel 17'), line(105, 700, '(1) Der Landtag ', del('kann'), bare('hat'), ' zu beschließen.'), ...body(685, 4),
      line(277, 600, 'Artikel 2'), line(200, 588, 'Änderung des Baugesetzes'),
      line(CENTRE, 560, '§ 17'), line(105, 545, '(1) Die Behörde ', del('kann'), bare('hat'), ' zu prüfen.'), ...body(530, 4),
      line(277, 450, 'Artikel 3'), line(200, 438, 'Änderung des Raumordnungsgesetzes'),
      line(CENTRE, 410, '§ 4'), ...body(395, 4),
    )], ['Landes-Verfassungsgesetz 2010', 'Baugesetz', 'Raumordnungsgesetz'])
    expect(paragraphs.map((p) => [p.law, p.number])).toEqual([['Landes-Verfassungsgesetz 2010', 'Art. 17'], ['Baugesetz', '17'], ['Raumordnungsgesetz', '4']])
  })

  it('takes no law text for a law’s name: a „LGBl.Nr." line inside a § names nothing', () => {
    const lines = [['§ 3', 291], ['(1) Es gilt das Baugesetz in der Fassung', 105], ['LGBl.Nr. 52/2001.', LEFT]]
      .map(([raw, x]): ColourLine => ({ raw: raw as string, old: raw as string, neu: raw as string, marked: false, unsure: false, foreign: false, x0: x as number, x1: 510, page: 1 }))
    expect(lawNamed(lines, LEFT).some((l) => l.law !== undefined)).toBe(false)
  })

  it('leaves out the footnotes under Word’s separator, also where they are set in the text’s own size', () => {
    // The Dienstrecht package (34986492): „1 Die beabsichtigten Änderungen …" at 10 pt, as its text, under a rule 144 pt wide.
    const p = page(
      line(276, 700, 'Bezügegesetz 1998'),
      line(LEFT, 685, 'LGBl.Nr. 3/1998'),
      line(CENTRE, 640, '§ 13'),
      line(105, 625, '(1) Das Land hat einen Anrechnungsbetrag zu leisten.'),
      ...body(613),
      line(LEFT, 87, 'Die beabsichtigten Änderungen sind im Korrekturmodus ersichtlich gemacht.'),
    )
    p.rules.push([LEFT, 101.6, LEFT + 144, 102.2])
    const [thirteen] = colourTguReading([p], []).paragraphs
    expect(thirteen!.old.join(' ')).not.toContain('Korrekturmodus')
    // The same rule under a line of text is its underline, not a separator.
    const q = page(line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), line(CENTRE, 640, '§ 2'), line(LEFT, 625, ins('Neuer Satz in der Zeile, unterstrichen.')), ...body(613))
    q.rules.push([LEFT, 623.7, LEFT + 144, 624.1])
    expect(colourTguReading([q], []).paragraphs[0]!.neu.join(' ')).toContain('Neuer Satz')
  })

  it('leaves out the page’s number where it stands alone at the page’s edge, and no other number', () => {
    // AEWG § 3 (31179981): „… zur Verfügung zu 2 stellen", the foot of page 2 in the § that runs over it, in both columns.
    const pages = [
      page(line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), line(CENTRE, 640, '§ 3'), line(105, 625, '(1) Die Unterlagen sind zur Verfügung zu'), line(287, 40, '1')),
      page(line(287, 800, '2 von 3'), line(LEFT, 780, 'stellen. Die Abgabe beträgt je Fläche von mehr als'), line(LEFT, 768, '200'), line(LEFT, 756, 'Euro, sonst'), line(LEFT, 744, '7')),
      page(line(LEFT, 780, 'Euro.'), ...body(768)),
    ]
    const [three] = colourTguReading(pages, []).paragraphs
    for (const side of [three!.old, three!.neu]) {
      expect(side.join(' ')).toContain('zur Verfügung zu stellen. Die Abgabe beträgt je Fläche von mehr als 200 Euro, sonst 7 Euro.')
    }
  })

  it('leaves out the head RIS prints on every page of a law', () => {
    // L-DBR § 48 (stmk-17-d0167728), marked in RIS's own print: „Landesrecht Steiermark" stood in the § that runs over the page's end.
    const pages = [
      page(line(415, 800, 'Landesrecht Steiermark'), line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), line(CENTRE, 640, '§ 3'), line(105, 625, '(1) Die Frist beträgt')),
      page(line(415, 800, 'Landesrecht Steiermark'), line(LEFT, 780, del('zehn'), ins('vierzehn'), ' Tage. Das Landesrecht Steiermark kennt keine andere.'), ...body(768)),
    ]
    const [three] = colourTguReading(pages, []).paragraphs
    expect(three!.old.join(' ')).toContain('(1) Die Frist beträgt zehn Tage. Das Landesrecht Steiermark kennt keine andere.')
  })

  it('reads „[…]" alone on its line as the „…" of a § printed with omissions', () => {
    const p = page(line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), line(CENTRE, 640, '§ 3'), line(105, 625, '[…]'), line(105, 613, '(2) Die Frist beträgt ', del('zehn'), ins('vierzehn'), ' Tage.'), ...body(601))
    expect(colourTguReading([p], []).paragraphs[0]!.old[0]).toBe('…')
  })

  it('reads nothing from pages without their drawing', () => {
    expect(colourTguReading([{ items: [], width: 595 } as never], []).paragraphs).toEqual([])
  })
})

describe('the heading of a §, as the page sets it', () => {
  /** The § as the comparison shows it: the heading beside its number, and the draft's text. */
  const shown = (p: ColourTguPage) => {
    const { paragraphs } = colourTguReading([p], [])
    const { from, to } = tguUnits(paragraphs)
    return withHeadings(diffLawUnits(from, to), paragraphs).map((u) => ({ id: u.id, heading: u.heading, text: u.toText ?? u.fromText }))
  }
  const law = [line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001')]
  /** Lines of 85 characters and more run from edge to edge, as the document's text does. */
  const full = 'Die Gemeinde hat in jeder Ortschaft Brandmeldestellen zu bestimmen und als solche mit'

  it('takes no first line of the text for the heading of a § that has none (Vorarlberg 33862546, § 18)', () => {
    expect(shown(page(...law, line(CENTRE, 640, '§ 18'), line(LEFT, 625, full), line(LEFT, 613, 'roter Schrift auf weißem Grund zu bezeichnen.'), ...body(601)))[0]).toMatchObject({
      heading: null, text: expect.stringMatching(/^Die Gemeinde hat in jeder Ortschaft .* mit roter Schrift/),
    })
  })

  it('reads a heading over two lines whole (Vorarlberg 34986492, § 27)', () => {
    expect(shown(page(...law, line(CENTRE, 640, '§ 27'), line(214.5, 625, 'Anwendung von Bestimmungen des'), line(207, 613, 'Gemeindeangestelltengesetzes 2005'), ...body(601)))[0]).toMatchObject({
      heading: 'Anwendung von Bestimmungen des Gemeindeangestelltengesetzes 2005', text: expect.stringMatching(/^Die Behörde/),
    })
  })

  it('knows a heading wider than the centre’s indent by its middle, and one as wide as the text by the „(1)" below it', () => {
    const wide = 'Inkrafttretens- und Übergangsbestimmungen zur Novelle LGBl.Nr. 4/2022'
    const wider = 'Vorhaben in Beschleunigungs- sowie in Netz- und Speicherinfrastrukturgebieten, Übergang'
    const units = shown(page(
      ...law,
      line(CENTRE, 640, '§ 62'), line(297 - wide.length * 2.5, 625, wide), line(105, 613, '(1) Dieses Gesetz tritt am 1. März 2022 in Kraft.'), ...body(601),
      line(CENTRE, 540, '§ 63'), line(LEFT, 525, wider), line(105, 513, '(1) Für folgende Vorhaben gelten Erleichterungen.'), ...body(501),
    ))
    expect(units.map((u) => u.heading)).toEqual([wide, wider])
    expect(units.every((u) => u.text!.startsWith('(1)'))).toBe(true)
  })

  it('keeps the heading’s own words beside the number where the draft changes them, and the change in the text (Vorarlberg 34986492, § 84)', () => {
    expect(shown(page(...law, line(CENTRE, 640, '§ 84'), line(262, 625, del('Ermahnung'), ins('Ermahnungen')), line(105, 613, '(1) Der Dienstgeber kann den Bediensteten'), ...body(601)))[0]).toMatchObject({
      heading: 'Ermahnungen', text: expect.stringMatching(/^Ermahnungen \(1\) Der Dienstgeber/),
    })
  })

  it('shows a division the draft adds in the text of the new § under it (Vorarlberg 33667757, § 56i)', () => {
    expect(shown(page(...law, line(CENTRE, 660, ins('5. Abschnitt')), line(262, 648, ins('Windenergie')), line(CENTRE, 630, ins('§ 56i')), line(269.5, 618, ins('Allgemeines')), line(105, 606, ins('(1) Dieser Abschnitt gilt für Windkraftanlagen.')), line(CENTRE, 580, '§ 57'), ...body(568)))[0]).toMatchObject({
      heading: 'Allgemeines', text: '5. Abschnitt Windenergie Allgemeines (1) Dieser Abschnitt gilt für Windkraftanlagen.',
    })
  })
})

describe('headings that stand over the next §', () => {
  const read = (...lines: Parameters<typeof page>) => colourTguReading([page(line(276, 700, 'Baugesetz'), line(LEFT, 685, 'LGBl.Nr. 52/2001'), ...lines)], []).paragraphs
  /** A centred line: its middle is that of a „§ 4" at `CENTRE`. */
  const centred = (y: number, text: string, mark = (x: string) => x as ReturnType<typeof ins> | string) => line(297 - text.length * 2.5, y, mark(text))

  it('ends the § above before a division whose designation the reader does not know (Steiermark 18-1707, „Abschnitt IV")', () => {
    const [a, b] = read(line(CENTRE, 640, '§ 20'), ...body(625), centred(560, 'Abschnitt IV'), centred(548, 'Erhaltung der Berufsschulen'), line(CENTRE, 530, '§ 22'), ...body(515))
    expect(a!.neu.join(' ')).toMatch(/entscheiden,$/)
    expect(b).toMatchObject({ number: '22', changed: false })
    expect(b!.division).toBeUndefined()
  })

  it('takes a heading the law sets over its „§ 3" for that §, where the draft changes it (Steiermark 94033248, Waldschutzgesetz)', () => {
    const [a, b] = read(line(CENTRE, 640, '§ 2'), ...body(625), centred(560, 'Vertrauenswürdigkeit', del), centred(548, '§ 3', del), line(105, 536, del('(1) Wegen mangelnder Verlässlichkeit ist nicht zu bestellen.')))
    expect(a!.old.join(' ')).toMatch(/entscheiden,$/)
    expect(a!.changed).toBe(false)
    expect(b).toMatchObject({ number: '3', division: { old: 'Vertrauenswürdigkeit' } })
  })

  it('opens a § on „§ 44 a", the letter set apart from the number (Steiermark 17-353c38f3)', () => {
    const [a, b] = read(line(CENTRE, 640, '§ 44'), ...body(625), centred(560, '§ 44 a'), centred(548, 'Übergangsbestimmung'), ...body(530))
    expect(a!.neu.join(' ')).toMatch(/entscheiden,$/)
    expect(b).toMatchObject({ number: '44a', neu: expect.arrayContaining(['Übergangsbestimmung']) })
  })

  it('knows a heading over the next § that is too wide for the centre’s indent (Steiermark 94033248, Ortsbildgesetz)', () => {
    const wide = 'II. Stadt- und Ortsbildsachverständige und Ortsbildkommission'
    const [a, b] = read(line(CENTRE, 640, '§ 10a'), ...body(625), centred(560, wide), centred(548, '§ 11'), ...body(536))
    expect(a!.neu.join(' ')).toMatch(/entscheiden,$/)
    expect(b).toMatchObject({ number: '11', neu: expect.not.arrayContaining([wide]) })
  })

  it('keeps with its § a last line that is no heading: not centred on the next number, or with its full stop', () => {
    const [a] = read(line(CENTRE, 640, '§ 20'), ...body(625), line(200, 560, 'nach Anhörung der Gemeinde'), line(CENTRE, 540, '§ 22'), ...body(525))
    expect(a!.neu.join(' ')).toMatch(/nach Anhörung der Gemeinde$/)
    const [b] = read(line(CENTRE, 640, '§ 20'), ...body(625), centred(560, 'nach Anhörung der Gemeinde.'), line(CENTRE, 540, '§ 22'), ...body(525))
    expect(b!.neu.join(' ')).toMatch(/nach Anhörung der Gemeinde\.$/)
  })

  it('closes the § at a division whose designation ends with a colon (Vorarlberg 33667757, Baugesetz § 34; 30.12.2026)', () => {
    const [a, b] = read(line(CENTRE, 640, '§ 34'), ...body(625), centred(560, '5. Unterabschnitt:'), centred(548, 'Besondere Bestimmungen für Vorhaben der Energiewende'), line(CENTRE, 530, '§ 34a'), ...body(515))
    expect([a!.number, b!.number]).toEqual(['34', '34a'])
    expect(a!.neu.join(' ')).not.toContain('Unterabschnitt')
  })

  it('does not report as new over the next § what stood unchanged over a § the draft strikes (Steiermark 94033248, Straßenverwaltungsgesetz § 38)', () => {
    const paragraphs = read(line(CENTRE, 640, '§ 28'), ...body(625), centred(560, 'B. Besondere Bestimmungen'), centred(548, 'c) Konkurrenzstraßen', del), line(CENTRE, 530, del('§ 38')), line(LEFT, 515, del('Ausmaß und Umfang des Ausbaues setzt die Landesregierung fest.')), centred(490, 'V. Abschnitt'), centred(478, 'Verfahren'), line(CENTRE, 460, '§ 47'), ...body(445))
    expect(paragraphs.map((p) => [p.number, p.division])).toEqual([
      ['28', undefined], ['38', { old: 'B. Besondere Bestimmungen c) Konkurrenzstraßen' }], ['47', undefined],
    ])
  })
})

describe('the document’s own marks, from the page to the compared unit', () => {
  it('shows a § as the document marks it, where the word diff would align it otherwise, with the changed division heading it opens with', () => {
    // As Landesbedienstetengesetz § 57: the document moves words the word diff would keep.
    const p = page(
      line(276, 700, 'Baugesetz'),
      line(LEFT, 685, 'LGBl.Nr. 52/2001'),
      line(250, 655, '3. ', del('Abschnitt'), ins('Unterabschnitt')),
      line(CENTRE, 620, '§ 57'),
      line(105, 605, '(1) Die Meldung ist ', del('einer Woche'), ' binnen ', ins('einer Woche'), ' zu erstatten.'),
      ...body(593, 8),
    )
    const paragraphs = colourTguReading([p], []).paragraphs
    const { from, to } = tguUnits(paragraphs)
    const diffed = diffLawUnits(from, to)
    const [unit] = withHeadings(withDocumentMarks(diffed, paragraphs), paragraphs)
    // The two changes and the words between them, from where the § text opens.
    const around = (segments: readonly { type: string; text: string }[] | null | undefined) => (segments ?? []).slice(3, 7)
    expect(around(unit!.segments)).toEqual([
      { type: 'equal', text: '(1) Die Meldung ist' },
      { type: 'removed', text: 'einer Woche' },
      { type: 'equal', text: 'binnen' },
      { type: 'inserted', text: 'einer Woche' },
    ])
    // The word diff alone keeps „einer Woche" and moves „binnen": the test tells the two apart.
    expect(around(diffed[0]!.segments)).not.toEqual(around(unit!.segments))
    expect(unit!.leadingDivision).toBe('3. Unterabschnitt')
  })
})

describe('colourTguReading: the Steiermark’s form', () => {
  it('skips the table of contents, whose entries already carry the draft’s marks', () => {
    const p = page(
      line(259, 700, 'Inhaltsverzeichnis'),
      line(124, 688, '§ 1 Eigener Wirkungsbereich der Gemeinden'),
      line(119, 676, bare('§ 2a'), ' ', bare('Gemeindekooperationen')),
      line(119, 664, del('§ 11'), ' ', del('Einfriedungen')),
      line(CENTRE, 620, '§ 1'),
      line(260, 608, 'Eigener Wirkungsbereich'),
      line(105, 590, '(1) Die Gemeinde ', bare('hat'), del('kann'), ' zu entscheiden.'),
      ...body(578, 6),
    )
    const reading = colourTguReading([p], ['Steiermärkisches Baugesetz'])
    expect(reading.paragraphs.map((q) => q.number)).toEqual(['1'])
    expect(reading.paragraphs[0]).toMatchObject({ law: 'Steiermärkisches Baugesetz', changed: true })
    expect(reading.paragraphs[0]!.neu.join(' ')).toContain('Die Gemeinde hat zu entscheiden.')
  })

  it('ends the contents at the next Artikel of a package, so that its §§ are filed under that Artikel’s law', () => {
    const p = page(
      line(277, 720, 'Artikel I'),
      line(200, 708, 'Änderung des Baugesetzes'),
      line(259, 690, 'Inhaltsverzeichnis'),
      line(119, 678, bare('§ 2a'), ' ', bare('Gemeindekooperationen')),
      line(277, 650, 'Artikel II'),
      line(200, 638, 'Änderung des Raumordnungsgesetzes'),
      line(CENTRE, 620, '§ 4'),
      line(105, 605, '(1) Die Gemeinde ', bare('hat'), del('kann'), ' zu entscheiden.'),
      ...body(593, 6),
    )
    expect(colourTguReading([p], ['Baugesetz', 'Raumordnungsgesetz']).paragraphs.map((q) => [q.law, q.number])).toEqual([['Raumordnungsgesetz', '4']])
  })

  it('tells two laws’ § 6 apart where the package’s Artikel name laws the reader does not know (17-0ddf78fe)', () => {
    const { paragraphs } = colourTguReading([page(
      line(277, 760, 'Artikel 1'), line(200, 748, 'Steiermärkisches Schulzeitgesetz 1999'),
      line(CENTRE, 720, '§ 6'), ...body(705), line(LEFT, 660, ins('Verordnungen sind kundzumachen.')),
      line(277, 600, 'Artikel 2'), line(200, 588, 'Steiermärkisches Berufsschulgesetz 1979'),
      line(CENTRE, 560, '§ 6'), ...body(545), line(LEFT, 500, ins('Eine Klasse hat höchstens 30 Schüler.')),
    )], ['Gesetz A', 'Gesetz B'])
    expect(paragraphs.map((p) => [p.law, p.number, p.unread ?? false, p.neu.at(-1)])).toEqual([
      [null, '6', false, 'Verordnungen sind kundzumachen.'], [null, '6', false, 'Eine Klasse hat höchstens 30 Schüler.'],
    ])
  })

  it('reads „[§§ 6 bis 13 unverändert]" and „§§ 29 bis 30 unverändert" as left out: they close the § above and are no §', () => {
    const p = page(
      line(CENTRE, 700, '§ 5'),
      line(105, 685, '(1) Die Frist beträgt ', del('zehn'), bare('vierzehn'), ' Tage.'),
      ...body(673, 6),
      line(LEFT, 590, '[§§ 6 bis 13 unverändert]'),
      line(CENTRE, 570, '§ 14'),
      line(105, 555, '(1) Die Behörde ', bare('hat'), del('kann'), ' zu prüfen.'),
      ...body(543, 6),
      line(LEFT, 460, '§§ 29 bis 30 unverändert'),
    )
    const reading = colourTguReading([p], [])
    expect(reading.paragraphs.map((q) => q.number)).toEqual(['5', '14'])
    for (const q of reading.paragraphs) expect([...q.old, ...q.neu].join(' ')).not.toContain('unverändert')
    // Left out is never „entfallen": no § is read with its text in force and none new.
    expect(reading.paragraphs.filter((q) => q.old.length && !q.neu.length)).toEqual([])
  })
})

/*
 * Real pages, frozen (03.12.2026): `colourTguPages` output of the saved
 * documents of the survey of 24.11.2026, coordinates rounded to two
 * decimals, each run's hues one letter per character (r g b o, „." for none;
 * `tests/fixtures/README.md`). Pages chosen for the cases above; a document
 * cut to some of its pages is read as one, so a § at a cut runs on into the
 * next page kept — the tests ask nothing of those.
 */
const LETTER: Record<string, Hue | null> = { r: 'red', g: 'green', b: 'blue', o: 'other', '.': null }
function fixture(name: string): ColourTguPage[] {
  const raw = JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/laender/tgu-colour-${name}.json`, import.meta.url)), 'utf8')) as { pages: { width: number; rules: ColourTguPage['rules']; runs: [string, number, number, number, number, string | null, number[] | null][] }[] }
  return raw.pages.map((p) => ({
    width: p.width,
    rules: p.rules,
    runs: p.runs.map(([s, x, y, w, h, colour, widths]) => ({ s, x, y, w, h, colour: colour === null ? null : [...colour].map((l) => LETTER[l] ?? null), widths })),
  }))
}

describe('real pages: Vorarlberg', () => {
  it('Baugesetz (34853902): ruled form, the law named, „§ 22*)" and „§ 48a 49" / „§ 4950" read, furniture left out', () => {
    const pages = fixture('vbg-34853902')
    expect(colourTguLines(pages).form).toEqual({ kind: 'ruled', ins: 'red', del: 'blue' })
    const ps = colourTguReading(pages, []).paragraphs
    expect(new Set(ps.map((p) => p.law))).toEqual(new Set(['Baugesetz']))
    expect(byNumber(ps, '22')[0]).toMatchObject({ changed: false })
    expect(byNumber(ps, '22')[0]!.old[0]).toMatch(/^Unterfertigung der Pläne/)
    expect(byNumber(ps, '49')[0]).toMatchObject({ from: '48a', changed: true })
    expect(byNumber(ps, '50')[0]).toMatchObject({ from: '49', changed: true })
    const text = ps.flatMap((p) => [...p.old, ...p.neu]).join(' ')
    expect(text).not.toMatch(/Korrekturmodus|Seite \d+ von|Fassung LGBl|Naturschutz-Deregulierungsgesetz/)
  })

  it('Betreiberpflichten (34773103): both laws named under their Artikel; §§ with the other draft’s green withheld as foreign', () => {
    const pages = fixture('vbg-34773103')
    expect(colourTguLines(pages).form).toEqual({ kind: 'ruled', ins: 'red', del: 'blue' })
    const ps = colourTguReading(pages, []).paragraphs
    expect([...new Set(ps.map((p) => p.law))]).toEqual(['Gesetz über Betreiberpflichten zum Schutz der Umwelt', 'Landes-Luftreinhaltegesetz'])
    const law1 = ps.filter((p) => p.law === 'Gesetz über Betreiberpflichten zum Schutz der Umwelt')
    expect(byNumber(law1, '2')[0]).toMatchObject({ unread: true, because: 'foreign' })
    expect(byNumber(law1, '22')[0]).toMatchObject({ unread: true, because: 'foreign' })
    expect(byNumber(law1, '1')[0]).toMatchObject({ changed: false })
  })

  it('Vergabenachprüfungsgesetz (34682067): §§ 21 to 23 renumbered as §§ 20 to 22', () => {
    const ps = colourTguReading(fixture('vbg-34682067'), []).paragraphs
    expect(ps.map((p) => `${p.from}>${p.number}`)).toEqual(['21>20', '22>21', '23>22'])
  })
})

describe('real pages: Steiermark', () => {
  it('Baugesetznovelle 2027: colour only; the contents skipped, § 2a read where it stands as a §', () => {
    const pages = fixture('stmk-baugesetznovelle-2027')
    expect(colourTguLines(pages).form).toEqual({ kind: 'colourOnly', ins: 'red', del: 'blue' })
    const ps = colourTguReading(pages, []).paragraphs
    expect(ps.map((p) => p.number)).toEqual(['2', '2a', '3'])
    expect(byNumber(ps, '2a')[0]!.old).toEqual([])
    expect(byNumber(ps, '2a')[0]!.neu.join(' ')).not.toContain('Eigener Wirkungsbereich')
  })

  it('16b38f95: „[§§ 6 bis 13 unverändert]" leaves those §§ out, and none is read as „entfallen"', () => {
    const ps = colourTguReading(fixture('stmk-18-16b38f95'), []).paragraphs
    for (const n of ['6', '7', '8', '9', '10', '11', '12', '13']) expect(byNumber(ps, n)).toEqual([])
    expect(ps.filter((p) => p.old.length && !p.neu.length)).toEqual([])
    for (const p of ps) expect([...p.old, ...p.neu].join(' ')).not.toContain('unverändert]')
  })

  it('0119bf7f: „§§ 1 bis 3", „§§ 29 bis 30 unverändert" — only the §§ printed are read', () => {
    const pages = fixture('stmk-17-0119bf7f')
    expect(colourTguLines(pages).form).toEqual({ kind: 'colourOnly', ins: 'red', del: 'blue' })
    const ps = colourTguReading(pages, []).paragraphs
    expect(ps.map((p) => p.number)).toEqual(['4', '27', '28', '31', '34', '44a'])
    expect(ps.filter((p) => p.old.length && !p.neu.length)).toEqual([])
  })
})
