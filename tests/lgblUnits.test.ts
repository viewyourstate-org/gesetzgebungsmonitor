import { describe, expect, it } from 'vitest'
import { lgblUnits } from '../server/utils/laender/lgblUnits'

/**
 * What the Länder set otherwise in their Landesgesetzblatt than the Bund in
 * its Bundesgesetzblatt (`lgblUnits.ts`), a case per pass. The markup is
 * RIS's, the law is made up.
 */
const head = (typ: string, text: string) => `<ueberschrift typ="${typ}">${text}</ueberschrift>`
const abs = (text: string, typ = 'abs') => `<absatz typ="${typ}">${text}</absatz>`
const article = (number: string, title = '') => head('g1', `Artikel ${number}`) + (title ? head('g2', title) : '')
const enacting = abs('Der Landtag hat beschlossen:', 'promkleinlsatz')
const changes = (law: string) => abs(`Das ${law}, LGBl. Nr. 1/2020, wird wie folgt geändert:`, 'promkleinlsatz')

const read = (...xml: string[]) => lgblUnits(`<abschnitt>${xml.join('')}</abschnitt>`).map((u) => [u.articleNumber, u.id, u.heading, u.text])

describe('the heading of a §', () => {
  it('is one whatever RIS types it: number and title as an Artikel\'s and a §\'s heading (Burgenland LGBl. Nr. 79/2025)', () => {
    expect(read(enacting, head('art', '§ 1'), head('para', 'Ziele'), abs('(1) Erstens.'), head('art', '§ 2'), head('para', 'Begriffe'), abs('Zweitens.')))
      .toEqual([[null, '§1', 'Ziele', '(1) Erstens.'], [null, '§2', 'Begriffe', 'Zweitens.']])
  })

  it('may hold the title above the number (Salzburg LGBl. Nr. 108/2024)', () => {
    expect(read(enacting, head('para', 'Ziele<br />§ 1'), abs('Erstens.'), head('para', '§ 2<br />Begriffe'), abs('Zweitens.')))
      .toEqual([[null, '§1', 'Ziele', 'Erstens.'], [null, '§2', 'Begriffe', 'Zweitens.']])
  })

  it('is the title above a § that sets its number apart (Wien LGBl. Nr. 21/2017), a division\'s is not', () => {
    const own = (n: number, text: string) => abs(`<gldsym>§ ${n}.</gldsym> ${text}`)
    expect(read(enacting, head('art', '1. Abschnitt'), own(1, 'Erstens.'), head('art', 'Ausweispflicht'), own(2, 'Zweitens.')))
      .toEqual([[null, '§1', null, 'Erstens.'], [null, '§2', 'Ausweispflicht', 'Zweitens.']])
  })

  it.each([
    ['an Absatz of another type (Kärnten LGBl. Nr. 40/2026)', abs('Zweitens.', 'satz')],
    ['a list (Salzburg LGBl. Nr. 123/2024)', '<liste><aufzaehlung ebene="1" art="normal"><listelem><symbol stellen="1">1.</symbol>Zweitens.</listelem></aufzaehlung></liste>'],
    ['a table', `<table><tr><td>${abs('Zweitens.', 'tabtext')}</td></tr></table>`],
  ])('opens its § over %s', (_what, below) => {
    const units = read(enacting, head('para', '§ 1<br />Ziele'), abs('Erstens.'), head('para', '§ 2<br />Begriffe'), below, head('para', '§ 3<br />Schluss'), abs('Drittens.'))
    expect(units.map(([, id, heading]) => [id, heading])).toEqual([['§1', 'Ziele'], ['§2', 'Begriffe'], ['§3', 'Schluss']])
    expect(units[0]![3]).toBe('Erstens.')
    expect(units[1]![3]).toContain('Zweitens.')
  })
})

describe('the heading of a § set as a paragraph', () => {
  const law = (...second: string[]) => read(enacting, head('para', '§ 1<br />Ziele'), abs('Erstens.'), ...second, abs('Zweitens.'), head('para', '§ 3<br />Schluss'), abs('Drittens.')).map(([, id, heading, text]) => [id, heading, text])
  const whole = [['§1', 'Ziele', 'Erstens.'], ['§2', 'Begriffe', 'Zweitens.'], ['§3', 'Schluss', 'Drittens.']]
  const centred = (text: string, typ: string) => `<absatz typ="${typ}" halign="c"><b>${text}</b></absatz>`

  it('is one, with the title below it (Burgenland LGBl. Nr. 47/2022, § 30, and 29/2026, § 2)', () => {
    expect(law(centred('§ 2', 'erltext'), centred('Begriffe', 'erltext'))).toEqual(whole)
    expect(law(centred('§ 2', 'satz'), head('para', 'Begriffe'))).toEqual(whole)
  })

  // A centred title directly above was read as the § without a number, and the § as the title below it.
  it('is one below a centred title too', () => {
    expect(law(centred('Allgemeines', 'erltext'), centred('§ 2', 'erltext'), centred('Begriffe', 'erltext')).map(([id, heading]) => [id, heading])).toEqual([['§1', 'Ziele'], ['§2', 'Begriffe'], ['§3', 'Schluss']])
  })

  it('is none out of turn, nor in a table or a Novelle', () => {
    expect(law(centred('§ 7', 'satz')).map(([id]) => id)).toEqual(['§1', '§3'])
    expect(law(`<table><tr><td>${centred('§ 2', 'tabtext')}</td></tr></table>`).map(([id]) => id)).toEqual(['§1', '§3'])
    const text = read(changes('Erste Gesetz'), abs('1. § 1 lautet:', 'novao1'), head('para', '„§ 1'), abs('Neu.'), centred('§ 2', 'satz'), abs('Neu.“'))
    expect(text.map(([, id]) => id)).toEqual(['Z1'])
    expect(text[0]![3]).toContain('§ 2 Neu.')
  })
})

describe('the Artikel', () => {
  const names = (...xml: string[]) => lgblUnits(`<abschnitt>${xml.join('')}</abschnitt>`).map((u) => u.article)

  it('is the Landesgesetzblatt\'s own under any type of heading (Vorarlberg LGBl. Nr. 45/2018)', () => {
    expect(read(head('art', 'Artikel I'), changes('Erste Gesetz'), abs('1. § 1 entfällt.', 'novao2'), head('g2', 'Artikel II'), changes('Zweite Gesetz'), abs('1. § 2 entfällt.', 'novao2')).map(([a, id]) => [a, id]))
      .toEqual([['Artikel I', 'Z1'], ['Artikel II', 'Z1']])
  })

  it('stays in its instruction where a Novelle quotes it (Tirol LGBl. Nr. 53/2017)', () => {
    const units = read(article('I'), changes('Erste Gesetz'), abs('1. Art. 61 und 62 lauten:', 'novao1'), head('art', '„Artikel 61'), abs('Alt.'), head('art', 'Artikel 62'), abs('Neu.“'), abs('2. § 3 entfällt.', 'novao2'), article('II'), changes('Zweite Gesetz'), abs('1. § 2 entfällt.', 'novao2'))
    expect(units.map(([a, id]) => [a, id])).toEqual([['Artikel I', 'Z1'], ['Artikel I', 'Z2'], ['Artikel II', 'Z1']])
    expect(units[0]![3]).toContain('Artikel 62 Neu.')
  })

  it('goes on after a quotation RIS never closes, where the number does', () => {
    expect(read(article('I'), changes('Erste Gesetz'), abs('1. § 1 lautet: „§ 1. Neu.', 'novao2'), article('II'), changes('Zweite Gesetz'), abs('1. § 2 entfällt.', 'novao2')).map(([a, id]) => [a, id]))
      .toEqual([['Artikel I', 'Z1'], ['Artikel II', 'Z1']])
  })

  it('is not named after its table of contents (Kärnten LGBl. Nr. 40/2026)', () => {
    expect(names(head('art', 'Artikel II<br />Zweites Gesetz'), '<inhaltsvz typ="spalte">Inhaltsverzeichnis</inhaltsvz>', head('para', '§ 1<br />Ziele'), abs('Erstens.'))).toEqual(['Artikel II Zweites Gesetz'])
  })

  it('nor after the division its new law opens with (Kärnten LGBl. Nr. 40/2026, Artikel I)', () => {
    expect(names(head('art', 'Artikel I<br />Erstes Gesetz'), head('g1', '1. Abschnitt<br />Allgemeines'), head('para', '§ 1<br />Ziele'), abs('Erstens.'))).toEqual(['Artikel I Erstes Gesetz'])
  })

  it('nor after a note on it (Salzburg LGBl. Nr. 76/2025)', () => {
    expect(names(head('art', 'Artikel I<br />Erstes Gesetz'), head('para', '(Verfassungsbestimmung)'), head('para', '§ 1<br />Ziele'), abs('Erstens.'))).toEqual(['Artikel I Erstes Gesetz'])
  })
})

describe('a new law', () => {
  it('stays one where a line of its Anlage is typed as an instruction (Salzburg LGBl. Nr. 83/2026)', () => {
    expect(read(enacting, head('para', '§ 1<br />Ziele'), abs('Erstens.'), head('para', '§ 2<br />Schluss'), abs('Zweitens.'), head('anlage', 'Anlage'), abs('1. Der Wert wird gerundet.', 'novao2')).map(([, id]) => id))
      .toEqual(['§1', '§2'])
  })
})

describe('a Verordnung whose § 1 amends another', () => {
  it('opens its instructions behind the clause, and reads its § 2 as the PDF side does', () => {
    const paragraph = head('para', '§ 1<br />Änderung der X-Verordnung')
    const instructions = abs('1. § 3 entfällt.', 'novao1') + abs('2. § 7 entfällt.', 'novao1')
    expect(read(paragraph, abs('Die X-Verordnung, LGBl. Nr. 5/2020, wird wie folgt geändert:'), instructions, head('para', '§ 2'), abs('Diese Verordnung tritt mit 1. Jänner 2027 in Kraft.'))).toEqual([
      [null, '§1', 'Änderung der X-Verordnung', 'Die X-Verordnung, LGBl. Nr. 5/2020, wird wie folgt geändert:'],
      [null, 'Z1', '§ 3 entfällt.', '§ 3 entfällt.'],
      [null, 'Z2', '§ 7 entfällt.', '§ 7 entfällt. § 2 Diese Verordnung tritt mit 1. Jänner 2027 in Kraft.'],
    ])
  })
})

describe('an instruction', () => {
  const novelle = (first: string) => read(changes('Erste Gesetz'), first, abs('„§ 5 Neu“', 'abs'), abs('2. § 6 entfällt.', 'novao2'))

  it.each([
    ['a heading (Burgenland LGBl. Nr. 35/2025)', head('g2', '<n><i>1. Im Inhaltsverzeichnis lautet der Eintrag zu § 5: </i></n>')],
    ['a list of one (Niederösterreich LGBl. Nr. 9/2022)', '<liste><aufzaehlung ebene="1" art="normal"><listelem><symbol stellen="2">1.</symbol>Im Inhaltsverzeichnis lautet der Eintrag zu § 5:</listelem></aufzaehlung></liste>'],
  ])('is one under the type of %s', (_type, first) => {
    expect(novelle(first).map(([, id]) => id)).toEqual(['Z1', 'Z2'])
  })

  it.each([
    ['a sentence (Burgenland LGBl. Nr. 100/2023)', abs('<i>1. In § 5 Abs. 2 wird das Wort </i>„alt“<i> durch das Wort </i>„neu“<i> ersetzt.</i>', 'satz')],
    ['an explanation, its number set apart by a tab (LGBl. Nr. 59/2018)', abs('1.<tab position="53.4" />Im Inhaltsverzeichnis lauten die Eintragungen zu §§ 5 und 6:', 'erltext')],
    ['a heading that says all of it (LGBl. Nr. 56/2018)', head('g2', '<n><i>1. In der Überschrift zu § 5 wird das Zitat</i> „A“ <i>durch das Zitat</i> „B“ <i>ersetzt</i>.</n>')],
  ])('is one under the type of %s', (_type, first) => {
    const units = read(changes('Erste Gesetz'), first, abs('2. § 6 entfällt.', 'novao2'))
    expect(units.map(([, id]) => id)).toEqual(['Z1', 'Z2'])
    expect(units[0]![2]).toMatch(/^(?:In|Im) /)
  })

  it('is none out of turn, however it reads', () => {
    const item = abs('4. In § 9 Abs. 1 wird das Wort „alt“ durch das Wort „neu“ ersetzt.', 'satz')
    expect(read(changes('Erste Gesetz'), abs('1. § 5 lautet:', 'novao1'), abs('„§ 5 Neu:'), item, abs('Ende.“'), abs('2. § 6 entfällt.', 'novao2')).map(([, id]) => id)).toEqual(['Z1', 'Z2'])
  })

  it('keeps the note on a § it quotes, and leaves the one on a division with the division\'s heading (Salzburg LGBl. Nr. 98/2022, Z 84, and 98/2017, Artikel II Z 21)', () => {
    const note = head('para', '(Verfassungsbestimmung)')
    const text = (...above: string[]) => read(changes('Erste Gesetz'), abs('1. § 5 lautet:', 'novao1'), ...above, note, head('para', '§ 5'), abs('Neu.“'))[0]![3]
    expect(text(head('para', '„Wahl'))).toBe('§ 5 lautet: Wahl (Verfassungsbestimmung) § 5 Neu."')
    expect(text(head('g1', '„2. Abschnitt'), head('g2', 'Wahlen'))).toBe('§ 5 lautet: § 5 Neu."')
  })

  it('leaves out a division typed as a §\'s heading, above the § it opens (Salzburg LGBl. Nr. 143/2026, Artikel I Z 1, 33/2019, Artikel X Z 5, and Vorarlberg LGBl. Nr. 29/2025, Z 7)', () => {
    const text = (...above: string[]) => read(changes('Erste Gesetz'), abs('1. § 5 lautet:', 'novao1'), ...above, abs('Neu.“'))[0]![3]
    const own = [head('para', 'Wahl'), head('para', '§ 5')]
    expect(text(head('para', '„IV. Abschnitt'), head('para', 'Von den Wahlen'), head('para', '§ 5'))).toBe('§ 5 lautet: § 5 Neu."')
    expect(text(head('para', '„4b. Abschnitt'), head('para', 'Wahlen'), ...own)).toBe('§ 5 lautet: Wahl § 5 Neu."')
    expect(text(head('para', '„4. Abschnitt<br />Wahlen'), ...own)).toBe('§ 5 lautet: Wahl § 5 Neu."')
    expect(text(head('g2', '„2. Teil'), ...own), 'the title of the § under a division typed as one (Salzburg LGBl. Nr. 130/2025, § 45c)').toBe('§ 5 lautet: Wahl § 5 Neu."')
    expect(read(changes('Erste Gesetz'), abs('1. Im 2. Abschnitt lautet die Überschrift des 1. Teils:', 'novao1'), head('para', '„1. Teil'), head('para', 'Wahlen“'), abs('2. § 6 entfällt.', 'novao2'))[0]![3], 'a heading stated for its own sake (Salzburg LGBl. Nr. 51/2017, Z 4)')
      .toBe('Im 2. Abschnitt lautet die Überschrift des 1. Teils: 1. Teil Wahlen')
  })

  it('keeps the heading it gives a division, which is all it says (Burgenland LGBl. Nr. 23/2022, Z 1 and 20)', () => {
    const units = read(changes('Erste Gesetz'), abs('1. Im Inhaltsverzeichnis lautet die Überschrift zum 1. Abschnitt:', 'novao1'), '<inhaltsvz typ="spalte" halign="c">„Genehmigungsverfahren“</inhaltsvz>',
      abs('2. Die Überschrift zum 1. Abschnitt lautet:', 'novao1'), head('g2', '„Genehmigungsverfahren“'), abs('3. § 6 entfällt.', 'novao2'))
    expect(units.map(([, id, , text]) => [id, text])).toEqual([
      ['Z1', 'Im Inhaltsverzeichnis lautet die Überschrift zum 1. Abschnitt: "Genehmigungsverfahren"'],
      ['Z2', 'Die Überschrift zum 1. Abschnitt lautet: "Genehmigungsverfahren"'],
      ['Z3', '§ 6 entfällt.'],
    ])
  })

  it('keeps the title of the § it quotes, typed as a division (Burgenland LGBl. Nr. 4/2017, Z 6, 63/2018, Artikel 6 Z 1, and 29/2019, Z 41)', () => {
    const text = (...headings: string[]) => read(changes('Erste Gesetz'), abs('1. § 21 lautet:', 'novao1'), ...headings, abs('(1) Neu.“')).map(([, , , body]) => body)[0]
    expect(text(head('art', '„§ 21'), head('art', 'Geschäftsführer'))).toBe('§ 21 lautet: § 21 Geschäftsführer (1) Neu."')
    expect(text(head('art', '„Geschäftsführer'), head('para', '§ 21'))).toBe('§ 21 lautet: Geschäftsführer § 21 (1) Neu."')
    expect(text(head('art', '„2. Abschnitt'), head('art', 'Wahlen'), head('art', '§ 21'))).toBe('§ 21 lautet: § 21 (1) Neu."')
    expect(read(changes('Erste Gesetz'), abs('1. Die Überschrift zu § 27 lautet:', 'novao1'), head('art', '„Schlussüberprüfung“'), abs('2. § 6 entfällt.', 'novao2')).map(([, , , body]) => body)[0]).toBe('Die Überschrift zu § 27 lautet: Schlussüberprüfung')
  })

  it('keeps the heading of the Anlage it writes, and of a § typed as an entry of the Inhaltsverzeichnis (Burgenland LGBl. Nr. 20/2016, Z 70, and 73/2021, Z 54)', () => {
    const text = (...above: string[]) => read(changes('Erste Gesetz'), abs('1. Die Anlage lautet:', 'novao1'), ...above, abs('Im Zuge der Antragstellung ist sie vorzulegen.“'), abs('2. § 6 entfällt.', 'novao2')).map(([, , , body]) => body)[0]
    expect(text(head('anlage', '„Anlage'), head('g1', 'Leitfaden für die Erklärung'))).toBe('Die Anlage lautet: Anlage Leitfaden für die Erklärung Im Zuge der Antragstellung ist sie vorzulegen."')
    // Not quoted, it is the law's own Anlage.
    expect(text(head('anlage', 'Anlage'))).not.toContain('lautet: Anlage')
    const entry = (words: string) => `<inhaltsvz typ="eintrag" halign="c"><b>${words}</b></inhaltsvz>`
    expect(text(abs('„(1) Erstens.'), entry('§ 42b'), entry('Entgelt'))).toBe('Die Anlage lautet: "(1) Erstens. § 42b Entgelt Im Zuge der Antragstellung ist sie vorzulegen."')
    // Three of them are an Inhaltsverzeichnis.
    expect(text(abs('„(1) Erstens.'), entry('§ 42b'), entry('Entgelt'), entry('§ 42c'))).not.toContain('Entgelt')
  })

  it('is not a Ziffer that only ends in a colon (Salzburg LGBl. Nr. 106/2018)', () => {
    const ziffer = '<liste><aufzaehlung ebene="1" art="normal"><listelem><symbol stellen="1">2.</symbol>Im Übrigen können Zuschläge gewährt werden:</listelem></aufzaehlung></liste>'
    expect(read(changes('Erste Gesetz'), abs('1. § 5 lautet:', 'novao1'), abs('„§ 5 Neu.'), ziffer, abs('10 %.“')).map(([, id]) => id)).toEqual(['Z1'])
  })
})

describe('the words', () => {
  it('are the law\'s, not its signature\'s (`lgblSignature.ts`)', () => {
    expect(read(enacting, head('para', '§ 1<br />Ziele'), abs('Erstens.'), abs('Für die Landesregierung:', 'unterschr'), abs('Der Landeshauptmann', 'unterschr'))[0]![3]).toBe('Erstens.')
  })

  it('keep a raised 2 as its sign (`raisedPowers.ts`)', () => {
    expect(read(enacting, head('para', '§ 1<br />Ziele'), abs('Höchstens 30 m<super>2</super>.'))[0]![3]).toBe('Höchstens 30 m².')
  })

  it('keep a formula and a number in one piece where RIS\'s markup cuts them (Burgenland, 27.12.2026)', () => {
    // LGBl. Nr. 70/2021 raises the 2 of „CO2", LGBl. Nr. 95/2019 closes a link inside the year.
    expect(read(enacting, head('para', '§ 1<br />Ziele'), abs('Der CO<super>2</super>- oder O<super>2</super>-Gehalt.'))[0]![3]).toBe('Der CO2- oder O2-Gehalt.')
    expect(read(enacting, head('para', '§ 1<br />Ziele'), abs('<link href="https://www.ris.bka.gv.at/" target="_blank">BGBl. I Nr. 104/201</link>8 gilt.'))[0]![3]).toBe('BGBl. I Nr. 104/2018 gilt.')
  })

  it('keep a formula set as a heading behind the colon that announces it (Burgenland LGBl. Nr. 61/2018, § 2)', () => {
    const formula = (typ: string) => head(typ, '<n>HOG(t) = </n><super>75</super>/<sub>100</sub> <n>x Bemessungsgrundlage</n>')
    const text = (...xml: string[]) => read(enacting, head('para', '§ 1<br />Ziele'), ...xml, abs('Als Bemessungsgrundlage gelten die Einnahmen.', 'satz')).map(([, , , body]) => body)
    expect(text(abs('(1) Die Grenze wird nach folgender Formel errechnet:'), formula('para'))).toEqual(['(1) Die Grenze wird nach folgender Formel errechnet: HOG(t) = 75/100 x Bemessungsgrundlage Als Bemessungsgrundlage gelten die Einnahmen.'])
    // A heading that is none stays one.
    expect(text(abs('(1) Erstens:'), head('para', 'Bemessung'))[0]).not.toContain('Bemessung Als')
  })

  it('closes up a word broken over two lines of a table cell, and leaves „und" behind a hyphen', () => {
    // A cell's lines, set left or centred (`tabtextz`, LGBl. Nr. 92/2020 and 35/2025).
    for (const typ of ['tabtext', 'tabtextz']) {
      const cell = (...lines: string[]) => `<table><tr><td>${lines.map((l) => abs(l, typ)).join('')}</td></tr></table>`
      expect(read(changes('Erste Gesetz'), abs('1. § 5 lautet:', 'novao1'), cell('„Entlohnungs-', 'stufe'), cell('Verwendungs-', 'und Funktionsgruppe“'))[0]![3])
        .toBe('§ 5 lautet: "Entlohnungsstufe Verwendungs- und Funktionsgruppe"')
    }
  })
})

describe('an Artikel whose heading RIS sets unlike the others', () => {
  const first = article('I', 'Änderung des Ersten Gesetzes') + changes('Erste Gesetz') + abs('1. § 1 entfällt.', 'novao1')

  it('opens its law where its numeral is typed with a small L (Oberösterreich LGBl. Nr. 92/2018)', () => {
    const units = read(first, article('lI', 'Änderung des Zweiten Gesetzes'), changes('Zweite Gesetz'), abs('1. § 5 entfällt.', 'novao1'))
    expect(units.map(([number, id]) => [number, id])).toEqual([['Artikel I', 'Z1'], ['Artikel II', 'Z1']])
  })

  it('opens it where the heading is typed as one of an Inhaltsverzeichnis, above its clause (Oberösterreich LGBl. Nr. 55/2018)', () => {
    const contents = (number: string) => `<inhaltsvz typ="ueberschrift" ct="text" halign="c">Artikel ${number}<br />Änderung des Zweiten Gesetzes</inhaltsvz>`
    const units = read(first, contents('II'), changes('Zweite Gesetz').replace('promkleinlsatz', 'abs'), abs('1. § 5 entfällt.', 'novao1'))
    expect(units.map(([number, id]) => [number, id])).toEqual([['Artikel I', 'Z1'], ['Artikel II Änderung des Zweiten Gesetzes', 'Z1']])
    // An entry of the package's own contents stands above no clause.
    expect(read(contents('I'), contents('II'), first).map(([number, id]) => [number, id])).toEqual([['Artikel I', 'Z1']])
  })
})

describe('an instruction\'s number', () => {
  it('is none where a quoted list counts its items from 1 again (Oberösterreich LGBl. Nr. 113/2019, § 62a)', () => {
    const units = read(changes('Erste Gesetz'), abs('1. § 1 entfällt.', 'novao1'), abs('2. Nach § 62 wird folgender § 62a eingefügt:', 'novao1'), abs('„(1) Zuständig ist sie für:'),
      abs('1. die Zuweisung von Mitteln,', 'novao1'), abs('2. die Erstellung von Berichten.“', 'novao1'), abs('3. § 63 entfällt.', 'novao1'))
    expect(units.map(([, id]) => id)).toEqual(['Z1', 'Z2', 'Z3'])
    expect(units[1]![3]).toContain('1. die Zuweisung von Mitteln, 2. die Erstellung von Berichten.')
  })
})
