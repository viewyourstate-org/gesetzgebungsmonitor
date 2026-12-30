import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation, LandStage } from '../shared/types'
import type { LgblEntry } from '../server/utils/laender/lgblSearch'
import checked from '../data/salzburg-lgbl-vor-2015.json'

/**
 * Salzburg's drafts from before 2015 whose Landesgesetzblatt was looked up
 * once and committed (`server/utils/laender/lgblChecked.ts`, 30.12.2026),
 * and the days of its register that are no start of a Begutachtung
 * (`byRegisterDay`).
 */

vi.stubGlobal('defineCachedFunction', <A extends unknown[], R>(fn: (...args: A) => R) => fn)

const index = vi.hoisted(() => [] as unknown[])
vi.mock('../server/utils/laender/lgblIndex', async (original) => ({
  ...await original<object>(),
  fetchDraftLgblIndex: async () => index,
  olderDecidedAt: async () => null,
}))
const register = vi.hoisted(() => ({ rows: '' }))
const readPdf = vi.hoisted(() => vi.fn())
vi.mock('../server/utils/upstream/fetch', async (original) => ({
  ...await original<object>(),
  upstreamText: async (url: string) => {
    if (url.includes('archiv')) return `<table><th scope="col">Titel</th><th scope="col">Datum</th>${register.rows}</table>`
    if (url.includes('list')) return '<p>Keine Einträge</p>'
    throw new Error(`asked for ${url}`)
  },
  upstreamBytes: readPdf,
}))

const { checkedFinds } = await import('../server/utils/laender/lgblChecked')
const { byRegisterDay, salzburgDrafts } = await import('../server/utils/laender/salzburg')
const { readLandDraft } = await import('../server/utils/laender/sources')

const older = (nr: string, datum: string, titel: string): LgblEntry => ({ nr, typ: 'Verordnung', titel, datum, url: `https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Lgbl&Dokumentnummer=X_${nr.replace(/\D+/g, '_')}`, older: true })
const row = (n: number, day: string, title: string) => `<tr><td><a href="https://service.salzburg.gv.at/pub/get/${n}">${title}</a></td><td data-order="${day}"></td></tr>`

describe('data/salzburg-lgbl-vor-2015.json', () => {
  it('names each draft once, by the text or by hand, with a Landesgesetzblatt as the index writes it', () => {
    const [byText, byHand] = [Object.entries(checked.byText), Object.entries(checked.byHand)]
    expect(byText.length).toBeGreaterThan(400)
    expect(byHand.filter(([id]) => id in checked.byText)).toEqual([])
    for (const [id, nr] of [...byText, ...byHand]) {
      expect(id).toMatch(/^sbg-\d+$/)
      expect(nr, id).toMatch(/^LGBl\. Nr\. \d+\/20(?:0[3-9]|1[0-5])$/)
    }
  })
})

describe('checkedFinds', () => {
  const NR = 'LGBl. Nr. 17/2004'

  it('gives the find as the search would, and says on what it rests', () => {
    const { 'sbg-8202': find, ...rest } = checkedFinds('sbg', [older(NR, '2004-03-19', 'Erhöhung Fördermittel')])
    expect(find).toMatchObject({ state: 'gefunden', stage: { station: 'bgbl', detail: NR, date: '2004-03-19', via: 'suche', certainBy: 'abgleich', older: true } })
    expect(rest).toEqual({})
  })

  it('leaves a draft to the search where RIS\'s index lacks the number, and every other Land', () => {
    expect(checkedFinds('sbg', [])).toEqual({})
    expect(checkedFinds('bgld', [older(NR, '2004-03-19', '')])).toEqual({})
  })
})

describe('a day of the register that is no start', () => {
  const entry = (n: number, startedAt: string) => ({ title: `Verordnung ${n}`, url: `https://service.salzburg.gv.at/pub/get/${n}`, startedAt })

  it('places the drafts filed together, and is given as the start of none', () => {
    const [filed, later] = salzburgDrafts([entry(8188, '2004-07-22'), entry(8230, '2004-08-02')], 'verordnung')
    expect(filed).toMatchObject({ startedAt: null, placedAt: '2004-07-22', fristGap: 'registerDay' })
    expect(later).toMatchObject({ startedAt: '2004-08-02' })
    expect(later!.fristGap).toBeUndefined()
  })

  it('still folds an annex into its draft', () => {
    const [draft, ...others] = salzburgDrafts([{ ...entry(8188, '2004-07-22'), title: 'Verordnung X' }, { ...entry(8189, '2004-07-22'), title: 'Verordnung X - Plan' }], 'verordnung')
    expect(others).toEqual([])
    expect(draft!.documents.map((d) => d.title)).toEqual(['Entwurf', 'Plan'])
  })

  it('leaves a draft without a day as it is', () => {
    const undated = { startedAt: null } as LandConsultation
    expect(byRegisterDay(undated)).toBe(undated)
  })
})

describe('the page of such a draft', () => {
  const filler = Array.from({ length: 520 }, (_, i) => row(100_000 + i, '2020-01-02', `Verordnung ${i}`)).join('')
  const stageOf = (d: LandConsultation) => d.stage as LandStage
  beforeEach(() => {
    index.length = 0
    readPdf.mockReset().mockRejectedValue(new Error('not to be read'))
  })

  it('has the checked Landesgesetzblatt in place of the search\'s, and reads no text for it', async () => {
    const title = 'Verordnung der Salzburger Landesregierung, mit der die Bezüge der Magistratsbeamtinnen und -beamten erhöht werden'
    register.rows = row(8202, '2004-07-22', title) + filler
    index.push(older('LGBl. Nr. 17/2004', '2004-03-19', 'Erhöhung Fördermittel'), older('LGBl. Nr. 28/2006', '2006-03-15', title))
    const { draft } = (await readLandDraft('sbg', '8202'))!
    expect(stageOf(draft)).toMatchObject({ detail: 'LGBl. Nr. 17/2004', certainBy: 'abgleich' })
    expect(draft).toMatchObject({ startedAt: null, placedAt: '2004-07-22' })
    expect(readPdf.mock.calls.filter(([url]) => /\/get\/8202$/.test(String(url)))).toEqual([])
  })

  it('does not call a day the start on which the law stood already', async () => {
    register.rows = row(7925, '2008-04-24', 'Verordnung Z') + filler
    index.push(older(checked.byText['sbg-7925'], '2008-04-16', 'Verordnung Z'))
    expect((await readLandDraft('sbg', '7925'))!.draft).toMatchObject({ startedAt: null, placedAt: '2008-04-24', fristGap: 'registerDay', stage: { certainBy: 'abgleich' } })
  })

  it('is searched from that day where nothing was checked', async () => {
    const title = 'Verordnung über den Schutz der Moore im Flachgau'
    register.rows = row(8999, '2004-07-22', title) + filler
    index.push(older('LGBl. Nr. 90/2004', '2004-11-19', title))
    const { draft } = (await readLandDraft('sbg', '8999'))!
    expect(stageOf(draft)).toMatchObject({ detail: 'LGBl. Nr. 90/2004', via: 'suche' })
    expect(stageOf(draft).certainBy).toBeUndefined()
  })
})
