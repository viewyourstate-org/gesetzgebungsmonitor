import { describe, expect, it } from 'vitest'
import { parseLandExplanations } from '../server/utils/laender/landExplanations'
import { explainedParagraphs } from '../server/utils/laender/landExplanationsRead'
import type { LawUnit } from '../server/utils/lawtext/lawUnits'

const unit = (articleNumber: string | null, id: string, heading: string): LawUnit => ({ article: null, articleNumber, id, heading, quotedHeadings: [], text: '', blocks: [], stammnorm: null })

/*
 * A package's Erläuterungen head each law once — „Zu Artikel II" — and its
 * entries by Ziffer alone below it („Zu Z 1:"). Read from the entry's own
 * heading only, the Ziffer stood under no Artikel, was looked up in
 * Artikel I, and Artikel II's passage stood at Artikel I's § (20.11.2026).
 */
describe('a bare „Zu Z n:" stands under the Artikel heading above it', () => {
  const pages = [[
    'Erläuterungen',
    '1. Allgemeines:',
    'Die Novelle ändert zwei Gesetze.',
    '2. Zu den einzelnen Bestimmungen:',
    'Zu Artikel I',
    'Zu Z 1:',
    'Text eins zu Artikel I.',
    'Zu Artikel II',
    'Zu Z 1:',
    'Text zwei zu Artikel II.',
  ].join('\n')]
  const units = [unit('Artikel I', 'Z1', '§ 3 Abs 1 lautet:'), unit('Artikel II', 'Z1', '§ 7 lautet:')]

  it('carries the Artikel to the entries below it', () => {
    const parse = parseLandExplanations(pages)!
    expect(parse.particular.map((e) => [e.heading, e.article])).toEqual([
      ['Zu Artikel I', 'I'],
      ['Zu Z 1:', 'I'],
      ['Zu Artikel II', 'II'],
      ['Zu Z 1:', 'II'],
    ])
  })

  it('looks the Ziffer up in that Artikel', () => {
    const parse = parseLandExplanations(pages)!
    expect(explainedParagraphs(parse, units, '').map((e) => [e.heading, e.paras])).toEqual([
      ['Zu Artikel I', []],
      ['Zu Z 1:', ['3']],
      ['Zu Artikel II', []],
      ['Zu Z 1:', ['7']],
    ])
  })

  // Salzburg 32374, 35597, 32573: another act's Artikel, and one entry for several.
  it('takes no cited Artikel for the package\'s, and no Artikel from a heading over several', () => {
    const parse = parseLandExplanations([[
      'Erläuterungen',
      '1. Allgemeines:',
      'Die Novelle ändert zwei Gesetze.',
      '2. Zu den einzelnen Bestimmungen:',
      'Zu Art 1 (Landes-Verfassungsgesetz 1999):',
      'Text.',
      'Zu Art 28 Abs 3a:',
      'Text.',
      'Zu Z 2:',
      'Text.',
      'Zu Art 1 und Art 2 Z 2 (§ 1):',
      'Text.',
      'Zu Z 3:',
      'Text.',
      'Zu Art 2 Z 4 (§ 3):',
      'Text.',
      'Zu Art 7 bis 17:',
      'Text.',
      'Zu Art 3 Z 1:',
      'Text.',
      // A bracket left open runs on into prose and the next line (Burgenland): no Artikel of the address.
      'Zu Z 6 (§ 21 Abs. 3 Diese Bestimmung regelt das Inkrafttreten. Artikel 26 Änderung des Xgesetzes',
      'Text.',
    ].join('\n')])!
    expect(parse.particular.map((e) => e.article)).toEqual(['1', '1', '1', null, null, '2', null, '3', '3'])
  })

  it('resolves no Ziffer whose Artikel is unknown where the draft numbers Ziffern in several', () => {
    const parse = { general: [], labelled: true, particular: [{ article: null, paras: [], heading: 'Zu Z 1:', text: ['Ohne Artikel.'] }] }
    expect(explainedParagraphs(parse, units, '')[0]!.paras).toEqual([])
    // One Artikel with Ziffern — the Novelle and its Inkrafttreten: the Ziffer is that Artikel's.
    expect(explainedParagraphs(parse, [units[0]!, unit('Artikel II', '§1', '§ 1')], '')[0]!.paras).toEqual(['3'])
  })

  // Oberösterreich 16119: „Das Inhaltsverzeichnis ist anzupassen" stood at § 44, whose line the new one goes behind; a Burgenland draft's reasons for §§ 3a and 3b stood at § 3.
  it('gives an instruction to the §§ it changes, not to one it names for the place', () => {
    const headings: [string, string[]][] = [
      ['Im Inhaltsverzeichnis wird nach der Eintragung zu § 44 folgende Eintragung eingefügt', []],
      ['Nach § 44 wird folgender § 44a eingefügt', ['44a']],
      ['§§ 3, 4 und 5 Abs. 1 entfallen.', ['3', '4', '5']],
      ['Dem § 5 wird folgender Abs. 3 angefügt', ['5']],
      // The heading of a unit is cut short, here in a quote of another law.
      ['In § 3 wird das Zitat "§ 53a Raumplanungsgesetz" durch das Zitat "§ 22d …', ['3']],
    ]
    const parse = { general: [], labelled: true, particular: headings.map((_, i) => ({ article: null, paras: [], heading: `Zu Z ${i + 1}:`, text: ['Text.'] })) }
    const own = headings.map(([heading], i) => unit(null, `Z${i + 1}`, heading))
    expect(explainedParagraphs(parse, own, '').map((e) => e.paras)).toEqual(headings.map(([, paras]) => paras))
  })
})

/*
 * Many packages head a law without „Zu": „Artikel 2" over „Änderung des
 * Steiermärkischen Baugesetzes", „Art 37 (Salzburger Teilhabegesetz):",
 * „Artikel V" (Burgenland). Not read as a heading, what followed stood under
 * the law before: Salzburg's 32374 explained the Teilhabegesetz under the
 * Pflanzenschutzmittelgesetz.
 */
describe('a law headed without „Zu" heads the entries below it', () => {
  const entriesOf = (...lines: string[]) =>
    parseLandExplanations([['Erläuterungen', '1. Allgemeines:', 'Die Novelle ändert mehrere Gesetze.', '2. Zu den einzelnen Bestimmungen:', ...lines].join('\n')])!
      .particular.map((e) => [e.heading, e.article, e.text.join(' ')])

  it('takes „Artikel 2" over the name of its law, and no Ziffer below it for one of the § above', () => {
    expect(entriesOf('Artikel 1', 'Steiermärkisches Energieeffizienzgesetz', 'Zu § 18:', 'Text eins.', 'Artikel 2', 'Änderung des Steiermärkischen Baugesetzes', 'Zu Z 1:', 'Text zwei.')).toEqual([
      ['Artikel 1', '1', 'Steiermärkisches Energieeffizienzgesetz'],
      ['Zu § 18:', '1', 'Text eins.'],
      ['Artikel 2', '2', 'Änderung des Steiermärkischen Baugesetzes'],
      ['Zu Z 1:', '2', 'Text zwei.'],
    ])
  })

  it('takes „Artikel V" right over its first entry, and an Artikel that names its law in the line', () => {
    expect(entriesOf('Artikel I - Änderung des Landesbedienstetengesetzes 2020', 'Zu Z 1 (§ 4):', 'Text eins.', 'Artikel V', 'Zu Z 1 (§ 10 Abs. 1):', 'Text zwei.', 'Art 37 (Salzburger Teilhabegesetz):', 'Text drei.').map((e) => e[1])).toEqual(['I', 'I', 'V', 'V', '37'])
  })

  it('takes no Artikel a sentence cites at the start of a line, and none beside a heading over several laws', () => {
    expect(entriesOf('Zu § 3:', 'Das entspricht der Regelung in', 'Artikel 2', 'Änderung des Baugesetzes vorbehalten.', 'Zu § 4:', 'Text.').map((e) => e[0])).toEqual(['Zu § 3:', 'Zu § 4:'])
    // Kärnten: the law after a heading over two would be taken for the law before it.
    expect(entriesOf('Artikel V (Änderung des Jagdgesetzes), Artikel', 'XIII (Änderung des Fischereigesetzes)', 'Zu Z 1 (§ 3):', 'Text eins.', 'Artikel VI (Änderung des Grundversorgungsgesetzes)', 'Zu Z 1 (§ 2):', 'Text zwei.').map((e) => e[1])).toEqual([null, null])
  })
})

/*
 * Which law an Artikel is, from the draft's own Artikel headings, never by
 * its place in the title (20.11.2026): the title's list of amended laws
 * leaves out a law the draft enacts, so Artikel II stood for the third law
 * of „… X erlassen und Y und Z geändert …", and with one amended law every
 * Artikel was that law — Kärnten 79014's two new Abgabengesetze in
 * Artikel I and II explained the Motorbootabgabegesetz's §§ 1 to 14.
 */
describe('an entry\'s law is the one its Artikel amends in the draft', () => {
  const entry = (heading: string, article: string | null, paras: string[]) => ({ article, paras, heading, text: ['Text.'] })
  const PACKAGE = 'Gesetz, mit dem das Salzburger Xgesetz erlassen und das Salzburger Ygesetz und das Salzburger Zgesetz geändert werden'
  const ONE_AMENDED = 'Gesetz, mit dem das Salzburger Xgesetz erlassen und das Salzburger Ygesetz geändert wird'
  const parse = {
    general: [],
    labelled: true,
    particular: [entry('Zu Art. I § 3:', 'I', ['3']), entry('Zu Art. II Z 1 (§ 7):', 'II', ['7']), entry('Zu Art. III Z 1 (§ 2):', 'III', ['2'])],
  }

  it('maps a package\'s Artikel by the law each one opens', () => {
    const text = [
      'Artikel I', 'Salzburger Xgesetz', '§ 3', 'Text.',
      'Artikel II', 'Das Salzburger Ygesetz, LGBl Nr 1/2000, zuletzt geändert durch das Gesetz LGBl Nr 2/2020, wird geändert wie folgt:', '1. § 7 lautet:',
      'Artikel III', 'Das Salzburger Zgesetz, LGBl Nr 3/2001, wird geändert wie folgt:', '1. § 2 lautet:',
    ].join('\n')
    const units = [unit('Artikel I', '§3', '§ 3'), unit('Artikel II', 'Z1', '§ 7 lautet:'), unit('Artikel III', 'Z1', '§ 2 lautet:')]
    expect(explainedParagraphs(parse, units, PACKAGE, text).map((e) => e.law)).toEqual([null, 'Salzburger Ygesetz', 'Salzburger Zgesetz'])
  })

  it('gives the one amended law only to the Artikel that amends', () => {
    const units = [unit('Artikel I', '§3', '§ 3'), unit('Artikel II', 'Z1', '§ 7 lautet:'), unit('Artikel III', '§2', '§ 2')]
    expect(explainedParagraphs(parse, units, ONE_AMENDED, null).map((e) => e.law)).toEqual([null, 'Salzburger Ygesetz', null])
  })

  it('names no law where the draft\'s Artikel say nothing of it', () => {
    expect(explainedParagraphs(parse, null, PACKAGE, null).map((e) => e.law)).toEqual([null, null, null])
    // One law and nothing enacted or repealed: every entry is that law's, the draft's text unread or not.
    expect(explainedParagraphs(parse, null, 'Gesetz, mit dem das Salzburger Ygesetz geändert wird', null).map((e) => e.law)).toEqual(['Salzburger Ygesetz', 'Salzburger Ygesetz', 'Salzburger Ygesetz'])
    // A draft without Artikel and one law: every entry is that law's.
    const plain = { ...parse, particular: [entry('Zu Z 1 (§ 7):', null, ['7'])] }
    expect(explainedParagraphs(plain, [unit(null, 'Z1', '§ 7 lautet:')], 'Gesetz, mit dem das Salzburger Ygesetz geändert wird', null)[0]!.law).toBe('Salzburger Ygesetz')
  })
})
