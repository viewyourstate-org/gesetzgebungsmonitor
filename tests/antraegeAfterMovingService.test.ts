import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProcedureRoot, TextComparisonRow } from '../shared/types'
import type { AfterMoving } from '../shared/utils/antragAfterMoving'
import { ANTRAG_AFTER_MOVING } from '../server/utils/parliament/antragAfterMovingFile'

/**
 * `/api/antraege` and „Gesetzestext seit der Einbringung" (22.12.2026): the
 * file's entry where it holds one, the live count only where it does not
 * and only in a period it counts, and a count that did not come leaves the
 * row null. Parliament, RIS and the live count are mocked; where the two
 * parts of a live count meet the list's wait, the live count is the real one
 * over sources that take their time (`sources`).
 */

vi.stubGlobal('defineCachedFunction', (fn: unknown) => fn)
vi.stubGlobal('DERIVED_CACHE', '/derived')

const LIVE: AfterMoving = { kind: 'compared', to: 'plenum', unitsMoved: 2, unitsNow: 5, inserted: 3, changed: 0, editorial: 0, removed: 0, lawsDropped: 0, lawsAdded: 0, insertedBy: { ausschuss: 3, plenum: 0 }, unit: 'anweisung' }

const state = {
  rows: [] as unknown[],
  /** The period's items (list 101): the committee's motions among them. */
  items: [] as unknown[],
  /** Antrag numbers whose live count fails (a source did not answer). */
  failing: new Set<number>(),
  /** Records by Antrag number; an Antrag without one throws, as a source that did not answer. */
  records: new Map<number, string>(),
  /** Antrag numbers whose live count never answers. */
  hanging: new Set<number>(),
}

/** The sources under the real live count (`countForReal`), each taking its time. */
const sources = {
  countForReal: false,
  /** How long one comparison of two stations takes, ms; a count makes three. */
  diffMs: 0,
  /** Whether Parliament lists a Textgegenüberstellung for the motions, and how long reading one takes, ms. */
  annexListed: false,
  annexMs: 0,
  /** The motions whose Textgegenüberstellung was asked for, the ones being read now, and the most at once. */
  annexAsked: [] as number[],
  annexRunning: 0,
  annexMost: 0,
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

vi.mock('../server/utils/parliament/drafts', () => ({
  getCurrentGp: vi.fn(async () => 'XXVIII'),
  getAntraegeForGp: vi.fn(async () => state.rows),
  getItemsForGp: vi.fn(async () => state.items),
  getGegenstand: vi.fn(async (_gp: string, _ityp: string, inr: number) => {
    const description = state.records.get(inr)
    if (description === undefined) throw new Error('not answered')
    return { content: { status: { description } } }
  }),
}))
vi.mock('../server/utils/ris/bgblService', () => ({ getBgblTeil1Year: vi.fn(async () => []) }))
vi.mock('../server/utils/parliament/stationMap', () => ({ getStationMapForGp: vi.fn(async () => ({})) }))
vi.mock('../server/utils/parliament/antragStatementCounts', () => ({ getAntragStatementCounts: vi.fn(async () => ({ tooMany: false, counts: {} })) }))
vi.mock('../server/utils/parliament/antragAfterMovingLive', async (importOriginal) => {
  const real = await importOriginal<typeof import('../server/utils/parliament/antragAfterMovingLive')>()
  return {
    ...real,
    countAfterMovingLive: vi.fn((...args: Parameters<typeof real.countAfterMovingLive>) => {
      const inr = args[2]
      if (state.hanging.has(inr)) return new Promise(() => {})
      if (sources.countForReal) return real.countAfterMovingLive(...args)
      return Promise.resolve(state.failing.has(inr) ? null : { fact: LIVE, on: '2026-12-22' })
    }),
  }
})
/** Text as moved → Plenarfassung: four units, two of them new. No other later text exists. */
vi.mock('../server/utils/diff/lawDiffService', () => ({
  getRootLawDiff: vi.fn(async (_root: ProcedureRoot, from: string, to: string) => {
    await wait(sources.diffMs)
    const stations = [{ id: from, comparable: true }, { id: 'plenum', comparable: true }]
    if (to !== 'plenum') return { available: false, unavailableReason: 'Kein Text.', stations }
    const units = ['inserted', 'inserted', 'unchanged', 'unchanged'].map((change, i) => ({ id: `Z${i + 1}`, change }))
    return { available: true, stations, stats: { total: 4, unchanged: 2, changed: 0, editorial: 0, inserted: 2, removed: 0 }, lawsOnlyInTo: [], lawsOnlyInFrom: [], addedLaws: [], units }
  }),
}))
vi.mock('../server/utils/annex/annexSource', () => ({
  parliamentAnnex: vi.fn(async () => ({ html: sources.annexListed ? { label: 'Textgegenüberstellung', url: 'https://www.parlament.gv.at/dokument/x' } : null, pdf: null })),
}))
vi.mock('../server/utils/lawtext/amendedLawsService', () => ({ getRootAmendedLaws: vi.fn(async () => ({ createsNewLaw: false })) }))
/** One § with a change, after `annexMs`. */
vi.mock('../server/utils/parliament/vorlageTexts', () => ({
  getVorlageTextComparison: vi.fn(async (root: ProcedureRoot) => {
    sources.annexAsked.push(root.inr)
    sources.annexMost = Math.max(sources.annexMost, ++sources.annexRunning)
    await wait(sources.annexMs)
    sources.annexRunning--
    const row = {
      kind: 'pair', law: 'A', heading: null, gld: null, para: '§ 1', paraAfter: '§ 1', current: 'alt', proposed: 'neu', change: 'changed',
      elided: false, segments: null, editorial: false, elisionRange: false, check: 'verified', owesCheck: true,
    } as TextComparisonRow
    return { available: true, unavailableReason: null, rows: [row] }
  }),
}))

const { getAntraege } = await import('../server/utils/parliament/antraegeService')
const { countAfterMovingLive } = vi.mocked(await import('../server/utils/parliament/antragAfterMovingLive'))

/** A row of list 101 whose vote carried in an ended period: decided without a record to read. */
const decided = (gp: string, inr: number) => ({ gp, inr, citation: `${inr}/A`, title: 'T', date: '2022-01-01', status: '5', parliamentUrl: '', voteCarried: true, moverClubs: null })

const XXVII = ANTRAG_AFTER_MOVING.XXVII!.initiativantrag!
const filed = Number(Object.keys(XXVII.entries)[0])
const notFiled = 999_999

/** A row erledigt without a carried vote: only its record tells whether it was decided. */
const erledigt = (gp: string, inr: number) => ({ ...decided(gp, inr), voteCarried: false })
/** A committee's motion of list 101 whose vote carried in an ended period. */
const motion = (gp: string, inr: number) => ({ ...decided(gp, inr), citation: `${inr} d.B.`, doktyp: 'BUA', vhg: '' })

beforeEach(() => {
  state.items = []
  state.failing.clear()
  state.records.clear()
  state.hanging.clear()
  Object.assign(sources, { countForReal: false, diffMs: 0, annexListed: false, annexMs: 0, annexAsked: [], annexRunning: 0, annexMost: 0 })
  countAfterMovingLive.mockClear()
})

describe('getAntraege: the file for the past, live for the rest', () => {
  it('takes the file\'s entry where it holds one, and counts live only where it does not', async () => {
    state.rows = [decided('XXVII', filed), decided('XXVII', notFiled)]
    const r = await getAntraege('XXVII')
    expect(countAfterMovingLive.mock.calls.map((c) => c[2])).toEqual([notFiled])
    const byInr = new Map(r.items.map((a) => [a.inr, a]))
    expect(byInr.get(filed)!.afterMoving).toEqual(XXVII.entries[String(filed)])
    expect(byInr.get(filed)!.afterMovingCountedOn).toBeUndefined()
    expect(byInr.get(notFiled)!.afterMoving).toEqual(LIVE)
    expect(byInr.get(notFiled)!.afterMovingCountedOn).toBe('2026-12-22')
    expect(r.afterMovingMeasured).toBe(XXVII.measured)
  })

  it('says on a decided row that the Bundesgesetzblatt was read, and nothing where it was not', async () => {
    state.rows = [decided('XXVII', notFiled)]
    expect((await getAntraege('XXVII')).items[0]).toMatchObject({ state: 'decided', bgblRead: true })
    // RIS does not answer: `decided` is then also what a promulgated Antrag reads.
    const { getBgblTeil1Year } = await import('../server/utils/ris/bgblService')
    vi.mocked(getBgblTeil1Year).mockRejectedValueOnce(new Error('RIS'))
    const unread = await getAntraege('XXVII')
    expect(unread.bgblUnread).toBe(true)
    expect(unread.items[0]).not.toHaveProperty('bgblRead')
    // A period that ended before the Bundesgesetzblatt in RIS begins was never read.
    state.rows = [decided('XXI', 5)]
    expect((await getAntraege('XXI')).items[0]).not.toHaveProperty('bgblRead')
  })

  it('leaves the row without a fact where the live count did not come', async () => {
    state.rows = [decided('XXVII', notFiled)]
    state.failing.add(notFiled)
    const [row] = (await getAntraege('XXVII')).items
    expect(row!.afterMoving).toBeNull()
    expect(row!.afterMovingCountedOn).toBeUndefined()
  })

  it('counts nothing live in a period the file does not hold', async () => {
    state.rows = [decided('XXV', 5)]
    const r = await getAntraege('XXV')
    expect(countAfterMovingLive).not.toHaveBeenCalled()
    expect(r.items[0]!.afterMoving).toBeNull()
    expect(r.afterMovingMeasured).toBeNull()
  })

  it('counts an Antrag its record shows decided once the record is read, and none whose record did not come', async () => {
    state.rows = [erledigt('XXVII', notFiled), erledigt('XXVII', notFiled + 1)]
    state.records.set(notFiled, 'Beschlossen im Nationalrat')
    const r = await getAntraege('XXVII')
    expect(countAfterMovingLive.mock.calls.map((c) => c[2])).toEqual([notFiled])
    const byInr = new Map(r.items.map((a) => [a.inr, a]))
    expect(byInr.get(notFiled)!.state).toBe('decided')
    expect(byInr.get(notFiled)!.afterMoving).toEqual(LIVE)
    expect(byInr.get(notFiled + 1)!.afterMoving).toBeUndefined()
  })

  it('answers without a count that does not come in time', async () => {
    vi.useFakeTimers()
    try {
      state.rows = [decided('XXVII', notFiled), decided('XXVII', notFiled + 1)]
      state.hanging.add(notFiled)
      const pending = getAntraege('XXVII')
      await vi.advanceTimersByTimeAsync(7_000)
      const byInr = new Map((await pending).items.map((a) => [a.inr, a]))
      expect(byInr.get(notFiled)!.afterMoving).toBeNull()
      expect(byInr.get(notFiled + 1)!.afterMoving).toEqual(LIVE)
    } finally {
      vi.useRealTimers()
    }
  })

  it('counts a decided committee\'s motion the file holds nothing for as its own kind, read or not', async () => {
    state.rows = []
    state.items = [motion('XXVII', 888_881), motion('XXVII', 888_882)]
    state.records.set(888_881, 'Beschlossen im Nationalrat')
    const r = await getAntraege('XXVII')
    expect(countAfterMovingLive.mock.calls.map((c) => [c[1], c[2]])).toEqual([['ausschussantrag', 888_881], ['ausschussantrag', 888_882]])
    const rows = r.items.filter((a) => a.kind === 'ausschussantrag')
    expect(rows.map((a) => [a.inr, a.afterMoving, a.afterMovingCountedOn])).toEqual([[888_882, LIVE, '2026-12-22'], [888_881, LIVE, '2026-12-22']])
  })
})

/**
 * A live count has two parts, each with a cache and a pool of its own: the
 * comparison, the row's second line, and what the motion changed when it was
 * moved, read from its Textgegenüberstellung, the first (`asMoved`). The wait
 * for both is 6 s from the records on.
 */
describe('getAntraege: the two parts of a live count', () => {
  const SINCE = { kind: 'compared', to: 'plenum', unitsMoved: 2, unitsNow: 4, inserted: 2 }
  const AS_MOVED = { inserted: 0, removed: 0, changed: 1, editorial: 0, withheld: 0, unchecked: 0, unconfirmed: 0 }
  /** The rows as the list has them once its wait is over, by number. */
  const answered = async (gp = 'XXVII') => {
    const pending = getAntraege(gp)
    await vi.advanceTimersByTimeAsync(7_000)
    return new Map((await pending).items.map((a) => [a.inr, a]))
  }

  beforeEach(() => {
    vi.useFakeTimers()
    Object.assign(sources, { countForReal: true, annexListed: true })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('hands over a finished comparison while the Textgegenüberstellung is still being read', async () => {
    state.rows = [decided('XXVII', notFiled)]
    // The comparison is there after 4.2 s, the Textgegenüberstellung long after the wait.
    Object.assign(sources, { diffMs: 1_400, annexMs: 20_000 })
    const row = (await answered()).get(notFiled)!
    expect(sources.annexAsked).toEqual([notFiled])
    expect(row.afterMoving).toMatchObject(SINCE)
    expect(row.afterMoving).not.toHaveProperty('asMoved')
    expect(row.afterMovingCountedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('adds what the motion changed when it was moved as it arrives, whatever else is still out', async () => {
    state.rows = [decided('XXVII', notFiled), decided('XXVII', notFiled + 1)]
    state.hanging.add(notFiled)
    sources.annexMs = 4_000
    const rows = await answered()
    expect(rows.get(notFiled)!.afterMoving).toBeNull()
    expect(rows.get(notFiled + 1)!.afterMoving).toMatchObject({ ...SINCE, asMoved: AS_MOVED })
  })

  it('reads two Textgegenüberstellungen at a time, past the wait too', async () => {
    // Two decided by list 101, three by their records: one pool for both.
    const inrs = [0, 1, 2, 3, 4].map((n) => notFiled + n)
    state.rows = inrs.map((inr, i) => (i < 2 ? decided('XXVII', inr) : erledigt('XXVII', inr)))
    for (const inr of inrs.slice(2)) state.records.set(inr, 'Beschlossen im Nationalrat')
    sources.annexMs = 10_000
    const rows = await answered()
    expect(sources.annexMost).toBe(2)
    for (const inr of inrs) expect(rows.get(inr)!.afterMoving).toMatchObject(SINCE)
    // What did not come in time goes on into its cache, two at a time still.
    await vi.advanceTimersByTimeAsync(60_000)
    expect([...sources.annexAsked].sort((a, b) => a - b)).toEqual(inrs)
    expect(sources.annexMost).toBe(2)
  })

  it('asks for no Textgegenüberstellung of a committee\'s motion, nor without a comparison', async () => {
    state.rows = [decided('XXVII', notFiled)]
    state.items = [motion('XXVII', 888_881)]
    state.records.set(888_881, 'Beschlossen im Nationalrat')
    expect((await answered()).get(888_881)!.afterMoving).toMatchObject(SINCE)
    expect(sources.annexAsked).toEqual([notFiled])
    sources.annexAsked = []
    sources.countForReal = false
    state.failing.add(notFiled)
    expect((await answered()).get(notFiled)!.afterMoving).toBeNull()
    expect(sources.annexAsked).toEqual([])
  })
})
