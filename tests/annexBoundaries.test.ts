import { describe, expect, it } from 'vitest'
import { candidateOf, resolveBoundaries } from '../server/utils/annex/annexBoundaries'
import { draftArticles as draft } from './helpers/builders'
import { lawNameScore } from '../server/utils/lawtext/lawNames'

const cands = (...lines: string[]) => lines.map((l) => candidateOf(l)).filter((c) => c !== null)

describe('candidateOf', () => {
  it('reads the number and the title from one line', () => {
    expect(candidateOf('Artikel 3 Änderung des Aktiengesetzes')).toEqual({ text: 'Artikel 3 Änderung des Aktiengesetzes', numeral: '3', title: 'Änderung des Aktiengesetzes' })
  })

  it('takes a bare Artikel line without a title', () => {
    expect(candidateOf('Artikel VI')).toEqual({ text: 'Artikel VI', numeral: 'VI', title: null })
  })

  // The three shapes that are not boundaries, all observed in annexes.
  it('refuses a citation, an Artikel-numbered provision and running text', () => {
    expect(candidateOf('Art. 31 EUStA-VO')).toBeNull()
    expect(candidateOf('Artikel 10. (1) Bundessache ist die Gesetzgebung.')).toBeNull()
    expect(candidateOf('Artikel 29b der Bilanz-Richtlinie')).toBeNull()
  })

  // Maschinen-Sicherheitsverordnung (RIS A9CF1633), Tierarzneimittel-
  // Anpassungsverordnung (RIS 5528F004): a citation at the head of a line.
  it('refuses an Artikel cited with its Absatz or with more Artikel behind it', () => {
    expect(candidateOf('Artikel 7 Absatz 2 der Maschinen-Richtlinie) nicht angewandt wurden;')).toBeNull()
    expect(candidateOf('Artikel 2 bis 4 …')).toBeNull()
    expect(candidateOf('Artikel 3 eEltern-Kind-Pass-Gesetz')).toMatchObject({ numeral: '3', title: 'eEltern-Kind-Pass-Gesetz' })
  })

  it('takes a law title on its own as a candidate without a number', () => {
    expect(candidateOf('Änderung des Aktiengesetzes')).toMatchObject({ numeral: null, title: 'Änderung des Aktiengesetzes' })
  })
})

describe('lawNameScore', () => {
  // The draft writes the genitive, the annex sometimes the nominative.
  it('matches a genitive against a nominative', () => {
    expect(lawNameScore('Änderung des Staatsanwaltschaftsgesetzes', 'Staatsanwaltschaftsgesetz')).toBe(1)
  })

  it('keeps the year, which is often the only difference between two laws', () => {
    expect(lawNameScore('Änderung der Strafprozeßordnung 1975', 'Änderung der Strafprozessordnung 1975')).toBe(1)
    expect(lawNameScore('Änderung des Jugendgerichtsgesetzes 1988', 'Änderung des Jugendgerichtsgesetzes 2011')).toBeLessThan(0.6)
  })

  it('is not fooled by the template words every title shares', () => {
    expect(lawNameScore('Änderung des Aktiengesetzes', 'Änderung des Bankwesengesetzes')).toBe(0)
  })
})

describe('resolveBoundaries', () => {
  const pkg = draft(
    { n: '1', title: 'Änderung des Aktiengesetzes' },
    { n: '2', title: 'Änderung des GmbH-Gesetzes' },
    { n: '3', title: 'Änderung des Bankwesengesetzes' },
  )

  it('joins each heading to the draft Artikel of the same number', () => {
    const c = cands('Artikel 1', 'Artikel 2', 'Artikel 3')
    const { accepted, refusal } = resolveBoundaries(c, pkg)
    expect(refusal).toBeNull()
    expect([...accepted.values()].map((a) => a.numeral)).toEqual(['1', '2', '3'])
  })

  // The load-bearing rule. "Artikel VI" inside one law is typeset exactly like
  // a law boundary; only the draft's own Artikel list says it is not one.
  it('refuses a heading the draft does not have', () => {
    const { accepted } = resolveBoundaries(cands('Artikel 1', 'Artikel VI', 'Artikel 2', 'Artikel 3'), pkg)
    expect([...accepted.values()].map((a) => a.numeral)).toEqual(['1', '2', '3'])
  })

  // A law that divides itself into Artikel I, II, III is the reason Roman
  // numerals cannot be believed on their own.
  it('accepts Roman numerals only from a Roman-numbered draft', () => {
    const roman = draft({ n: 'I', title: 'Änderung des Aktiengesetzes' }, { n: 'II', title: 'Änderung des GmbH-Gesetzes' })
    expect(resolveBoundaries(cands('Artikel I', 'Artikel II'), roman).accepted.size).toBe(2)
    expect(resolveBoundaries(cands('Artikel I', 'Artikel II'), pkg).accepted.size).toBe(0)
  })

  // One annex prints the draft's Artikel 3 and 4 the other way round. No rule
  // inside the annex can see that; the title can.
  // RIS 99C9F15D: Artikel 1 changes a Novelle, which has no § to print.
  it('gives an annex without headings to the one Artikel that changes a law, not a Novelle', () => {
    const two = draft({ n: '1', title: 'Änderung des Bundesgesetzes BGBl. I Nr. 82/2023' }, { n: '2', title: 'Änderung des Gesundheitstelematikgesetzes 2012' })
    expect(resolveBoundaries([], two).refusal).toContain('2 Gesetze')
    const { whole, refusal } = resolveBoundaries([], [{ ...two[0]!, changesNovelle: true }, two[1]!])
    expect(refusal).toBeNull()
    expect(whole?.numeral).toBe('2')
  })

  // RIS 7160382C: the annex prints the draft's Artikel 4 as its Artikel 3,
  // under the law's Langtitel. By number it was the Versicherungsvertragsgesetz.
  it('reads the Kurztitel a Langtitel closes with', () => {
    const three = draft({ n: '3', title: 'Änderung des Versicherungsvertragsgesetzes' }, { n: '4', title: 'Änderung des Zahlungsdienstegesetzes 2018' }, { n: '5', title: 'Änderung des Verbraucherbehördenkooperationsgesetzes' })
    const { accepted, refusal } = resolveBoundaries(cands(
      'Artikel 3 Änderung des Bundesgesetz über die Erbringung von Zahlungsdiensten 2018 (Zahlungsdienstegesetz 2018 – ZaDiG 2018)',
      'Artikel 4 Änderung des Versicherungsvertragsgesetzes',
      'Artikel 5 Änderung des Verbraucherbehördenkooperationsgesetzes',
    ), three)
    expect(refusal).toBeNull()
    expect([...accepted.values()].map((a) => a.numeral)).toEqual(['4', '3', '5'])
  })

  // RIS 10F438E3: the draft amends the „Energie-Control-Gesetz", its annex heads it „E-Control-Gesetz".
  it('gives the one heading left over to the one law left over, in its place and where the names agree in part', () => {
    const two = draft({ n: 'I', title: 'Änderung des Preisgesetzes 1992' }, { n: 'II', title: 'Änderung des Energie-Control-Gesetzes' })
    const open = (...lines: string[]) => [...resolveBoundaries(cands(...lines), two).accepted.values()].map((a) => a.numeral)
    expect(open('Änderung des Preisgesetzes 1992', 'Änderung des E-Control-Gesetzes')).toEqual(['I', 'II'])
    // Another name, another place, or a second heading left over: refused as before.
    expect(open('Änderung des Preisgesetzes 1992', 'Änderung der Beteiligungsverhältnisse')).toEqual([])
    expect(open('Änderung des E-Control-Gesetzes', 'Änderung des Preisgesetzes 1992')).not.toContain('II')
    expect(open('Änderung des Preisgesetzes 1992', 'Änderung des E-Control-Gesetzes', 'Änderung der Beteiligungsverhältnisse')).toEqual([])
  })

  // Constructed: the annex skips Artikel 2, and a heading inside Artikel 1 shares a part of its law's name.
  it('takes no heading inside a law for the law the annex skips', () => {
    const three = (b: string) => draft({ n: '1', title: 'Änderung des Einkommensteuergesetzes 1988' }, { n: '2', title: b }, { n: '3', title: 'Änderung des Umsatzsteuergesetzes 1994' })
    const open = (b: string, inside: string) => resolveBoundaries(cands('Artikel 1 Änderung des Einkommensteuergesetzes 1988', inside, 'Artikel 3 Änderung des Umsatzsteuergesetzes 1994'), three(b))
    for (const [law, inside] of [
      ['Änderung des Körperschaftsteuergesetzes 1988', 'Änderung der Körperschaftsbesteuerung'],
      ['Änderung des Altlastensanierungsgesetzes', 'Änderung der Altlastenbeitragsbestimmungen'],
      ['Änderung des Gebührengesetzes 1957', 'Änderung der Gebührenanteile'],
    ] as const) expect(open(law, inside).accepted.size, inside).toBe(0)
    expect(open('Änderung des Energie-Control-Gesetzes', 'Änderung des E-Control-Gesetzes').accepted.size).toBe(3)
  })

  // RIS BEGUT_COO_2026_100_2_1336851, the Kleine Ökostromnovelle: its annex heads the draft's Artikel 4 so, as its Artikel 1.
  it('reads the Kurztitel of a Langtitel that enacts, „mit dem … erlassen werden"', () => {
    const two = draft({ n: '1', title: 'Änderung des Ökostromgesetzes 2012' }, { n: '4', title: 'Änderung des Gaswirtschaftsgesetzes 2011' })
    const { accepted } = resolveBoundaries(cands('Artikel 1 Bundesgesetz, mit dem Neuregelungen auf dem Gebiet der Erdgaswirtschaft erlassen werden (Gaswirtschaftsgesetz 2011 - GWG 2011)'), two)
    expect([...accepted.values()].map((a) => a.numeral)).toEqual(['4'])
  })

  it('reads no Kurztitel in a bracket that closes no Langtitel', () => {
    const three = draft({ n: '1', title: 'Änderung des Zahlungsdienstegesetzes 2018' }, { n: '2', title: 'Änderung des E-Geldgesetzes 2010' }, { n: '3', title: 'Änderung des Verbraucherzahlungskontogesetzes' })
    const { accepted } = resolveBoundaries(cands(
      'Artikel 1 Änderung des Zahlungsdienstegesetzes 2018',
      'Änderung des Anhangs (Verbraucherzahlungskontogesetz)',
      'Artikel 2 Änderung des E-Geldgesetzes 2010',
      'Artikel 3 Änderung des Verbraucherzahlungskontogesetzes',
    ), three)
    expect([...accepted].map(([i, a]) => [i, a.numeral])).toEqual([[0, '1'], [2, '2'], [3, '3']])
  })

  it('follows the title when the number points at the wrong law', () => {
    const swapped = cands('Artikel 2 Änderung des Bankwesengesetzes', 'Artikel 3 Änderung des GmbH-Gesetzes')
    const { accepted } = resolveBoundaries(swapped, pkg)
    expect([...accepted.values()].map((a) => a.title)).toEqual(['Änderung des Bankwesengesetzes', 'Änderung des GmbH-Gesetzes'])
  })

  // A differently worded title is not a contradiction: one draft calls its law
  // "Bundesgesetz über den Zivildienst" where the annex writes
  // "Zivildienstgesetz". The number decides, because nothing else fits.
  it('keeps the number when the title matches no other law either', () => {
    const other = draft({ n: '1', title: 'Bundesgesetz über den Zivildienst' }, { n: '2', title: 'Änderung des Wehrgesetzes 2001' })
    const { accepted } = resolveBoundaries(cands('Artikel 1 Zivildienstgesetz', 'Artikel 2 Änderung des Wehrgesetzes 2001'), other)
    expect(accepted.get(0)?.numeral).toBe('1')
  })

  // A heading whose only evidence is its number and which jumps backwards is
  // an internal division, not a law. Dropping it then leaves a law of the
  // draft without a boundary — and that, in turn, is refused below.
  it('rejects a heading that jumps backwards on the number alone', () => {
    const roman = draft({ n: 'I' }, { n: 'II' }, { n: 'III' })
    const { accepted, refusal } = resolveBoundaries(cands('Artikel I', 'Artikel III', 'Artikel II'), roman)
    expect(accepted.size).toBe(0)
    expect(refusal).toContain('überspringt')
  })

  it('does not open the same law twice', () => {
    const one = draft({ n: '1', title: 'Änderung des Aktiengesetzes' })
    expect(resolveBoundaries(cands('Artikel 1', 'Artikel 1'), one).accepted.size).toBe(1)
    // Annexes repeat a law's title over its later pages; that is not a second law.
    expect(resolveBoundaries(cands('Änderung des Aktiengesetzes', 'Änderung des Aktiengesetzes'), one).accepted.size).toBe(1)
  })

  // Some annexes print only the law titles, without the Artikel numbers.
  it('joins a title-only heading when it names exactly one amending Artikel', () => {
    const { accepted } = resolveBoundaries(cands('Änderung des Aktiengesetzes', 'Änderung des GmbH-Gesetzes', 'Änderung des Bankwesengesetzes'), pkg)
    expect([...accepted.values()].map((a) => a.numeral)).toEqual(['1', '2', '3'])
  })

  // A law the annex skips *before* its first boundary costs nothing: the
  // opening section carries no law either way. One annex marks only its
  // Artikel 4 and 5 and leaves the first three undivided.
  it('accepts boundaries even when earlier laws are unmarked', () => {
    const five = draft({ n: '1' }, { n: '2' }, { n: '3' }, { n: '4', title: 'Änderung der Bohrarbeitenverordnung' }, { n: '5', title: 'Änderung der Tagbauarbeitenverordnung' })
    const { accepted, refusal } = resolveBoundaries(cands('Artikel 4', 'Artikel 5'), five)
    expect(refusal).toBeNull()
    expect([...accepted.values()].map((a) => a.numeral)).toEqual(['4', '5'])
  })

  // A law the annex skips *after* a boundary is the dangerous one: its
  // provisions follow the previous law's with no heading between them, and
  // every one of them would be filed under the previous law's name.
  it('refuses when a law is skipped after a boundary', () => {
    const { accepted, refusal } = resolveBoundaries(cands('Artikel 1', 'Artikel 2'), pkg)
    expect(accepted.size).toBe(0)
    expect(refusal).toContain('überspringt')
  })

  it('ignores a title-only heading that names no law of the draft', () => {
    expect(resolveBoundaries(cands('Änderung der Schwellen- oder Loswerte'), pkg).accepted.size).toBe(0)
  })

  // The ordinary case: two drafts in three amend a single law and the annex
  // has no boundaries to print.
  it('gives the whole annex to the one law the draft amends', () => {
    const { whole, refusal } = resolveBoundaries([], draft({ title: 'Änderung des Sicherheitspolizeigesetzes' }))
    expect(whole?.title).toBe('Änderung des Sicherheitspolizeigesetzes')
    expect(refusal).toBeNull()
  })

  // The refusal that matters. § 5 of the second law is a different provision
  // from § 5 of the first — in the multi-law annexes 15,1 % of designations
  // recur in another law of the same package — so an unmarked package is
  // shown undivided rather than divided wrongly.
  it('refuses to attribute anything when a package marks no boundaries', () => {
    const { accepted, whole, refusal } = resolveBoundaries([], pkg)
    expect(accepted.size).toBe(0)
    expect(whole).toBeNull()
    expect(refusal).toContain('3 Gesetze')
  })

  // The check is symmetric, and here it indicts the draft parser rather than
  // the annex: one draft's parse holds only two of its Artikel.
  it('refuses when the annex is divided into Artikel the draft does not know', () => {
    const { refusal } = resolveBoundaries(cands('Artikel 1', 'Artikel 2'), draft({ title: 'Änderung des Eisenbahngesetzes 1957' }))
    expect(refusal).toContain('Die Beilage ist in Artikel gegliedert, der Entwurf nicht')
  })

  // 40/ME XXVIII: the one law the draft amends divides itself into Artikel I
  // and II. That is no package the draft parse missed.
  it('files a one-law draft whole although its law is divided into Roman Artikel', () => {
    const one = draft({ title: 'Bundesgesetz, mit dem das Lebensmittelbewirtschaftungsgesetz 1997 geändert wird' })
    const { whole, refusal } = resolveBoundaries(cands('Artikel I', 'Artikel II'), one)
    expect(refusal).toBeNull()
    expect(whole).toBe(one[0])
  })

  it('leaves a Stammgesetz without a law rather than inventing one', () => {
    const stamm = draft({ n: '1', title: 'Bundesgesetz über die Bundesstaatsanwaltschaft', amends: false }, { n: '2', title: 'Änderung des Aktiengesetzes', amends: false })
    expect(resolveBoundaries([], stamm).whole).toBeNull()
  })
})
