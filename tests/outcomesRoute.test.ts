import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClosedOutcome, DashboardOutcomes, DraftSummary, MotionPath, NamedInRv } from '../shared/types'
import type { OtherRvIndex } from '../server/utils/parliament/heldInRv'
import { HELD_IN_RV } from '../shared/utils/heldInRvTable'
import { draftSummary } from './helpers/builders'

/**
 * `GET /api/dashboard/outcomes`: what a draft without a Vorlage of its own
 * says on `/bund` (31.12.2026). The gates are the list's and the draft
 * page's: „genannt" beside no motion at all, „enthalten" beside one that
 * carries a part, nothing beside one that carries the draft.
 *
 * The handler runs for real; the period, the records, the motion routes and
 * the index are given.
 */

/** A motion that carries a quarter of the draft (`carriesDraft`), and one that carries it. */
const motion = (inr: number, draftShare: number): MotionPath => ({
  motion: { citation: `${inr}/A`, inr, title: `Antrag ${inr}`, einlangen: '2026-05-20', bgblNumber: 'Bundesgesetzblatt I Nr. 50/2026' },
  draftShare,
  motionShare: 0.9,
  duringFrist: false,
})
const rows: DraftSummary[] = [104, 105, 106, 107].map((inr) => draftSummary({ inr, citation: `${inr}/ME`, active: false }))

vi.mock('../server/utils/parliament/rankedPeriod', () => ({ getRankedPeriod: vi.fn(async () => ({ gp: 'XXVIII', items: rows })) }))
vi.mock('../server/utils/parliament/routePathsService', () => ({ routePathsWithin: vi.fn(async () => ({ paths: { 105: motion(262, 0.25), 107: motion(263, 0.9) } })) }))

const NAMED = { rv: { citation: '298 d.B.' } } as NamedInRv
const HELD = { ...HELD_IN_RV.XXVIII![104]!, rv: { ...HELD_IN_RV.XXVIII![104]!.rv, citation: '900 d.B.' } }
const index = vi.fn(async (): Promise<OtherRvIndex | null> => null)

const outcomes = async (): Promise<Record<number, ClosedOutcome>> => {
  // By a computed path: the handler names auto-imports the tools project does not declare.
  const path: string = '../server/api/dashboard/outcomes.get'
  const handler = ((await import(/* @vite-ignore */ path)) as { default: () => Promise<DashboardOutcomes> }).default
  return Object.fromEntries((await handler()).rankedOutcomes.map((o) => [o.inr, o]))
}

beforeEach(() => {
  vi.stubGlobal('defineEventHandler', <T>(h: T) => h)
  vi.stubGlobal('getCurrentGp', async () => 'XXVIII')
  vi.stubGlobal('getDraftOutcome', async () => ({ rvCitation: null, bgblNumber: null }))
  vi.stubGlobal('namedInRvWithin', index)
})
afterEach(() => {
  vi.unstubAllGlobals()
  index.mockReset()
})

describe('a ranked draft without a Vorlage of its own', () => {
  it('names the Vorlage that names it, but not beside a motion that carries a part', async () => {
    index.mockResolvedValue({ named: { 105: NAMED, 106: NAMED }, held: {} })
    const o = await outcomes()
    expect(o[106]!.namedInRvCitation).toBe('298 d.B.')
    expect(o[105]!.namedInRvCitation).toBeUndefined()
  })
  it('names the Vorlage that holds its text, beside such a motion too', async () => {
    index.mockResolvedValue({ named: null, held: { 105: HELD, 107: HELD } })
    const o = await outcomes()
    expect(o[105]!.heldInRvCitation).toBe('900 d.B.')
    // 107's motion carries the draft: its law is the end of the chain.
    expect(o[107]).toMatchObject({ bgblNumber: 'Bundesgesetzblatt I Nr. 50/2026', chain: { motionCitation: '263/A' } })
    expect(o[107]!.heldInRvCitation).toBeUndefined()
  })
  it('reads the measured table while the index is not there, and says nothing of the others', async () => {
    index.mockResolvedValue(null)
    const o = await outcomes()
    expect(o[104]!.heldInRvCitation).toBe('523 d.B.')
    expect(o[106]).toMatchObject({ rvCitation: null, bgblNumber: null })
    expect(o[106]!.heldInRvCitation).toBeUndefined()
  })
})
