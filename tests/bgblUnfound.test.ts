/**
 * A Bundesgesetzblatt asked for before RIS held it is asked for again
 * (`server/utils/ris/bgblService.ts`, `keepUnfoundFor`). The search and what
 * is read from it are kept for a month, because a Kundmachung never changes;
 * „RIS holds none" was kept as long, and the comparison with the Kundmachung
 * stayed missing on the page until the next restart.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nitroCachedFunction } from './helpers/nitroCache'

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.mock('../server/utils/ris/risOnly', () => ({ getRisConsultation: vi.fn(), getRisOnlyForGp: vi.fn() }))

const { getBgblDocument } = await import('../server/utils/ris/bgblService')

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const XML = 'https://www.ris.bka.gv.at/Dokumente/BgblAuth/BGBLA_2026_I_99/BGBLA_2026_I_99.xml'

/** What RIS answers right now, and how often it was asked. */
let held: unknown[] = []
let asked = 0

function record(xml: string | null) {
  return {
    Data: {
      Metadaten: { Technisch: { ID: 'BGBLA_2026_I_99' }, Bundesrecht: { Kurztitel: 'Testgesetz', BgblAuth: { Ausgabedatum: '2026-12-30' } } },
      Dokumentliste: { ContentReference: { ContentType: 'MainDocument', Urls: { ContentUrl: xml ? [{ DataType: 'Xml', Url: xml }] : [] } } },
    },
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-30T08:00:00Z'))
  held = []
  asked = 0
  vi.stubGlobal('fetch', async () => {
    asked++
    return new Response(JSON.stringify({ OgdSearchResult: { OgdDocumentResults: { OgdDocumentReference: held } } }))
  })
})
afterEach(() => vi.useRealTimers())

describe('getBgblDocument', () => {
  it('finds a Kundmachung RIS took in after the first visitor asked', async () => {
    expect(await getBgblDocument('BGBl. I Nr. 99/2026')).toBeNull()
    held = [record(XML)]
    vi.setSystemTime(Date.now() + 7 * HOUR)
    expect((await getBgblDocument('BGBl. I Nr. 99/2026'))?.xml).toBe(XML)
  })

  it('asks again for a record that has no XML yet', async () => {
    held = [record(null)]
    expect((await getBgblDocument('BGBl. I Nr. 98/2026'))?.xml).toBeNull()
    held = [record(XML)]
    vi.setSystemTime(Date.now() + 7 * HOUR)
    expect((await getBgblDocument('BGBl. I Nr. 98/2026'))?.xml).toBe(XML)
  })

  it('keeps what it found, and does not ask on every view while there is nothing', async () => {
    expect(await getBgblDocument('BGBl. I Nr. 97/2026')).toBeNull()
    expect(await getBgblDocument('BGBl. I Nr. 97/2026')).toBeNull()
    expect(asked).toBe(1)
    held = [record(XML)]
    vi.setSystemTime(Date.now() + 7 * HOUR)
    await getBgblDocument('BGBl. I Nr. 97/2026')
    vi.setSystemTime(Date.now() + 20 * DAY)
    await getBgblDocument('BGBl. I Nr. 97/2026')
    expect(asked).toBe(2)
  })
})
