/**
 * What the service makes of a register's read (`antraegeService.ts`): a
 * motion the register still shows as open after its period (30.12.2026).
 * The reader is a stub, the caches and RIS stay out.
 */
import { describe, expect, it, vi } from 'vitest'
import type { LandAntragRead } from '../server/utils/laender/antraege/common'

const { items } = vi.hoisted(() => ({ items: [] as LandAntragRead[] }))

vi.hoisted(() => {
  Object.assign(globalThis, { defineCachedFunction: (fn: unknown) => fn })
})
vi.mock('../server/utils/laender/sources', () => ({ landJoins: async () => null }))
vi.mock('../server/utils/laender/lgblIndex', () => ({ fetchLgblIndex: async () => [] }))
vi.mock('../server/utils/laender/bgldLandtagStore', () => ({ BGLD_LANDTAG_PACER: {} }))
vi.mock('../server/utils/laender/antraege/index', () => ({
  LAND_ANTRAG_READERS: { bgld: { land: 'bgld', floor: 22, read: async () => ({ items, completeFrom: null }), idOfRoute: () => null, periodsOfId: (id: string) => [id.startsWith('22-') ? 22 : 23] } },
}))

const { findLandAntrag } = await import('../server/utils/laender/antraege/antraegeService')

const motion = (id: string, over: Partial<LandAntragRead>): LandAntragRead => ({
  land: 'bgld', id, number: id, period: 'XXII. GP', title: 'Gesetz, mit dem das Burgenländische Landes-Rechnungshof-Gesetz geändert wird', date: '2023-05-25', clubs: ['FPÖ'],
  state: 'open', stateLabel: 'Im Ausschuss vertagt', stateDate: '2023-06-14', committee: 'Rechtsausschuss', url: 'https://www.example.invalid/', lgbl: null, textUrl: null, decidedTextUrl: null, ...over,
})

describe('a motion after its Landtag period', () => {
  it('is no longer open: what became of it the register does not say', async () => {
    items.splice(0, items.length, motion('22-1460', {}), motion('22-1498', { state: 'decided', stateLabel: 'angenommen' }), motion('2100-0530', {}))
    expect((await findLandAntrag('bgld', '22-1460'))?.found).toMatchObject({ state: 'unknown', stateLabel: 'Im Ausschuss vertagt' })
    expect((await findLandAntrag('bgld', '22-1498'))?.found.state).toBe('decided')
    // The running period's stays open.
    expect((await findLandAntrag('bgld', '2100-0530'))?.found.state).toBe('open')
  })
})
