import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LawDiffResponse, LawStationId, ProcedureRoot, TextComparisonResponse, TextComparisonRow } from '../shared/types'
import { afterMovingOf } from '../shared/utils/antragAfterMoving'
import { afterMovingFromOutcomes, afterMovingLiveKey, outcomeOfDiff, toShared } from '../server/utils/parliament/antragAfterMovingOutcome'
import { clearNitroCache, nitroCachedFunction } from './helpers/nitroCache'

/**
 * „Gesetzestext seit der Einbringung" counted live (22.12.2026,
 * `server/utils/parliament/antragAfterMovingLive.ts`): the steps the script
 * and the list share, the two caches' keys and what each keeps. The comparison
 * (`getRootLawDiff`) and what the motion's Textgegenüberstellung is read
 * through are mocked; nothing here asks a source.
 */

type CacheOptions = { getKey?: (...a: never[]) => string; validate?: (e: { value?: unknown; mtime?: number }) => boolean; name: string; base?: string; swr?: boolean }
type Cached = (...a: unknown[]) => Promise<{ value: unknown; complete: boolean }>
/** Each cached function by its name: the options as the module declares them, what it hands the cache (`complete` included), and itself behind a cache that keeps as Nitro's does. */
const cached = new Map<string, { options: CacheOptions; read: Cached; kept: Cached }>()
vi.stubGlobal('defineCachedFunction', (fn: Cached, options: CacheOptions) => {
  cached.set(options.name, { options, read: fn, kept: nitroCachedFunction(fn, options as Parameters<typeof nitroCachedFunction>[1]) as Cached })
  return fn
})

const diffs = new Map<string, LawDiffResponse | Error>()
const calls: string[] = []
vi.mock('../server/utils/diff/lawDiffService', () => ({
  getRootLawDiff: vi.fn(async (_root: ProcedureRoot, from: LawStationId, to: LawStationId) => {
    calls.push(`${from}>${to}`)
    const d = diffs.get(`${from}>${to}`)
    if (!d || d instanceof Error) throw d ?? new Error('not mocked')
    return d
  }),
}))

/** The motion's Textgegenüberstellung as its three sources answer it: listed by Parliament, the page's reading, the laws it amends. */
const annex: { listed: 'html' | 'pdf' | null | Error; comparison: Partial<TextComparisonResponse> | Error; createsNewLaw: boolean | Error } = { listed: null, comparison: {}, createsNewLaw: false }
const annexCalls: string[] = []
function answer<T>(name: string, root: ProcedureRoot, value: T | Error): T {
  annexCalls.push(`${name} ${root.ityp}/${root.inr}`)
  if (value instanceof Error) throw value
  return value
}
vi.mock('../server/utils/annex/annexSource', () => ({
  parliamentAnnex: vi.fn(async (gp: string, inr: number, ityp: ProcedureRoot['ityp']) => {
    const listed = answer('listed', { gp, inr, ityp }, annex.listed)
    const link = { label: 'Textgegenüberstellung', url: 'https://www.parlament.gv.at/dokument/x' }
    return { html: listed === 'html' ? link : null, pdf: listed ? link : null }
  }),
}))
vi.mock('../server/utils/parliament/vorlageTexts', () => ({
  getVorlageTextComparison: vi.fn(async (root: ProcedureRoot) => answer('comparison', root, annex.comparison)),
}))
vi.mock('../server/utils/lawtext/amendedLawsService', () => ({
  getRootAmendedLaws: vi.fn(async (root: ProcedureRoot) => ({ createsNewLaw: answer('laws', root, annex.createsNewLaw) })),
}))

const { countAfterMovingLive, countAsMovedLive, measureAfterMoving } = await import('../server/utils/parliament/antragAfterMovingLive')
const comparisonCache = cached.get('antrag-after-moving-live')!
const asMovedCache = cached.get('antrag-as-moved-live')!

const STATIONS = [
  { id: 'antrag', comparable: true },
  { id: 'ausschuss', comparable: true },
  { id: 'plenum', comparable: true },
] as LawDiffResponse['stations']

function diff(from: LawStationId, to: LawStationId, o: { total: number; inserted: number; removed?: number; otherText?: number; ids?: string[] } | { reason: string; stations?: LawDiffResponse['stations'] }): LawDiffResponse {
  const base = {
    gp: 'XXVIII', inr: 900, from, to, fromDocument: null, toDocument: null, fromSource: null, toSource: null,
    lawsOnlyInTo: [], lawsOnlyInFrom: [], lawsOutsideDraft: [], addedLaws: [], droppedLaws: [],
    bundledWithOtherDrafts: false, otherDrafts: [], largerAct: null,
  }
  if ('reason' in o) {
    return { ...base, available: false, unavailableReason: o.reason, stations: o.stations ?? STATIONS, stats: { total: 0, unchanged: 0, changed: 0, editorial: 0, inserted: 0, removed: 0 }, units: [] } as unknown as LawDiffResponse
  }
  const ids = o.ids ?? Array.from({ length: o.total }, (_, i) => `Z${i + 1}`)
  const removed = o.removed ?? 0
  const otherText = o.otherText ?? 0
  const kindAt = (i: number) => {
    if (i < o.inserted) return { change: 'inserted' }
    if (i < o.inserted + removed) return { change: 'removed' }
    return i < o.inserted + removed + otherText ? { change: 'changed', otherText: true, fromId: `Z${i}` } : { change: 'unchanged' }
  }
  return {
    ...base,
    available: true,
    unavailableReason: null,
    stations: STATIONS,
    stats: { total: o.total, unchanged: o.total - o.inserted - removed - otherText, changed: otherText, editorial: 0, inserted: o.inserted, removed },
    units: ids.map((id, i) => ({ id, ...kindAt(i) })),
  } as unknown as LawDiffResponse
}

const NO_BGBL = 'Noch nicht kundgemacht.'

beforeEach(() => {
  diffs.clear()
  calls.length = 0
  Object.assign(annex, { listed: null, comparison: {}, createsNewLaw: false })
  annexCalls.length = 0
  clearNitroCache()
})

describe('measureAfterMoving: the steps the script and the list share', () => {
  it('compares the text as moved with each later station, then the committee\'s with the plenary\'s', async () => {
    diffs.set('antrag>ausschuss', diff('antrag', 'ausschuss', { total: 5, inserted: 3 }))
    diffs.set('antrag>plenum', diff('antrag', 'plenum', { total: 6, inserted: 4 }))
    diffs.set('antrag>bgbl', diff('antrag', 'bgbl', { reason: NO_BGBL }))
    diffs.set('ausschuss>plenum', diff('ausschuss', 'plenum', { total: 6, inserted: 1 }))
    const m = await measureAfterMoving({ gp: 'XXVIII', ityp: 'A', inr: 900 }, false)
    expect(calls).toEqual(['antrag>ausschuss', 'antrag>plenum', 'antrag>bgbl', 'ausschuss>plenum'])
    // The same fact the shared rule gives from the outcomes, as the script's file holds it.
    expect(m.fact).toEqual(afterMovingOf(
      { ausschuss: toShared(m.at.ausschuss), plenum: toShared(m.at.plenum), bgbl: toShared(m.at.bgbl) },
      toShared(m.committeeToPlenary!),
    ))
    expect(m.fact).toMatchObject({ kind: 'compared', to: 'plenum', unitsMoved: 2, unitsNow: 6, inserted: 4, insertedBy: { ausschuss: 3, plenum: 1 } })
  })

  it('asks no committee-to-plenary pair where the committee published no changed text', async () => {
    diffs.set('antrag>ausschuss', diff('antrag', 'ausschuss', { reason: 'Kein Ausschusstext.', stations: STATIONS.filter((s) => s.id !== 'ausschuss') }))
    diffs.set('antrag>plenum', diff('antrag', 'plenum', { total: 4, inserted: 2 }))
    diffs.set('antrag>bgbl', diff('antrag', 'bgbl', { reason: NO_BGBL }))
    const m = await measureAfterMoving({ gp: 'XXVIII', ityp: 'A', inr: 900 }, false)
    expect(calls).not.toContain('ausschuss>plenum')
    expect(m.committeeToPlenary).toBeNull()
    expect(m.fact).toMatchObject({ kind: 'compared', insertedBy: { ausschuss: 0, plenum: 2 } })
  })

  it('moves a committee\'s motion as its own text, with no committee step after it', async () => {
    diffs.set('rv>plenum', diff('rv', 'plenum', { total: 6, inserted: 2 }))
    diffs.set('rv>bgbl', diff('rv', 'bgbl', { reason: NO_BGBL }))
    const m = await measureAfterMoving({ gp: 'XXVIII', ityp: 'I', inr: 817 }, false)
    expect(calls).toEqual(['rv>plenum', 'rv>bgbl'])
    expect(m.at.ausschuss).toMatchObject({ kind: 'absent' })
    expect(m.committeeToPlenary).toBeNull()
    expect(m.fact).toMatchObject({ kind: 'compared', to: 'plenum', inserted: 2, insertedBy: { ausschuss: 0, plenum: 2 } })
  })

  it('writes a promulgated motion whose record links no later text as a gap, never „no later text"', async () => {
    const absent = { reason: 'Kein späterer Text.', stations: STATIONS.filter((s) => s.id === 'antrag') }
    for (const to of ['ausschuss', 'plenum', 'bgbl'] as const) diffs.set(`antrag>${to}`, diff('antrag', to, absent))
    expect((await measureAfterMoving({ gp: 'XXVII', ityp: 'A', inr: 900 }, false)).fact).toEqual({ kind: 'noLaterText' })
    expect((await measureAfterMoving({ gp: 'XXVII', ityp: 'A', inr: 900 }, true)).fact).toMatchObject({ kind: 'gap', reason: expect.stringMatching(/^Nicht lesbar: der Text der Kundmachung/) })
  })

  it('gives no fact where a source did not answer', async () => {
    diffs.set('antrag>ausschuss', diff('antrag', 'ausschuss', { total: 5, inserted: 3 }))
    diffs.set('antrag>plenum', new Error('502'))
    diffs.set('antrag>bgbl', diff('antrag', 'bgbl', { reason: NO_BGBL }))
    const m = await measureAfterMoving({ gp: 'XXVIII', ityp: 'A', inr: 900 }, false)
    expect(m.at.plenum).toMatchObject({ kind: 'error' })
    expect(m.fact).toBeNull()
  })
})

describe('measureAfterMoving: the motion\'s own Textgegenüberstellung', () => {
  const root: ProcedureRoot = { gp: 'XXVIII', ityp: 'A', inr: 900 }
  const annexRow = (para: string, over: Partial<TextComparisonRow> = {}) => ({
    kind: 'pair', law: 'A', heading: null, gld: null, para, paraAfter: para, current: 'alt', proposed: 'neu', change: 'changed',
    elided: false, segments: null, editorial: false, elisionRange: false, check: 'verified', owesCheck: true, ...over,
  }) as TextComparisonRow
  const readable = { available: true, unavailableReason: null, rows: [annexRow('§ 1'), annexRow('§ 1', { change: 'inserted' }), annexRow('§ 2', { change: 'inserted', check: 'unchecked' })] }
  /** A decided motion with a comparison: the fact it has without a Textgegenüberstellung. */
  const compared = async () => {
    diffs.set('antrag>ausschuss', diff('antrag', 'ausschuss', { reason: 'Kein Ausschusstext.', stations: STATIONS.filter((s) => s.id !== 'ausschuss') }))
    diffs.set('antrag>plenum', diff('antrag', 'plenum', { total: 4, inserted: 2 }))
    diffs.set('antrag>bgbl', diff('antrag', 'bgbl', { reason: NO_BGBL }))
    return (await measureAfterMoving(root, false)).fact
  }

  it('counts it beside the comparison, in §§ as the page does', async () => {
    const plain = await compared()
    Object.assign(annex, { listed: 'html', comparison: readable })
    const m = await measureAfterMoving(root, false)
    expect(m.asMovedNote).toBe('counted')
    expect(m.fact).toEqual({ ...plain, asMoved: { inserted: 1, removed: 0, changed: 1, editorial: 0, withheld: 0, unchecked: 1, unconfirmed: 0 } })
  })

  it('says why there are no counts, and leaves the fact as it is', async () => {
    const plain = await compared()
    const UNREAD = 'Nicht lesbar: Die Textgegenüberstellung zu diesem Antrag ließ sich nicht auslesen.'
    const cases: [Partial<typeof annex>, string, string | null][] = [
      [{ listed: null }, 'none-published', null],
      [{ listed: 'pdf', comparison: { available: false, unavailableReason: UNREAD, rows: [] } }, 'unreadable', UNREAD],
      [{ listed: 'html', comparison: readable, createsNewLaw: true }, 'new-law', null],
      [{ listed: 'html', comparison: { ...readable, rows: [annexRow('§ 1', { change: 'unchanged' })] } }, 'no-change', null],
    ]
    for (const [state, note, reason] of cases) {
      Object.assign(annex, { listed: null, comparison: {}, createsNewLaw: false }, state)
      expect(await measureAfterMoving(root, false), note).toMatchObject({ asMovedNote: note, asMovedReason: reason })
      const { fact } = await measureAfterMoving(root, false)
      expect(fact, note).toEqual(plain)
      expect(fact, note).not.toHaveProperty('asMoved')
    }
  })

  it('fetches nothing for a motion Parliament lists none for', async () => {
    await compared()
    expect(annexCalls).toEqual(['listed A/900'])
  })

  it('keeps the fact whole where a source fails', async () => {
    const plain = await compared()
    for (const failing of [{ listed: new Error('502') }, { listed: 'html', comparison: new Error('502') }, { listed: 'html', comparison: readable, createsNewLaw: new Error('502') }]) {
      Object.assign(annex, { listed: null, comparison: {}, createsNewLaw: false }, failing)
      expect(await measureAfterMoving(root, false)).toMatchObject({ fact: plain, asMovedNote: 'error', asMovedReason: '502' })
    }
  })

  it('reads nothing of it where the comparison alone is asked for', async () => {
    const plain = await compared()
    annexCalls.length = 0
    // A Textgegenüberstellung that never answers: the comparison is not held up by it.
    Object.assign(annex, { listed: 'html', comparison: new Promise(() => {}) })
    const m = await measureAfterMoving(root, false, { withAsMoved: false })
    expect(m).toMatchObject({ fact: plain, asMovedNote: 'not-asked', asMovedReason: null })
    expect(m.fact).not.toHaveProperty('asMoved')
    expect(annexCalls).toEqual([])
  })

  it('asks for none beside a committee\'s motion, nor where there is no comparison', async () => {
    annex.listed = 'html'
    diffs.set('rv>plenum', diff('rv', 'plenum', { total: 6, inserted: 2 }))
    diffs.set('rv>bgbl', diff('rv', 'bgbl', { reason: NO_BGBL }))
    const motion = await measureAfterMoving({ gp: 'XXVIII', ityp: 'I', inr: 817 }, false)
    expect(motion).toMatchObject({ fact: { kind: 'compared' }, asMovedNote: 'not-asked' })
    expect(motion.fact).not.toHaveProperty('asMoved')
    const absent = { reason: 'Kein späterer Text.', stations: STATIONS.filter((s) => s.id === 'antrag') }
    for (const to of ['ausschuss', 'plenum', 'bgbl'] as const) diffs.set(`antrag>${to}`, diff('antrag', to, absent))
    expect(await measureAfterMoving(root, false)).toMatchObject({ fact: { kind: 'noLaterText' }, asMovedNote: 'not-asked' })
    expect(annexCalls).toEqual([])
  })

  it('counts the comparison live without it: the same fact, kept for the day, whatever became of it', async () => {
    const plain = await compared()
    for (const state of [{ listed: new Error('502') }, { listed: 'html', comparison: new Promise(() => {}) }, { listed: 'html', comparison: readable }]) {
      Object.assign(annex, { listed: null, comparison: {}, createsNewLaw: false }, state)
      annexCalls.length = 0
      expect((await countAfterMovingLive('XXVIII', 'initiativantrag', 900, null))!.fact).toEqual(plain)
      expect((await comparisonCache.read('XXVIII', 'initiativantrag', 900, null)).complete).toBe(true)
      expect(annexCalls).toEqual([])
    }
  })

  it('counts it live on its own, as the script does, and asks for no comparison', async () => {
    await compared()
    Object.assign(annex, { listed: 'html', comparison: readable })
    const script = await measureAfterMoving(root, false)
    calls.length = 0
    const live = await countAsMovedLive('XXVIII', 900)
    expect(live).toEqual({ inserted: 1, removed: 0, changed: 1, editorial: 0, withheld: 0, unchecked: 1, unconfirmed: 0 })
    expect(script.fact).toMatchObject({ asMoved: live })
    expect(calls).toEqual([])
  })

  it('asks a source that failed again after five minutes, and keeps every other answer for the day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = Date.now()
    /** Reads it at `minutes` past the start: what it gave, and whether the sources were asked for it. */
    const at = async (minutes: number) => {
      vi.setSystemTime(start + minutes * 60_000)
      annexCalls.length = 0
      const { value } = await asMovedCache.kept('XXVIII', 900)
      return { value, asked: annexCalls.length > 0 }
    }
    try {
      Object.assign(annex, { listed: 'html', comparison: new Error('502') })
      expect(await at(0)).toEqual({ value: null, asked: true })
      expect(await at(4)).toEqual({ value: null, asked: false })
      annex.comparison = readable
      expect(await at(6)).toMatchObject({ value: { inserted: 1, changed: 1 }, asked: true })
      expect(await at(6 + 23 * 60)).toMatchObject({ value: { inserted: 1, changed: 1 }, asked: false })
      const lasting: Partial<typeof annex>[] = [
        { listed: null },
        { listed: 'html', comparison: { available: false, unavailableReason: 'Nicht lesbar: …', rows: [] } },
        { listed: 'html', comparison: readable, createsNewLaw: true },
        { listed: 'html', comparison: { ...readable, rows: [annexRow('§ 1', { change: 'unchanged' })] } },
      ]
      for (const state of lasting) {
        clearNitroCache()
        Object.assign(annex, { listed: null, comparison: {}, createsNewLaw: false }, state)
        expect(await at(0)).toEqual({ value: null, asked: true })
        expect(await at(23 * 60)).toEqual({ value: null, asked: false })
        expect((await at(25 * 60)).asked).toBe(true)
      }
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('outcomeOfDiff', () => {
  it('tells a station that does not exist from one whose text could not be compared', () => {
    expect(outcomeOfDiff(diff('antrag', 'bgbl', { reason: NO_BGBL }), 'antrag', 'bgbl')).toEqual({ kind: 'absent', reason: NO_BGBL })
    const pdf = [{ id: 'antrag', comparable: true }, { id: 'plenum', comparable: false }] as LawDiffResponse['stations']
    expect(outcomeOfDiff(diff('antrag', 'plenum', { reason: 'Nur PDF.', stations: pdf }), 'antrag', 'plenum')).toEqual({ kind: 'pdf', reason: 'Nur PDF.' })
    expect(outcomeOfDiff(diff('antrag', 'plenum', { reason: 'Kein Antragstext.', stations: pdf.slice(1) }), 'antrag', 'plenum')).toEqual({ kind: 'unreadable', reason: 'Kein Antragstext.' })
  })

  it('maps onto the fact as the shared rule reads it', () => {
    const o = outcomeOfDiff(diff('antrag', 'bgbl', { total: 4, inserted: 1 }), 'antrag', 'bgbl')
    const absent = { kind: 'absent', reason: '–' } as const
    expect(afterMovingFromOutcomes({ ausschuss: absent, plenum: absent, bgbl: o }, null)).toMatchObject({ kind: 'compared', to: 'bgbl', unitsMoved: 3, unitsNow: 4, inserted: 1 })
  })

  it('counts another text in a dropped one\'s place as the comparison names it, a change', () => {
    expect(outcomeOfDiff(diff('antrag', 'bgbl', { total: 4, inserted: 1, otherText: 1 }), 'antrag', 'bgbl')).toMatchObject({ stats: { total: 4, changed: 1, inserted: 1, removed: 0 }, fromUnits: 3, toUnits: 4, inserted: [{ change: 'inserted' }] })
  })
})

describe('the live count\'s cache', () => {
  it('keys by the Antrag and its Kundmachung, so a later one is counted afresh', () => {
    expect(comparisonCache.options.getKey).toBe(afterMovingLiveKey)
    const before = afterMovingLiveKey('XXVIII', 'initiativantrag', 900, null)
    const after = afterMovingLiveKey('XXVIII', 'initiativantrag', 900, 'BGBl. I Nr. 12/2026')
    expect(before).toBe('XXVIII-A-900-none')
    // A committee's motion 900 d.B. is another item than Antrag 900/A.
    expect(afterMovingLiveKey('XXVIII', 'ausschussantrag', 900, null)).toBe('XXVIII-I-900-none')
    expect(after).not.toBe(before)
    expect(after).toMatch(/^[A-Za-z0-9-]+$/)
    expect(afterMovingLiveKey('XXVIII', 'initiativantrag', 900, 'BGBl. I Nr. 13/2026')).not.toBe(after)
    expect(afterMovingLiveKey('XXVIII', 'initiativantrag', 901, null)).not.toBe(before)
  })

  it('keys the Textgegenüberstellung by the Antrag alone: no Kundmachung changes it', () => {
    const key = asMovedCache.options.getKey as (...a: unknown[]) => string
    expect(key('XXVIII', 900)).toMatch(/^[A-Za-z0-9-]+$/)
    expect(key('XXVIII', 901)).not.toBe(key('XXVIII', 900))
    expect(key('XXVII', 900)).not.toBe(key('XXVIII', 900))
    expect(key('XXVIII', 900, 'BGBl. I Nr. 12/2026')).toBe(key('XXVIII', 900))
  })

  it('keeps no count a source failed for, and dates a kept one', async () => {
    diffs.set('antrag>ausschuss', new Error('502'))
    diffs.set('antrag>plenum', diff('antrag', 'plenum', { total: 4, inserted: 2 }))
    diffs.set('antrag>bgbl', diff('antrag', 'bgbl', { reason: NO_BGBL }))
    expect(await countAfterMovingLive('XXVIII', 'initiativantrag', 900, null)).toBeNull()
    // Kept five minutes, so a failing source is not asked on every view; then asked again.
    expect(comparisonCache.options.validate!({ value: { value: null, complete: false }, mtime: Date.now() })).toBe(true)
    expect(comparisonCache.options.validate!({ value: { value: null, complete: false }, mtime: Date.now() - 6 * 60_000 })).toBe(false)
    diffs.set('antrag>ausschuss', diff('antrag', 'ausschuss', { reason: 'Kein Ausschusstext.', stations: STATIONS.filter((s) => s.id !== 'ausschuss') }))
    const live = await countAfterMovingLive('XXVIII', 'initiativantrag', 900, null)
    expect(live).toMatchObject({ fact: { kind: 'compared', inserted: 2 }, on: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
    expect(comparisonCache.options.validate!({ value: { value: live, complete: true } })).toBe(true)
  })

  it('gives no count where RIS names the Kundmachung and the comparison has no BGBl yet', async () => {
    diffs.set('antrag>ausschuss', diff('antrag', 'ausschuss', { reason: 'Kein Ausschusstext.', stations: STATIONS.filter((s) => s.id !== 'ausschuss') }))
    diffs.set('antrag>plenum', diff('antrag', 'plenum', { total: 4, inserted: 2 }))
    diffs.set('antrag>bgbl', diff('antrag', 'bgbl', { reason: NO_BGBL }))
    expect(await countAfterMovingLive('XXVIII', 'initiativantrag', 900, null)).toMatchObject({ fact: { kind: 'compared', to: 'plenum' } })
    expect(await countAfterMovingLive('XXVIII', 'initiativantrag', 900, 'BGBl. I Nr. 12/2026')).toBeNull()
  })

  it('shows the gap of a promulgated Antrag whose record links no later text, as the script writes it, without keeping it for the day', async () => {
    const absent = { reason: 'Kein späterer Text.', stations: STATIONS.filter((st) => st.id === 'antrag') }
    for (const to of ['ausschuss', 'plenum', 'bgbl'] as const) diffs.set(`antrag>${to}`, diff('antrag', to, absent))
    const live = await countAfterMovingLive('XXVII', 'initiativantrag', 900, 'BGBl. I Nr. 7/2025')
    expect(live).toMatchObject({ fact: { kind: 'gap', reason: expect.stringMatching(/^Nicht lesbar: der Text der Kundmachung/) } })
  })
})
