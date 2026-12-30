import { describe, expect, it } from 'vitest'
import { byEffect, publishedAfter, versionPairFor } from '../server/utils/harness/risKonsHistory'
import type { KonsParagraphRef } from '../server/utils/ris/konsLaw'

/** One RIS version of a §: the day it took effect and the BGBl RIS names as its last amendment. */
function version(inkrafttreten: string, by: string | null, nor = `${inkrafttreten}|${by}`): KonsParagraphRef {
  return {
    nor,
    label: '§ 26',
    id: '26',
    inkrafttreten,
    ausserkrafttreten: null,
    kundmachungsorgan: by ? `BGBl. Nr. 400/1988 zuletzt geändert durch ${by}` : 'BGBl. Nr. 400/1988',
    stammnorm: null,
    gesetzesnummer: '10004570',
    xmlUrl: null,
  }
}

const day = (v: KonsParagraphRef | null) => (v ? `${v.inkrafttreten} ${v.kundmachungsorgan?.split('durch ')[1] ?? 'Stammfassung'}` : null)

describe('publishedAfter', () => {
  it('orders by year, then by number', () => {
    expect(publishedAfter('BGBl. I Nr. 88/2026', 'BGBl. I Nr. 62/2026')).toBe(true)
    expect(publishedAfter('BGBl. I Nr. 5/2026', 'BGBl. I Nr. 49/2025')).toBe(true)
    expect(publishedAfter('BGBl. I Nr. 144/2024', 'BGBl. I Nr. 62/2026')).toBe(false)
    expect(publishedAfter('BGBl. I Nr. 62/2026', 'BGBl. I Nr. 62/2026')).toBe(false)
  })

  it('knows nothing of a version without a BGBl', () => {
    expect(publishedAfter(null, 'BGBl. I Nr. 62/2026')).toBe(false)
  })
})

describe('versionPairFor', () => {
  // EStG § 26 as RIS lists it (24.11.2026): 88/2026 was issued after 62/2026
  // and took effect first; RIS rebuilt 01.01.2027 „zuletzt geändert durch
  // BGBl. I Nr. 88/2026" and kept 62/2026's own version on the older text.
  const estg = [
    version('2025-01-01', 'BGBl. I Nr. 110/2024'),
    version('2025-01-01', 'BGBl. I Nr. 144/2024'),
    version('2026-10-17', 'BGBl. I Nr. 88/2026'),
    version('2027-01-01', 'BGBl. I Nr. 62/2026'),
    version('2027-01-01', 'BGBl. I Nr. 88/2026'),
  ]

  it('builds on the text RIS built on, not on the later BGBl that took effect first', () => {
    const pair = versionPairFor(estg, 'BGBl. I Nr. 62/2026')!
    expect(day(pair.before)).toBe('2025-01-01 BGBl. I Nr. 144/2024')
    expect(day(pair.after)).toBe('2027-01-01 BGBl. I Nr. 62/2026')
    expect(pair.afters).toHaveLength(1)
  })

  it('reads the rebuild on either side of the day', () => {
    const swapped = [estg[0]!, estg[1]!, estg[2]!, estg[4]!, estg[3]!]
    expect(day(versionPairFor(swapped, 'BGBl. I Nr. 62/2026')!.before)).toBe('2025-01-01 BGBl. I Nr. 144/2024')
  })

  it('pairs the later BGBl with the version it was built on', () => {
    expect(day(versionPairFor(estg, 'BGBl. I Nr. 88/2026')!.before)).toBe('2025-01-01 BGBl. I Nr. 144/2024')
  })

  it('keeps the version before where no later BGBl rebuilt the day', () => {
    // RIS consolidated 62/2026 after 88/2026 and built on its text: no second version of 01.01.2027.
    const built = [estg[1]!, estg[2]!, estg[3]!]
    expect(day(versionPairFor(built, 'BGBl. I Nr. 62/2026')!.before)).toBe('2026-10-17 BGBl. I Nr. 88/2026')
  })

  it('pairs the same versions whatever order RIS lists one day in', () => {
    // UStG § 6 (30.12.2026).
    const ustg = [version('2025-07-01', 'BGBl. I Nr. 25/2025'), version('2026-01-01', 'BGBl. I Nr. 25/2025'), version('2026-01-01', 'BGBl. I Nr. 97/2025'), version('2026-01-01', 'BGBl. I Nr. 98/2025')]
    for (const order of [[0, 1, 2, 3], [3, 2, 1, 0], [2, 0, 3, 1]]) {
      const list = order.map((i) => ustg[i]!).sort(byEffect)
      expect(list).toEqual(ustg)
      expect(day(versionPairFor(list, 'BGBl. I Nr. 97/2025')!.before)).toBe('2026-01-01 BGBl. I Nr. 25/2025')
    }
  })

  it('sets the Stammfassung before the amendments of its own day, whatever order RIS lists them in', () => {
    // NEHG 2022 § 25 (30.12.2026): the NOR numbers run against the BGBl's.
    const nehg = [
      version('2022-10-01', null, 'NOR40267868'),
      version('2022-10-01', 'BGBl. I Nr. 93/2022', 'NOR40267867'),
      version('2022-10-01', 'BGBl. I Nr. 60/2024', 'NOR40242286'),
    ]
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      expect(order.map((i) => nehg[i]!).sort(byEffect)).toEqual(nehg)
    }
  })

  it('sets the version that took effect after those replaced before the day, whatever BGBl RIS names on them', () => {
    // RIS names on a repealed § only the BGBl that repealed it (30.12.2026).
    const repealed = (nor: string, inkraft: string, ausser: string, by: string) => ({ ...version(inkraft, null, nor), ausserkrafttreten: ausser, kundmachungsorgan: `BGBl. Nr. 472/1986 aufgehoben durch ${by}` })
    const amended = (nor: string, inkraft: string, ausser: string | null, by: string) => ({ ...version(inkraft, by, nor), ausserkrafttreten: ausser })
    // Asylgesetz 2005 § 12a: the repealed version is the one that was in force.
    const asylg = [
      amended('NOR40171171', '2015-07-20', '2017-10-31', 'BGBl. I Nr. 70/2015'),
      amended('NOR40194513', '2017-11-01', '2017-10-31', 'BGBl. I Nr. 84/2017'),
      repealed('NOR40198440', '2017-11-01', '2026-06-11', 'BGBl. I Nr. 39/2026'),
    ]
    // Schulunterrichtsgesetz § 30a: the repealed version never was.
    const schug = [
      repealed('NOR40196949', '2021-09-01', '2020-08-31', 'BGBl. I Nr. 101/2018'),
      amended('NOR40230638', '2021-09-01', '2021-08-24', 'BGBl. I Nr. 19/2021'),
      amended('NOR40235398', '2021-09-01', '2027-07-31', 'BGBl. I Nr. 170/2021'),
      amended('NOR40275511', '2027-08-01', null, 'BGBl. I Nr. 2/2026'),
    ]
    for (const versions of [asylg, schug]) {
      expect([...versions].sort(byEffect)).toEqual(versions)
      expect([...versions].reverse().sort(byEffect)).toEqual(versions)
    }
    expect(versionPairFor(schug, 'BGBl. I Nr. 2/2026')!.before).toBe(schug[2])
  })

  it('keeps the plain case plain', () => {
    const plain = [version('1988-07-30', null), version('2024-10-10', 'BGBl. I Nr. 144/2024'), version('2026-10-17', 'BGBl. I Nr. 88/2026')]
    expect(day(versionPairFor(plain, 'BGBl. I Nr. 88/2026')!.before)).toBe('2024-10-10 BGBl. I Nr. 144/2024')
    expect(day(versionPairFor(plain, 'BGBl. I Nr. 144/2024')!.before)).toBe('1988-07-30 Stammfassung')
    expect(versionPairFor(plain, 'BGBl. I Nr. 62/2026')).toBeNull()
  })
})
