import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nitroCachedFunction } from './helpers/nitroCache'

/**
 * The Länder's paged RIS reads with the pages after the first fetched
 * together (`server/utils/upstream/pages.ts`, 12.11.2026): the Land's whole
 * Landesgesetzblatt (`lgblIndex.ts`) and the consolidated records that name
 * one (`landKonsLaws.ts`). What their loops guaranteed still holds — page
 * order, the index's count check, the „complete" flag, one failure failing
 * the read.
 */

vi.mock('../server/utils/upstream/fetch', () => ({ risJson: vi.fn(), upstreamText: vi.fn() }))
vi.stubGlobal('defineCachedFunction', nitroCachedFunction)

const { risJson, upstreamText } = vi.mocked(await import('../server/utils/upstream/fetch'))
const { fetchDraftLgblIndex, fetchLgblIndex, olderDecidedAt } = await import('../server/utils/laender/lgblIndex')
const { konsRefsOfLgbl } = await import('../server/utils/laender/landKonsLaws')
const { clearNitroCache } = await import('./helpers/nitroCache')

/** One Landesgesetzblatt as the index reads it. */
const entry = (n: number) => ({
  Data: { Metadaten: { Kundmachungsdatum: '2026-01-01', Titel: `Gesetz ${n}`, Landesrecht: { Kundmachungsdatum: '2026-01-01', Titel: `Gesetz ${n}`, LgblAuth: { Lgblnummer: `LGBl. Nr. ${n}/2026`, Typ: 'Kundmachung' } } } },
})
/** A page of the index: `total` as RIS counts it, entries `from`…`to`. */
const indexPage = (total: number, from: number, to: number) => ({
  OgdDocumentResults: { Hits: { '#text': String(total) }, OgdDocumentReference: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => entry(from + i)) },
})
const pageOf = (url: string) => Number(new URL(url).searchParams.get('Seitennummer'))

beforeEach(() => {
  risJson.mockReset()
  clearNitroCache()
})

describe('fetchLgblIndex — the Land\'s whole gazette', () => {
  it('reads every page in page order, page 1 first, at most four at a time', async () => {
    let inFlight = 0
    let most = 0
    const asked: number[] = []
    risJson.mockImplementation((async (url: string) => {
      const p = pageOf(url)
      asked.push(p)
      inFlight++
      most = Math.max(most, inFlight)
      await new Promise((r) => setTimeout(r, (11 - p) % 3))
      inFlight--
      return indexPage(1050, (p - 1) * 100 + 1, Math.min(p * 100, 1050))
    }) as never)
    const entries = await fetchLgblIndex('sbg')
    expect(entries.map((e) => e.nr)).toEqual(Array.from({ length: 1050 }, (_, i) => `LGBl. Nr. ${i + 1}/2026`))
    expect(asked[0]).toBe(1)
    expect(asked).toHaveLength(11)
    expect(most).toBe(4)
  })

  it('still refuses a short read for the whole gazette', async () => {
    // Counted 1.050, page 7 comes back empty: 950 of 1.050 is under 98 %.
    risJson.mockImplementation((async (url: string) => {
      const p = pageOf(url)
      return p === 7 ? indexPage(1050, 0, -1) : indexPage(1050, (p - 1) * 100 + 1, Math.min(p * 100, 1050))
    }) as never)
    await expect(fetchLgblIndex('sbg')).rejects.toThrow('LGBl sbg: 950 von 1050 gelesen')
  })

  it('fails the read when one page fails', async () => {
    risJson.mockImplementation((async (url: string) => {
      if (pageOf(url) === 4) throw new Error('RIS 503')
      return indexPage(1050, 1, 100)
    }) as never)
    await expect(fetchLgblIndex('sbg')).rejects.toThrow('RIS 503')
  })

  it('costs one request where the gazette fits one page', async () => {
    risJson.mockImplementation((async () => indexPage(40, 1, 40)) as never)
    expect(await fetchLgblIndex('sbg')).toHaveLength(40)
    expect(risJson).toHaveBeenCalledTimes(1)
  })
})

describe('fetchDraftLgblIndex — both of RIS\'s collections, for a search from a draft', () => {
  /** One entry of the collection RIS calls „nicht authentisch". */
  const older = (o: { id: string; fundstelle: string; datum: string; titel?: string; typ?: string }) => ({
    Data: { Metadaten: {
      Technisch: { ID: o.id },
      Landesrecht: { Kurztitel: o.titel ?? 'Baugesetz, Änderung', Kundmachungsdatum: o.datum, Lgbl: { Fundstelle: o.fundstelle, Typ: o.typ ?? 'Landesgesetz' } },
    } },
  })
  const olderPage = (total: number, refs: object[]) => ({ OgdDocumentResults: { Hits: { '#text': String(total) }, OgdDocumentReference: refs } })
  /** The authentic collection answers with one entry of 2026, the older one with `pages`. */
  const ris = (pages: (page: number) => object) => {
    const asked: URL[] = []
    risJson.mockImplementation((async (address: string) => {
      const url = new URL(address)
      asked.push(url)
      return url.searchParams.get('Applikation') === 'Lgbl' ? pages(pageOf(address)) : indexPage(1, 1, 1)
    }) as never)
    return asked
  }

  it('puts the older ones before the authentic ones, each with its number as the others are written and the page RIS has of it', async () => {
    const asked = ris(() => olderPage(1, [older({ id: 'LGBL_SA_20131129_92', fundstelle: 'LGBl Nr 92/2013', datum: '2013-11-29', titel: ' Salzburger\nBautechnikgesetz ' })]))
    const [first, second] = await fetchDraftLgblIndex('sbg')
    expect(first).toEqual({
      nr: 'LGBl. Nr. 92/2013', typ: 'Landesgesetz', titel: 'Salzburger Bautechnikgesetz', datum: '2013-11-29', older: true,
      url: 'https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Lgbl&Dokumentnummer=LGBL_SA_20131129_92',
    })
    expect(second).toMatchObject({ nr: 'LGBl. Nr. 1/2026' })
    expect(second!.older).toBeUndefined()
    // From the year of the first one a draft of the Land became: the rest nobody searches.
    expect(asked.find((u) => u.searchParams.get('Applikation') === 'Lgbl')!.searchParams.get('VonKundmachungsdatum')).toBe('2003-01-01')
  })

  it('leaves out what the authentic ones cover', async () => {
    ris(() => olderPage(2, [older({ id: 'LGBL_SA_20141230_99', fundstelle: 'LGBl Nr 99/2014', datum: '2014-12-30' }), older({ id: 'LGBL_SA_20150109_1', fundstelle: 'LGBl Nr 1/2015', datum: '2015-01-09' })]))
    expect((await fetchDraftLgblIndex('sbg')).map((e) => e.nr)).toEqual(['LGBl. Nr. 99/2014', 'LGBl. Nr. 1/2026'])
  })

  it('keeps of a number filed twice the document that carries it, whichever comes first', async () => {
    const wrong = older({ id: 'LGBL_ST_20090206_5', fundstelle: 'LGBl. Nr. 22/2009 Stück 5', datum: '2009-02-06', titel: 'Ein anderes' })
    const right = older({ id: 'LGBL_ST_20090305_22', fundstelle: 'LGBl. Nr. 22/2009 Stück 9', datum: '2009-03-05', titel: 'Das richtige' })
    for (const refs of [[wrong, right], [right, wrong]]) {
      clearNitroCache()
      ris(() => olderPage(2, refs))
      expect((await fetchDraftLgblIndex('stmk')).filter((e) => e.older).map((e) => e.titel)).toEqual(['Das richtige'])
    }
  })

  it('leaves out a record whose day is of another year than its number', async () => {
    const good = Array.from({ length: 99 }, (_, i) => older({ id: `LGBL_BU_20140102_${i + 2}`, fundstelle: `LGBl. Nr. ${i + 2}/2014`, datum: '2014-01-02' }))
    ris(() => olderPage(100, [older({ id: 'LGBL_BU_20130102_1', fundstelle: 'LGBl. Nr. 1/2014', datum: '2013-01-02' }), ...good]))
    const read = await fetchDraftLgblIndex('bgld')
    expect(read.some((e) => e.nr === 'LGBl. Nr. 1/2014')).toBe(false)
    expect(read).toHaveLength(100)
  })

  it('fails on a short read and on a failed one, rather than search the authentic ones alone', async () => {
    ris((p) => olderPage(300, p === 2 ? [] : Array.from({ length: 100 }, (_, i) => older({ id: `LGBL_SA_20130102_${p * 100 + i}`, fundstelle: `LGBl Nr ${p * 100 + i}/2013`, datum: '2013-01-02' }))))
    await expect(fetchDraftLgblIndex('sbg')).rejects.toThrow('Lgbl sbg: 200 von 300 gelesen')
    clearNitroCache()
    ris(() => olderPage(0, []))
    await expect(fetchDraftLgblIndex('sbg')).rejects.toThrow('Lgbl sbg: 0 von 0 gelesen')
    clearNitroCache()
    ris(() => { throw new Error('RIS 503') })
    await expect(fetchDraftLgblIndex('sbg')).rejects.toThrow('RIS 503')
  })

  it('asks the authentic ones alone where no draft of the Land is older', async () => {
    const asked = ris(() => olderPage(0, []))
    expect(await fetchDraftLgblIndex('ooe')).toHaveLength(1)
    expect(asked).toHaveLength(1)
  })

  it('reads an older law\'s Beschluss off its text, at the address of its file', async () => {
    ris(() => olderPage(1, [older({ id: 'LGBL_SA_20131129_92', fundstelle: 'LGBl Nr 92/2013', datum: '2013-11-29' })]))
    const [law] = await fetchDraftLgblIndex('sbg')
    upstreamText.mockResolvedValue('<risdok><absatz>92. Gesetz vom 30. Oktober 2013, mit dem das Salzburger Baugesetz geändert wird</absatz></risdok>')
    expect(await olderDecidedAt(law!)).toBe('2013-10-30')
    expect(upstreamText).toHaveBeenCalledWith('https://ogd.ris.bka.gv.at/Dokumente/Lgbl/LGBL_SA_20131129_92/LGBL_SA_20131129_92.xml', expect.anything())
  })
})

describe('konsRefsOfLgbl — the records that name one Landesgesetzblatt', () => {
  const record = (n: number) => ({ n })
  const refsPage = (hits: number, from: number, to: number) => ({
    OgdDocumentResults: { Hits: { '#text': String(hits) }, OgdDocumentReference: Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => record(from + i)) },
  })

  it('keeps page order and says it is complete', async () => {
    risJson.mockImplementation((async (url: string) => {
      const p = pageOf(url)
      await new Promise((r) => setTimeout(r, p === 2 ? 5 : 0))
      return refsPage(230, (p - 1) * 100 + 1, Math.min(p * 100, 230))
    }) as never)
    const { refs, complete } = await konsRefsOfLgbl('sbg', '94/2026')
    expect(refs.map((r: { n: number }) => r.n)).toEqual(Array.from({ length: 230 }, (_, i) => i + 1))
    expect(complete).toBe(true)
  })

  it('says it is not complete where the rows do not reach the count — as the loop did', async () => {
    risJson.mockImplementation((async (url: string) => (pageOf(url) === 1 ? refsPage(230, 1, 100) : refsPage(230, 0, -1))) as never)
    const { refs, complete } = await konsRefsOfLgbl('sbg', '94/2026')
    expect(refs).toHaveLength(100)
    expect(complete).toBe(false)
  })
})
