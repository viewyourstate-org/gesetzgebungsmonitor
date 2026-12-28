import { join } from 'node:path'
import type { H3Event } from 'h3'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DashboardPayload, DraftChain, DraftSummary, DraftsResponse } from '../shared/types'
import { entryPathDe, pathOfDraft } from '../app/utils/entryPath'
import { getCarryOverDrafts } from '../server/utils/parliament/carryOver'
import { draftSummary } from './helpers/builders'
import type { FakeEvent } from './helpers/nitroGlobals'

/**
 * `GET /api/dashboard`: the open drafts carry their chain (27.12.2026,
 * `server/utils/parliament/draftChains.ts`), so a draft draws the same
 * stations on `/bund` as on `/bund/entwuerfe`; and the answer waits for the
 * station map no longer than the list does.
 *
 * Both handlers are executed, not read, as in `draftsRoute.test.ts`: the
 * station map and the period are Nitro auto-imports, so they are globals
 * here, and the enrichments beside them pass the rows on.
 */

vi.mock('../server/utils/parliament/carryOver', () => ({ getCarryOverDrafts: vi.fn(async () => []) }))
vi.mock('../server/utils/parliament/rankedPeriod', () => ({ getRankedPeriod: vi.fn(async () => ({ gp: 'XXVIII', items: [CLOSED] })) }))
vi.mock('../server/utils/ris/fristStartService', () => ({
  readFristStartMap: vi.fn(() => ({})),
  withFristStart: vi.fn(async (rows: unknown) => rows),
}))
vi.mock('../server/utils/parliament/topicsService', () => ({
  readTopicsMap: vi.fn(() => ({ map: Promise.resolve(null) })),
  withTopics: vi.fn(async (rows: unknown) => rows),
}))
vi.mock('../server/utils/eu/euMapStore', () => ({ meKey: (gp: string, inr: number) => `${gp}/${inr}` }))

/** Open, one without a Vorlage and one whose Vorlage is in the house before the Frist ends; and a closed one. */
const OPEN = draftSummary({ inr: 180, citation: '180/ME', active: true, deadline: '2027-01-15' })
const TABLED = draftSummary({ inr: 181, citation: '181/ME', active: true, deadline: '2027-01-20' })
const CLOSED = draftSummary({ inr: 54, citation: '54/ME', active: false })
const CHAINS: Record<number, DraftChain> = {
  180: { station: 'begutachtung', rvCitation: null, rvDate: null, bgblNumber: null, filingOpen: false },
  181: { station: 'rv', rvCitation: '700 d.B.', rvDate: '2026-12-18', bgblNumber: null, filingOpen: true },
  54: { station: 'rv', rvCitation: '298 d.B.', rvDate: '2025-11-20', bgblNumber: null, filingOpen: false },
}

const stationMap = vi.fn(async (_gp: string): Promise<Record<number, DraftChain>> => CHAINS)

async function answer<T>(...route: string[]): Promise<T> {
  // By a computed path: the handlers name auto-imports the tools project does not declare.
  const path: string = join(import.meta.dirname, '..', 'server', 'api', ...route)
  const handler = ((await import(/* @vite-ignore */ path)) as { default: (event: H3Event) => Promise<T> }).default
  return handler({ __query: {} } satisfies FakeEvent as unknown as H3Event)
}
const dashboard = () => answer<DashboardPayload>('dashboard.get.ts')
const list = () => answer<DraftsResponse>('drafts', 'index.get.ts')

beforeEach(() => {
  vi.stubGlobal('defineEventHandler', <T>(h: T) => h)
  vi.stubGlobal('getCurrentGp', async () => 'XXVIII')
  vi.stubGlobal('listAvailableGps', () => ['XXVIII'])
  vi.stubGlobal('getDraftsForGp', async () => ({ items: [OPEN, TABLED, CLOSED] }))
  vi.stubGlobal('reconcileActive', <T>(item: T) => item)
  vi.stubGlobal('withinBudget', <T>(promise: Promise<T>) => promise)
  vi.stubGlobal('getStationMapForGp', stationMap)
  vi.stubGlobal('getRoutesReachForGp', async () => null)
  vi.stubGlobal('euMarkersForList', async () => null)
  vi.stubGlobal('namedInRvWithin', async () => null)
  vi.stubGlobal('getAntraegeForGp', async () => [])
  stationMap.mockImplementation(async () => CHAINS)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the open drafts of /api/dashboard', () => {
  it('carry the chain the list\'s rows carry, and draw the same stations', async () => {
    const open = (await dashboard()).open
    const rows = (await list()).items
    expect(open.map((d) => d.inr)).toEqual([180, 181])
    for (const d of open) {
      const row = rows.find((r) => r.inr === d.inr)!
      expect(d.chain).toEqual(row.chain)
      expect(pathOfDraft(d)).toEqual(pathOfDraft(row))
    }
    expect(open.map((d) => entryPathDe(pathOfDraft(d)))).toEqual([
      'Erreicht: Entwurf. Derzeit: Begutachtung. Ausstehend: Regierungsvorlage, Parlament, Bundesgesetzblatt.',
      'Erreicht: Entwurf, Regierungsvorlage. Derzeit: Begutachtung, Parlament. Ausstehend: Bundesgesetzblatt.',
    ])
  })

  it('come without one while the map is cold: all of them, after the list\'s budget, their stations unknown', async () => {
    vi.useFakeTimers()
    // A cold build: it answers long after the budget.
    stationMap.mockImplementation(() => new Promise((resolve) => { setTimeout(() => resolve(CHAINS), 35_000) }))
    const answered = vi.fn()
    const pending = dashboard().then((d) => { answered(); return d })
    await vi.advanceTimersByTimeAsync(2_400)
    expect(answered).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    const { open } = await pending
    expect(open.map((d) => [d.inr, d.chain])).toEqual([[180, undefined], [181, undefined]])
    for (const d of open) {
      expect(entryPathDe(pathOfDraft(d))).toBe('Erreicht: Entwurf. Derzeit: Begutachtung. Unbekannt: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
    }
  })

  // docs/decisions/foundations.md, „What fills the heap is copies of an entry":
  // an answer that waits for a slow read holds of the map only what it needs.
  // Read beside list 81, the whole period's chains stood in every waiting
  // answer while list 81 was slow (branch review, 28.12.2026).
  it('ask for the map once their rows are known, and keep of it the open rows\' chains alone', async () => {
    let listed!: (value: { items: DraftSummary[] }) => void
    vi.stubGlobal('getDraftsForGp', () => new Promise((resolve) => { listed = resolve }))
    stationMap.mockClear()
    const pending = dashboard()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(stationMap).not.toHaveBeenCalled()
    listed({ items: [OPEN, TABLED, CLOSED] })
    const { open } = await pending
    expect(open.map((d) => [d.inr, d.chain?.station])).toEqual([[180, 'begutachtung'], [181, 'rv']])
    // What the budgeted read hands on: no chain of a draft that was not asked for.
    // By a computed path, as the handlers: the module names an auto-import.
    const path: string = join(import.meta.dirname, '..', 'server', 'utils', 'parliament', 'draftChains.ts')
    const { readChainsOf } = (await import(/* @vite-ignore */ path)) as { readChainsOf: (gp: string, inrs: readonly number[], gpEnded: boolean) => Promise<Record<number, DraftChain> | null> }
    expect(await readChainsOf('XXVIII', [180, 181, 999], false)).toEqual({ 180: CHAINS[180], 181: CHAINS[181] })
  })

  it('come without one where the map failed', async () => {
    stationMap.mockImplementation(async () => { throw new Error('upstream') })
    expect((await dashboard()).open.map((d) => d.chain)).toEqual([undefined, undefined])
  })

  it('a draft carried over from the period before never gets the chain of its number in this one', async () => {
    const carried = draftSummary({ gp: 'XXVII', inr: 181, citation: '181/ME', active: true, deadline: '2027-01-10' })
    vi.mocked(getCarryOverDrafts).mockResolvedValueOnce([carried])
    const { open } = await dashboard()
    expect(open.map((d) => [d.gp, d.inr, d.chain?.rvCitation])).toEqual([['XXVII', 181, undefined], ['XXVIII', 180, null], ['XXVIII', 181, '700 d.B.']])
    expect(entryPathDe(pathOfDraft(open[0]!))).toContain('Unbekannt: Regierungsvorlage')
    // Nor does the answer build a second map for it: a cold one takes 35 seconds.
    expect(stationMap.mock.calls.map(([gp]) => gp)).not.toContain('XXVII')
  })
})
