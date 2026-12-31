import { describe, expect, it } from 'vitest'
import type { LawDiffUnit } from '../shared/types'
import { landReasonCounts, landReasonPlaces } from '../app/utils/landReasons'

const entry = (heading: string, law: string | null, paras: string[]) => ({ heading, law, paras, text: ['Text.'] })
const unit = (id: string, article: string | null, change: LawDiffUnit['change'] = 'changed') => ({ id, article, change }) as LawDiffUnit
const headings = (entries: readonly { heading: string }[] | undefined) => (entries ?? []).map((e) => e.heading)

const Y = 'Salzburger Ygesetz'
const Z = 'Salzburger Zgesetz'

/*
 * A passage whose law the reader could not tell stood at the § of that
 * number in every law of a package (20.11.2026): the Land's passage on law
 * A's § 3 at law B's § 3, a wrong Begründung, which the Bund never shows
 * (`explanationsJoin.ts` discards such a passage in a package).
 */
describe('the Land\'s Begründung at a § of its Textgegenüberstellung', () => {
  const particular = [entry('Zu Art. I Z 1 (§ 3):', Y, ['3']), entry('Zu Z 1 (§ 3):', null, ['3'])]

  it('takes a passage without a law only where the comparison holds one law', () => {
    const one = unit('§3', Y)
    expect(headings(landReasonPlaces(particular, { units: [one], withheld: [] }).at.get(one))).toEqual(['Zu Art. I Z 1 (§ 3):', 'Zu Z 1 (§ 3):'])
    const [y, z] = [unit('§3', Y), unit('§3', Z)]
    const places = landReasonPlaces(particular, { units: [y, z], withheld: [] })
    expect(headings(places.at.get(y))).toEqual(['Zu Art. I Z 1 (§ 3):'])
    expect(places.at.has(z)).toBe(false)
    // Not lost either: at the list's end, under no law.
    expect(places.outside.map((o) => [o.law, headings(o.entries)])).toEqual([[null, ['Zu Z 1 (§ 3):']]])
  })

  it('takes no passage of a law at a § filed under none, in a package', () => {
    const none = unit('§3', null)
    expect(landReasonPlaces(particular, { units: [none, unit('§1', Y), unit('§1', Z)], withheld: [] }).at.has(none)).toBe(false)
    // Beside one law, a § under none is that law's (`withheldGroups`); a comparison that names no law is the draft's one text.
    expect(landReasonPlaces(particular, { units: [none, unit('§1', Y)], withheld: [] }).at.get(none)).toHaveLength(2)
    expect(landReasonPlaces(particular, { units: [none], withheld: [] }).at.get(none)).toHaveLength(2)
  })

  it('finds a law by the name RIS gives it, where the draft declines it', () => {
    const at = (printed: string, ris: string, renamed?: { law: string; printed: string }[]) => {
      const u = unit('§3', ris)
      return landReasonPlaces([entry('Zu Z 1 (§ 3):', printed, ['3'])], { units: [u, unit('§3', 'Baugesetz')], withheld: [], renamed }).at.has(u)
    }
    expect(at('Steiermärkische Feuerwehrgesetz', 'Steiermärkisches Feuerwehrgesetz')).toBe(true)
    expect(at('Oö. Land- und forstwirtschaftliche Schulgesetz', 'Oö. Land- u. forstwirtschaftliches Schulgesetz')).toBe(true)
    expect(at('Allgemeine-Energiewende-Gesetz', 'Allgemeines-Energiewende-Gesetz')).toBe(true)
    expect(at('Steiermärkisches Kinderbildungs- und -betreuungsgesetz 2019', 'Steiermärkisches Kinderbildungs- und –betreuungsgesetz 2019 – StKBBG 2019')).toBe(true)
    expect(at('Steiermärkische Bezirkshauptmannschaftengesetz', 'Bezirkshauptmannschaftengesetz')).toBe(true)
    expect(at('Steiermärkische Abfallwirtschaftsgesetz', 'Steiermärkisches Abfallwirtschaftsgesetz 2004')).toBe(true)
    expect(at('Altgesetz', 'Neugesetz', [{ law: 'Neugesetz', printed: 'Altgesetz' }])).toBe(true)
    expect(at('Steiermärkische Tanzschulgesetz', 'Steiermärkisches Schischulgesetz')).toBe(false)
  })

  it('guesses no law where a name without its year fits two', () => {
    const units = [unit('§3', 'Statut 1967'), unit('§3', 'Statut 1992')]
    const places = landReasonPlaces([entry('Zu Z 1 (§ 3):', 'Statut', ['3'])], { units, withheld: [] })
    expect(places.at.size).toBe(0)
    expect(places.outside.map((o) => o.law)).toEqual(['Statut'])
  })

  /*
   * The page named a withheld § and passed over that the Land gives a reason
   * for it: 333 passages in 63 drafts (31.12.2026).
   */
  it('keeps a passage on a § without a row for the end of its law', () => {
    const withheld = [{ id: '§7', law: Z }]
    const units = [unit('§3', Y), unit('§8', Y, 'unchanged')]
    const particular = [entry('Zu § 7:', Z, ['7']), entry('Zu § 8:', Y, ['8']), entry('Zu § 3 und § 9:', Y, ['3', '9']), entry('Zu § 1:', 'Neugesetz', ['1'])]
    const places = landReasonPlaces(particular, { units, withheld, enacted: ['Neugesetz'] })
    expect([...places.ends].map(([law, e]) => [law, headings(e)])).toEqual([[Z, ['Zu § 7:']], [Y, ['Zu § 8:']], ['Neugesetz', ['Zu § 1:']]])
    expect(headings(places.at.get(units[0]!))).toEqual(['Zu § 3 und § 9:'])
    expect(places.outside).toEqual([])
  })

  it('has no place for an entry that names no §', () => {
    const places = landReasonPlaces([entry('Zu Artikel II', null, [])], { units: [unit('§3', Y)], withheld: [] })
    expect([places.at.size, places.ends.size, places.outside.length]).toEqual([0, 0, 0])
  })
})

/* „Zu Artikel II" heads the entries under it and explains nothing itself (31.12.2026). */
describe('a heading over other Begründungen', () => {
  const particular = [{ ...entry('Zu Artikel II (§ 3):', Y, ['3']), text: [] }, { ...entry('Zu Artikel III', null, []), text: [] }, entry('Zu Z 1 (§ 3):', Y, ['3']), entry('Zur Anlage:', Y, [])]

  it('is neither counted nor set at a §', () => {
    expect(landReasonCounts(particular)).toEqual({ placed: 1, unplaced: 1 })
    const u = unit('§3', Y)
    expect(headings(landReasonPlaces(particular, { units: [u], withheld: [] }).at.get(u))).toEqual(['Zu Z 1 (§ 3):'])
  })
})
