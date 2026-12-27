import { describe, expect, it } from 'vitest'
import { exactPlaceOf, isAboutContents, placePutIn, placesNamed, putsInParagraph } from '../server/utils/diff/instructionPlace'

/** Two instructions about the same place, and two about another, each as a text of the stored Novellen says it. */
const same = (a: string, b: string) => {
  expect(exactPlaceOf(a)).not.toBeNull()
  expect(exactPlaceOf(a)).toBe(exactPlaceOf(b))
}
const apart = (a: string, b: string) => {
  expect(exactPlaceOf(a)).not.toBeNull()
  expect(exactPlaceOf(b)).not.toBeNull()
  expect(exactPlaceOf(a)).not.toBe(exactPlaceOf(b))
}

describe('exactPlaceOf', () => {
  it('is the same for a place in every form an instruction names it in', () => {
    same('In § 40 Abs. 9 entfällt der zweite Satz.', '§ 40 Abs. 9 lautet: "(9) Neu."')
    same('In § 16a Abs. 6 lautet der Einleitungsteil: "Näheres …"', 'In § 16a Abs. 6 wird im Einleitungsteil jeweils das Wort "Verwenden" ersetzt.')
    same('Im § 75 Abs 1 lautet der Einleitungssatz: "A"', 'Im § 75 Abs. 1 wird angefügt: "B"')
    same('In § 36 Abs. 3 1. Satz wird "a" durch "b" ersetzt.', '§ 36 Abs. 3 erster Satz lautet: "A."')
    same('In § 90 Abs. 1 und 2 entfällt der letzte Absatz.', 'In § 90 Abs. 1 und 2 entfallen jeweils die letzten zwei Sätze.')
    same('(Verfassungsbestimmung) § 7 Abs. 2 entfällt.', '§ 7 Abs. 2 lautet: "A"')
  })

  it('tells the address down to its last part', () => {
    apart('§ 40 Abs. 9 entfällt.', '§ 40 Abs. 9 Z 1 entfällt.')
    apart('§ 40 Abs. 9 entfällt.', '§ 40 Abs. 9 und 10 entfallen.')
    apart('§ 40 Abs. 9 entfällt.', '§ 40a Abs. 9 entfällt.')
    apart('In § 57a Abs. 4 erster Satz entfällt "a".', 'In § 57a Abs. 4 zweiter Satz entfällt "a".')
  })

  it('reads every place of an enumeration', () => {
    apart('§ 40 Abs. 9 dritter und vierter Satz lauten: "A"', '§ 40 Abs. 9 vierter Satz lautet: "A"')
    same('In § 40 Abs. 9 2. und 3. Satz wird "a" durch "b" ersetzt.', '§ 40 Abs. 9 zweiter und dritter Satz lauten: "A"')
    apart('§ 5 Z. 3 lautet: "A"', '§ 5 Z. 4 lautet: "A"')
    same('§ 5 Z. 3 lautet: "A"', '§ 5 Z 3 entfällt.')
    // 207/ME XXVII, Z 14: the second place has its own „in".
    apart('In § 365a Abs. 1 Z 13 sowie in § 365b Abs. 1 Z 10 entfällt jeweils der Beistrich.', '§ 365a Abs. 1 Z 13 lautet: "A"')
  })

  it('reads the place where something that is none stands right behind it', () => {
    // 202/ME XXVII, Z 7; Burgenland's Höchsttarife for the Rauchfangkehrergewerbe.
    same('In § 15 entfällt Abs. 2 und die Absatzbezeichnung "(1)".', '§ 15 Abs. 2 entfällt.')
    same('Die Anlage, in der Fassung der Verordnung LGBl. Nr. 28/2014, wird durch die Anlage zur vorliegenden Verordnung ersetzt.', 'Die Anlage lautet: "A"')
  })

  it.each([
    'Die Anlagen A und B lauten: "A"',
    'Die Anlagen II bis IV entfallen.',
  ])('has no place where the enumeration goes on with something it does not read: %s', (line) => {
    expect(exactPlaceOf(line)).toBeNull()
  })

  it('tells the place from its neighbour, its Überschrift and its Schlussteil', () => {
    apart('Nach § 13 wird folgende Bestimmung eingefügt: "A"', '§ 13 lautet: "A"')
    apart('Die Überschrift zu § 13 lautet: "A"', '§ 13 lautet: "A"')
    apart('Im Schlussteil des § 14 Abs. 1 wird "a" durch "b" ersetzt.', 'In § 14 Abs. 1 wird "a" durch "b" ersetzt.')
    same('In der Überschrift zu § 13 wird "a" durch "b" ersetzt.', 'In § 13 entfällt in der Überschrift "a".')
  })

  it('takes a heading put in behind a § for nothing of that § (2/ME XXVII, Z 12)', () => {
    same('Nach § 27 wird folgende Abschnittsüberschrift eingefügt:', 'Nach § 27 werden folgende Bezeichnung und folgende Überschrift eingefügt:')
    // 279/ME XXVII puts a heading in before § 3j and four §§ behind it.
    apart('Vor § 3j wird folgende Überschrift eingefügt:', 'Nach § 3j werden folgende §§ 3k bis 3n samt Überschriften eingefügt: "A"')
  })

  it.each([
    ['Nach § 13 wird folgender § 13a samt Überschrift eingefügt: "A"', '§ 13a lautet: "A"'],
    ['Nach der Überschrift zum 2. Abschnitt wird folgender § 34a samt Überschrift eingefügt: "A"', '§ 34a lautet: "A"'],
    // Burgenland LGBl. Nr. 5/2019: only one of the two tells what becomes of the full stop before it.
    ['Dem § 2 wird folgende Ziffer 11 angefügt: "11. A"', '§ 2 Z 11 lautet: "11. A"'],
    ['In § 2 Z 10 wird der Punkt durch einen Strichpunkt ersetzt und folgende Z 11 angefügt: "11. A"', '§ 2 Z 11 lautet: "11. A"'],
    ['Nach der Anlage 1 wird die Anlage 2 angefügt.', 'Die Anlage 2 lautet: "A"'],
  ])('takes what an instruction puts in for a place of its own: %s', (putIn, there) => {
    expect(placePutIn(putIn)).toBe(exactPlaceOf(there))
  })

  it.each(['In § 98 Abs. 1 wird folgender letzter Satz angefügt: "A"', 'In § 5 wird Abs. 3 durch folgende Abs. 3 und 4 ersetzt: "A"', '§ 13 entfällt.', 'Dem § 1 wird folgendes Inhaltsverzeichnis vorangestellt: "§ 5 A"'])('knows of nothing put in where nothing gets a number: %s', (line) => {
    expect(placePutIn(line)).toBeNull()
  })

  it('reads on where the document leaves out a blank or puts one in', () => {
    same('Dem§ 19 Abs. 2 wird folgender Satz angefügt: "A"', '§ 19 Abs. 2 lautet: "A"')
    same('In § 24 f Abs. 13 werden im zweiten Satz Worte eingefügt.', '§ 24f Abs. 13 entfällt.')
    // 148/ME XXVII, Z 15 and 16 of the Vorlage.
    same('In der Überschrift zu§ 88 entfällt die Wortfolge "a".', 'Die Überschrift zu § 88 lautet: "A"')
    same('In § 88 Abs. 1entfällt die Wortgruppe "a".', '§ 88 Abs. 1 lautet: "A"')
  })

  it('takes the § a word swap names for no place of the instruction, with its quotes or without', () => {
    same('Im § 44 wird der Ausdruck §§ 40 bis 42 durch den Ausdruck §§ 39 und 40 ersetzt.', '§ 44 lautet: "A"')
  })

  it('reads on behind a bare §, which is no close address, and not into its quotes', () => {
    apart('In § 18 wird in der Überschrift "a" durch "b" ersetzt.', 'In § 18 werden nach Abs. 4 folgende Abs. 5 und 6 angefügt: "A"')
    same('In § 18 wird die Wortfolge "gemäß Abs. 3" durch "nach Abs. 4" ersetzt.', '§ 18 lautet: "A"')
  })

  it('takes an entry of the Inhaltsverzeichnis for itself (Burgenland LGBl. Nr. 32/2017 Z 1)', () => {
    same('Im Inhaltsverzeichnis wird nach der Zeile "§ 71. Strafbestimmungen" die Zeile "§ 71a. Neu" eingefügt.', 'Im Inhaltsverzeichnis wird nach dem Eintrag zu § 71 folgender Eintrag eingefügt: "§ 71a. Neu"')
    same(
      'Nach dem Eintrag im Inhaltsverzeichnis zu § 157j werden die Einträge "§ 157k" eingefügt.',
      'Im Inhaltsverzeichnis werden nach dem Eintrag zu § 157j folgende Einträge eingefügt: "§ 157k"',
    )
    apart('Im Inhaltsverzeichnis lautet der Eintrag zu § 5: "A"', 'Im Inhaltsverzeichnis lautet der Eintrag zu § 6: "A"')
    apart('Im Inhaltsverzeichnis lautet der Eintrag zu § 5: "A"', '§ 5 lautet: "A"')
    expect(exactPlaceOf('Im Inhaltsverzeichnis wird die Wortfolge "a" eingefügt.')).toBeNull()
  })

  it('tells one Anlage from another, and its parts', () => {
    apart('In der Anlage 1 lautet Z 3: "A"', 'In der Anlage 1 lautet Z 4: "A"')
    apart('Die Anlage 1 lautet: "A"', 'Die Anlage 2 lautet: "A"')
    same('In der Anlage 1 wird "a" durch "b" ersetzt.', 'Die Anlage 1 lautet: "A"')
  })

  it('has no place for an instruction that names none it reads', () => {
    expect(exactPlaceOf('Der Titel lautet: "A"')).toBeNull()
    expect(exactPlaceOf('')).toBeNull()
    expect(exactPlaceOf(null)).toBeNull()
  })
})

const places = (line: string) => [...placesNamed(line).places]

describe('the places an instruction names', () => {
  it.each([
    ['§ 13 Abs. 2 entfällt.', ['§ 13 Abs 2']],
    ['In § 2 Abs. 3, 4 Z 1, Abs. 5 Z 1, § 12 Abs. 1 Z 1, 2 und § 16 Abs. 3 wird jeweils das Wort ersetzt.', ['§ 2 Abs 3', '§ 2 Abs 4 Z 1', '§ 2 Abs 5 Z 1', '§ 12 Abs 1 Z 1', '§ 12 Abs 1 Z 2', '§ 16 Abs 3']],
    ['§§ 7, 8a bis 8b und 10 bis 12 entfallen.', ['§ 7', '§ 8a', '§ 8b', '§ 10', '§ 11', '§ 12']],
    ['In § 6 Abs. 1 werden in Z 4 das Wort und in Z 5 der Punkt ersetzt', ['§ 6 Abs 1', '§ 6 Abs 1 Z 4', '§ 6 Abs 1 Z 5']],
    ['In § 17 Abs. 2 erster Satz und im zweiten Satz', ['§ 17 Abs 2 Satz 1', '§ 17 Abs 2 Satz 2']],
    ['§ 5 Abs. 1 lit. a und c entfallen.', ['§ 5 Abs 1 lit a', '§ 5 Abs 1 lit c']],
    ['Die Anlagen 1 und 3 in der Fassung des Gesetzes LGBl. Nr. 40/2018 werden ersetzt.', ['Anlage 1', 'Anlage 3']],
    // A place in brackets is where a word stands, not where the next one is.
    ['In § 17 Abs. 2 erster Satz wird nach dem Wort sind (§ 21 Abs. 1 Z 3) ein Beistrich und im zweiten Satz', ['§ 17 Abs 2 Satz 1', '§ 17 Abs 2 Satz 2']],
    // No place: a Fundstelle, an amount, the „und" a word swap quotes.
    ['In § 4 wird das Zitat BGBl. I Nr. 5/2020 durch 7 Euro und das Wort und ersetzt', ['§ 4']],
  ])('%s', (line, expected) => {
    expect(places(line)).toEqual(expected)
  })

  it.each([
    ['§ 13 Abs. 2 entfällt.', ['§ 13 Abs 2']],
    ['§§ 5 und 6 entfallen.', ['§ 5', '§ 6']],
    ['In § 3 entfallen die Abs. 3 bis 5 und lautet Abs. 2', ['§ 3 Abs 3', '§ 3 Abs 4', '§ 3 Abs 5']],
    ['In § 13 Abs. 1 entfällt die Wortfolge und § 14 lautet', []],
  ])('knows those it strikes whole: %s', (line, struck) => {
    expect([...placesNamed(line).struck]).toEqual(struck)
  })

  it('makes no list of a range no instruction can mean, as where a date is glued to the number', () => {
    expect(places('§ 5 Abs. 1 bis 20231231 entfallen.')).toEqual(['§ 5 Abs 1', '§ 5 Abs 20231231'])
  })

  it('leaves the line without them', () => {
    expect(placesNamed('In § 2 Abs. 3, 4 Z 1 und § 12 wird das Wort ersetzt.').rest.replace(/\s+/g, ' ')).toBe('In wird das Wort ersetzt.')
  })
})

describe('putsInParagraph', () => {
  it('knows a whole § put in from a part of one', () => {
    expect(putsInParagraph('Nach § 13 wird folgender § 13a samt Überschrift eingefügt: "A"')).toBe(true)
    expect(putsInParagraph('Dem § 5 wird folgender Abs. 3 angefügt: "A"')).toBe(false)
    expect(putsInParagraph('In § 5 Abs. 3 wird nach Z 2 folgende Z 2a eingefügt: "A"')).toBe(false)
  })
})

describe('isAboutContents', () => {
  it('knows the Inhaltsverzeichnis in every order of the words, and a § from its entry', () => {
    expect(isAboutContents('Im Inhaltsverzeichnis lautet der Eintrag zu § 5:')).toBe(true)
    expect(isAboutContents('Der Eintrag im Inhaltsverzeichnis zu § 28 lautet:')).toBe(true)
    // Burgenland LGBl. Nr. 32/2017, Z 1 of the draft.
    expect(isAboutContents('Nach dem Eintrag im Inhaltsverzeichnis zu § 157j werden die Einträge')).toBe(true)
    expect(isAboutContents('In § 5 Abs. 1 wird nach dem Wort „Inhaltsverzeichnis“ das Wort')).toBe(false)
  })
})
