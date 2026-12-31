import { describe, expect, it } from 'vitest'
import { decidingDifferences } from '../server/utils/annex/decidingWords'

/** The figures and negations of a left column against the law in force: every case from an annex that was read (31.12.2026). */
describe('decidingDifferences: what a left column prints otherwise', () => {
  const differs = (rows: string | string[], standing: string) => decidingDifferences(Array.isArray(rows) ? rows : [rows], standing)

  it('names another figure, with both wordings', () => {
    // GrEStG 1987 § 7
    const law = 'Übersteigt der Wert 400 000 Euro, beträgt die Steuer um 2,5% mehr, höchstens jedoch die Hälfte des Unterschiedsbetrages.'
    expect(differs(law.replace('2,5%', '3,5%'), law)).toEqual([{ word: '2,5%', printed: 'Steuer um 3,5%', standing: 'Steuer um 2,5%' }])
    expect(differs(law, law)).toEqual([])
  })

  it('names another cited Absatz from the citation\'s start', () => {
    // BVergGKonz 2018 § 100
    const law = 'Der Auftraggeber hat die Unterlagen gemäß § 36 Abs. 3 unverzüglich und in elektronischer Form zu übermitteln.'
    expect(differs(law.replace('Abs. 3', 'Abs. 4'), law)).toEqual([{ word: '3', printed: 'gemäß § 36 Abs. 4', standing: 'gemäß § 36 Abs. 3' }])
  })

  it('names two figures side by side, each', () => {
    // BAO § 227: § 99 Abs. 3 for § 98 Abs. 2
    const law = 'Die Mahnung ist auf elektronischem Wege (§ 98 Abs. 2) zuzustellen, sofern der Empfänger zugestimmt hat.'
    expect(differs(law.replace('§ 98 Abs. 2', '§ 99 Abs. 3'), law).map((d) => d.word)).toEqual(['98', '2'])
  })

  it('names a negation that is missing, in the sentence or as its last word', () => {
    const law = 'Die Befugnisse der Behörde erstrecken sich auf diese Räume nicht. Dies gilt für alle Betriebe, die keine eigenen Räume haben.'
    expect(differs(law.replace('Räume nicht.', 'Räume.'), law)).toEqual([{ word: 'nicht', printed: null, standing: 'diese Räume nicht. Dies' }])
    const mid = 'Der Antrag ist abzuweisen, wenn die Voraussetzungen nicht vorliegen und keine Verbesserung erfolgt.'
    expect(differs(mid.replace('nicht ', ''), mid)).toEqual([{ word: 'nicht', printed: null, standing: 'die Voraussetzungen nicht vorliegen' }])
  })

  it('names a negation the law does not have, and „keine" for „eine"', () => {
    const law = 'Der Antrag ist abzuweisen, wenn die Voraussetzungen vorliegen und eine Verbesserung bereits erfolgt ist.'
    expect(differs(law.replace('vorliegen', 'nicht vorliegen'), law)).toEqual([{ word: 'nicht', printed: 'die Voraussetzungen nicht vorliegen', standing: null }])
    expect(differs(law.replace('und eine', 'und keine'), law)).toEqual([{ word: 'eine', printed: 'vorliegen und keine', standing: 'vorliegen und eine' }])
  })

  it('names a negation more or less as the first word of a row', () => {
    const law = '(1) Die Gemeinde fördert den Bau. Kein Anspruch auf Förderung besteht für Bauwerke im Grünland. (2) Eine Förderung erhalten Gemeinden mit eigener Bauordnung.'
    expect(differs(['Die Gemeinde fördert den Bau.', 'Anspruch auf Förderung besteht für Bauwerke im Grünland.'], law)).toEqual([{ word: 'Kein', printed: null, standing: 'den Bau. Kein Anspruch' }])
    const without = law.replace('Kein Anspruch', 'Anspruch')
    expect(differs(['Die Gemeinde fördert den Bau.', 'Kein Anspruch auf Förderung besteht für Bauwerke im Grünland.'], without)).toEqual([{ word: 'Kein', printed: 'Kein Anspruch', standing: null }])
    // The row above it left out, or the sentence begun there: nothing says the word is missing.
    expect(differs('Auf Förderung besteht für Bauwerke im Grünland.', law)).toEqual([])
  })

  it('names a figure that is missing or more in a citation', () => {
    // KartG 2005 § 9 and StbG 1985 § 10
    const law = 'Die Bestimmungen über Zusammenschlüsse sind auf Medienzusammenschlüsse (§ 8) sinngemäß anzuwenden, soweit nichts anderes bestimmt ist.'
    expect(differs(law.replace(' (§ 8)', ''), law)).toEqual([{ word: '8', printed: null, standing: 'auf Medienzusammenschlüsse (§ 8) sinngemäß' }])
    const cited = 'Von der Voraussetzung ist abzusehen bei einem Verlust gemäß § 53 Abs. 2 Z 2, sofern der Betroffene davon wusste.'
    expect(differs(cited.replace('Z 2,', 'Z 2, 5,'), cited)).toEqual([{ word: '5', printed: 'gemäß § 53 Abs. 2 Z 2, 5, sofern', standing: null }])
  })

  it('sees the ends of a row and the words beside an omission', () => {
    const law = 'Wer dagegen verstößt, begeht eine Verwaltungsübertretung und ist mit Geldstrafe bis zu 15 000 Euro zu bestrafen. Der Versuch ist strafbar.'
    expect(differs('… begeht eine Verwaltungsübertretung und ist mit Geldstrafe bis zu 50 000 Euro … Der Versuch ist strafbar.', law)[0]?.printed).toBe('bis zu 50 000')
  })
})

describe('decidingDifferences: what is no difference', () => {
  it('a unit\'s designation, which RIS keeps beside the text', () => {
    const law = 'Der Beirat besteht aus: zwei Vertretern des Bundes, drei Vertretern der Länder, einer Vertreterin der Wissenschaft.'
    expect(decidingDifferences(['§ 26. (1) Der Beirat besteht aus:', '1. zwei Vertretern des Bundes,', '2. drei Vertretern der Länder,', '2a. einer Vertreterin der Wissenschaft.'], law)).toEqual([])
    expect(decidingDifferences(['§ 26. (1) Der Beirat besteht aus: 1. zwei Vertretern des Bundes, 2. drei Vertretern der Länder, 3. einer Vertreterin der Wissenschaft.'], law)).toEqual([])
  })

  it('the thousands\' blank or dot, „m²", a soft hyphen, the two μ', () => {
    const law = 'Die Fläche darf 1 000 m² nicht überschreiten, und der Gehalt darf höchstens 50 µg je Liter betragen.'
    expect(decidingDifferences(['Die Flä\u00adche darf 1.000 m2 nicht überschreiten, und der Gehalt darf höchstens 50 μg je Liter betragen.'], law)).toEqual([])
  })

  it('a designation set with a blank, and a word parted at a line\'s end', () => {
    // Stmk. Dienstrecht § 168 „(2 a)"; Oö. Landesverwaltungsgerichtsgesetz § 4 „Pensions-gesetzes 2006"
    const law = 'Die Grundvergütung gebührt nach § 9 des Pensionsgesetzes 2006. Für die Zeit der Freistellung ruht sie zur Hälfte.'
    const printed = '(2) Die Grundvergütung gebührt nach § 9 des Pensions-gesetzes 2006. (2 a) Für die Zeit der Freistellung ruht sie zur Hälfte.'
    expect(decidingDifferences([printed], law)).toEqual([])
    expect(decidingDifferences([printed.replace('2006', '2016')], law).map((d) => d.word)).toEqual(['2006'])
  })

  it('text the column leaves out, and a sentence that goes on in the next row', () => {
    // Tilgungsgesetz 1972 § 6: Z 1 and 2 are left out; ÄrzteG 1998 § 59: „keine" opens the next row.
    expect(decidingDifferences(['(2) Die Beschränkung tritt sofort mit Rechtskraft des Urteils ein, wenn', '1. und 2. …'], 'Die Beschränkung tritt sofort mit Rechtskraft des Urteils ein, wenn keine strengere Strafe verhängt worden ist.')).toEqual([])
    expect(decidingDifferences(['Studienaufenthalte in begründeten Ausnahmefällen von maximal zwei Jahren,', 'keine Einstellung der Berufsausübung darstellen.'], 'Studienaufenthalte in begründeten Ausnahmefällen von maximal zwei Jahren, keine Einstellung der Berufsausübung darstellen.')).toEqual([])
  })

  it('RIS\'s own notes and a letter slipped before a year', () => {
    const law = 'Zuwiderhandlungen gegen die Richtlinie 2011/61/EU über die Verwalter alternativer Investmentfonds sind zu ahnden.'
    expect(decidingDifferences([law.replace('2011', 's2011')], law)).toEqual([])
    expect(decidingDifferences([`${law} (Anm.: Abs. 2 aufgehoben durch BGBl. I Nr. 44/2018)`], law)).toEqual([])
  })

  it('a text the law does not have at all: that is for the share of its words', () => {
    expect(decidingDifferences(['Der Bundesminister hat bis 31. Dezember 2027 nicht mehr als zwölf Berichte vorzulegen.'], 'Die Landesregierung entscheidet über Anträge binnen sechs Wochen.')).toEqual([])
  })

  it('a table\'s cells in another order', () => {
    const law = 'Gebühr je Stück für Kategorie A 12 Euro Gebühr je Stück für Kategorie B 15 Euro Gebühr je Stück für Kategorie C 18 Euro'
    expect(decidingDifferences(['Gebühr je Stück für Kategorie C 18 Euro', 'Gebühr je Stück für Kategorie A 12 Euro', 'Gebühr je Stück für Kategorie B 15 Euro'], law)).toEqual([])
  })
})
