/**
 * Steiermark's lists while a read of them is under way (31.12.2026): after a
 * restart, and where the memory gave an entry's room to another, the Land
 * was gone from every list until PALLAST had been asked again, one request
 * every ten seconds. The last whole reading on disk stands meanwhile
 * (`stmkHeldDrafts`). Nothing is cached here, so every read is a cold one.
 */
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation } from '../shared/types'
import { waitingForFresh } from '../server/utils/cache/stale'
import { STMK_PACER, STMK_PERIODS, stmkNumber, type StmkPeriod } from '../server/utils/laender/steiermark'
import { stmkPastDrafts } from '../server/utils/laender/stmkPastStore'

const HOUR = 60 * 60 * 1000
const RUNNING = '94033248-0d80-41f9-a9e5-708aa66e43c7'
const FILED_TODAY = '41497f29-6621-46c1-a75c-43ca65dfcc56'
const never = () => new Promise<never>(() => {})
const search = vi.fn<() => Promise<unknown>>()
const ANSWERS: Record<string, (url: string) => Promise<unknown>> = {
  'land-stmk-search': () => search(),
  'land-stmk-listed-detail': async (url) => ({ uuid: url.slice(-RUNNING.length), type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'Entwurf eines Gesetzes', tsSubmit: '30.12.2026 11:17:48', datEvaluation: '30.01.2027 23:59:59', attachments: [] }),
  'land-stmk-landtag-index': async () => ({ entwuerfe: [], vorlagen: [], finds: {} }),
}
vi.stubGlobal('defineCachedFunction', <A extends unknown[], T>(fn: (...args: A) => Promise<T>, opts: { name: string }) =>
  (...args: A): Promise<T> => (ANSWERS[opts.name] ? ANSWERS[opts.name]!(args[0] as string) as Promise<T> : fn(...args)))
const asked = vi.fn(never)
vi.stubGlobal('fetch', asked)
vi.mock('../server/utils/laender/lgblIndex', () => ({ fetchDraftLgblIndex: async () => [], olderDecidedAt: vi.fn(), lgblRecord: vi.fn() }))
vi.mock('../server/utils/laender/texts/kundmachung', () => ({ RESOLVED: {}, resolveKundmachung: async () => ({ value: null, complete: true }) }))
const { readLaenderInWindow } = await import('../server/utils/laender/sources')

const CLOSED = STMK_PERIODS.filter((p) => p.key)
const refOf = (period: StmkPeriod) => (period.early ? '3ABCFC6C16116BA2E0530B16010A0287' : `569af1a4-93f5-4285-bef6-4ef9de12a0${period.key}`)
const idOf = (period: StmkPeriod) => `stmk-${stmkNumber(refOf(period), period)}`
const draftOf = (period: StmkPeriod): LandConsultation => ({ id: idOf(period), land: 'stmk', kind: 'gesetz', title: `Entwurf ${period.gp}`, startedAt: '2012-03-01', deadline: '2012-04-01', url: 'u', documents: [], active: false })

const list = async (status: 'all' | 'open' = 'all') => {
  const { items, sources } = await readLaenderInWindow({ from: '2008-10-28', to: null }, status, ['stmk'])
  return { ids: items.map((d) => d.id).sort(), source: sources[0]! }
}
const WHOLE = [`stmk-${RUNNING}`, ...CLOSED.map(idOf)].sort()

describe('Steiermark\'s lists while they are read again', () => {
  let dir: string
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T12:00:00Z') })
    dir = mkdtempSync(join(tmpdir(), 'stmk-held-'))
    vi.stubEnv('BM_STATE_DIR', dir)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(STMK_PACER, 'turn').mockResolvedValue()
    asked.mockClear()
    search.mockReset().mockResolvedValue([{ uuid: RUNNING, type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'Entwurf eines Gesetzes' }])
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  })
  const readClosed = async () => { for (const p of CLOSED) await stmkPastDrafts([refOf(p)], p, async () => draftOf(p)) }

  it('asks for no closed period that was read whole within the week', async () => {
    await readClosed()
    expect((await list()).ids).toEqual(WHOLE)
    expect(asked).not.toHaveBeenCalled()
  })

  it('stand with the running period\'s last whole reading, on every list, for a day', async () => {
    await readClosed()
    await list()
    search.mockImplementation(never)
    vi.setSystemTime(Date.now() + 23 * HOUR)
    for (const status of ['all', 'open'] as const) {
      const { ids, source } = await list(status)
      expect(ids).toEqual(status === 'all' ? WHOLE : [`stmk-${RUNNING}`])
      expect(source).toMatchObject({ state: 'ok' })
    }
    vi.setSystemTime(Date.now() + 2 * HOUR)
    expect((await list()).source).toMatchObject({ state: 'unavailable', reading: true })
  })

  it('stand while a closed period is asked for again after its week', async () => {
    await readClosed()
    vi.setSystemTime(Date.now() + 8 * 24 * HOUR)
    const { ids, source } = await list()
    expect(ids).toEqual(WHOLE)
    expect(source).toMatchObject({ state: 'ok' })
    expect(source).not.toHaveProperty('unreadEntries')
    expect(asked).toHaveBeenCalled()
  })

  it('wait for the read where the server itself asks, so its archive misses no draft of the day', async () => {
    await readClosed()
    await list()
    const row = (uuid: string) => ({ uuid, type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'Entwurf eines Gesetzes' })
    search.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve([row(RUNNING), row(FILED_TODAY)]), 400)))
    expect((await list('open')).ids).toEqual([`stmk-${RUNNING}`])
    for (const status of ['open', 'all'] as const) expect((await waitingForFresh(() => list(status))).ids).toContain(`stmk-${FILED_TODAY}`)
  })

  it('lack the Land where nothing was ever read whole, and say that it is being read', async () => {
    search.mockImplementation(never)
    expect((await list()).source).toMatchObject({ state: 'unavailable', reading: true })
    expect(readdirSync(dir)).toEqual([])
  })
})
