import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EuConsultation, EuDirectiveForm } from '../shared/types/eu'
import { clearNitroCache, nitroCachedFunction } from './helpers/nitroCache'

/**
 * The consultations behind adopted acts, kept once proven
 * (`server/utils/eu/consultationService.ts`): what the file answers without
 * the portal, what the nightly run asks, and when it stops. The portal and
 * the Cellar are fakes; the file is a real one in a folder of its own.
 */

const dir = mkdtempSync(join(tmpdir(), 'eu-konsultation-'))
vi.stubEnv('BM_STATE_DIR', dir)
afterAll(() => {
  vi.unstubAllEnvs()
  rmSync(dir, { recursive: true, force: true })
})

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.mock('../server/utils/laender/session', () => ({ SitePacer: class { async turn() {} } }))
vi.mock('../server/utils/upstream/fetch', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../server/utils/upstream/fetch')>()),
  upstreamJson: vi.fn(),
}))
vi.mock('../server/utils/eu/cellarService', () => ({ directivesToTranspose: vi.fn(), railOf: vi.fn() }))

const { upstreamJson, UpstreamHttpError } = vi.mocked(await import('../server/utils/upstream/fetch'))
const { directivesToTranspose, railOf } = vi.mocked(await import('../server/utils/eu/cellarService'))

const fixture = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/eu-portal/${name}.json`, import.meta.url), 'utf8'))
/** The service as a process that just started has it: nothing in memory but what is on disk. */
const restarted = async () => {
  vi.resetModules()
  return import('../server/utils/eu/consultationService')
}

const SLAPP = { celex: '32024L1069', com: 'COM(2022) 177' }
let asked: string[] = []
/** The portal: it knows COM(2022)177 and answers any other number as told. */
function portal(other: () => unknown = () => ({ initiativeResultDtoPage: { content: [], totalElements: 0 } })) {
  upstreamJson.mockImplementation(async (url: string) => {
    asked.push(url)
    if (url.includes('groupInitiatives/13192')) return fixture('initiative-13192')
    if (decodeURIComponent(url).includes('COM(2022)177')) return fixture('suche-COM-2022-177')
    return other()
  })
}
/** The Cellar: these directives, each with its one proposal. */
function cellar(acts: { celex: string; com: string | null; form?: EuDirectiveForm }[]) {
  directivesToTranspose.mockResolvedValue(acts.map(({ celex, form = 'richtlinie' }) => ({ celex, form, title: null, deadline: '2026-05-07', otherDates: [], applicationDates: [] })))
  railOf.mockImplementation(async (celex) => {
    const com = acts.find((a) => a.celex === celex)?.com ?? null
    return { adoptedBy: 'parlament-rat', procedure: { proposals: [{ reference: com, date: null }], events: [] } } as unknown as Awaited<ReturnType<typeof railOf>>
  })
}

let warn: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  rmSync(join(dir, 'eu-konsultation'), { recursive: true, force: true })
  asked = []
  clearNitroCache()
  vi.clearAllMocks()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
})

describe('a proven consultation', () => {
  it('is kept for good: after a restart neither the page nor the run asks the portal again', async () => {
    portal()
    cellar([SLAPP])
    const first = await restarted()
    expect(await first.readConsultationsAhead()).toEqual({ total: 1, settled: 0, read: 1, failed: 0, stopped: false })
    expect(asked.length).toBeGreaterThan(0)

    asked = []
    clearNitroCache()
    const later = await restarted()
    expect([...await later.provenConsultations()]).toEqual([SLAPP.celex])
    expect(await later.consultationOfAct(SLAPP.celex, [SLAPP.com])).toMatchObject({ state: 'gefunden', reference: 'COM(2022)177' })
    expect(await later.readConsultationsAhead()).toMatchObject({ settled: 1, read: 0 })
    expect(asked).toEqual([])
  })

  it('enters the file from the act\'s page too', async () => {
    portal()
    const { consultationOfAct, provenConsultations } = await restarted()
    expect([...await provenConsultations()]).toEqual([])
    await consultationOfAct(SLAPP.celex, [SLAPP.com])
    expect([...await provenConsultations()]).toEqual([SLAPP.celex])
    expect([...await (await restarted()).provenConsultations()]).toEqual([SLAPP.celex])
  })

  it('leaves nobody\'s name on disk', async () => {
    portal()
    await (await restarted()).consultationOfAct(SLAPP.celex, [SLAPP.com])
    const file = readFileSync(join(dir, 'eu-konsultation', 'akte.json'), 'utf8')
    expect(file).toContain('COM(2022)177')
    expect(file).not.toMatch(/author|surveyContact|@/i)
  })
})

describe('an answer that proves nothing', () => {
  const OTHER = { celex: '32025L1237', com: 'COM(2025) 106' }

  it('is no proof, and is asked again after a month, not the next night', async () => {
    portal()
    cellar([OTHER])
    const { ASK_AGAIN_MS, isSettled, provenConsultations, readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead()).toMatchObject({ read: 1, failed: 0 })
    expect([...await provenConsultations()]).toEqual([])
    expect(await readConsultationsAhead()).toMatchObject({ settled: 1, read: 0 })
    const fact: EuConsultation = { state: 'nicht-gefunden', reference: 'COM(2025)106', exhaustive: true }
    const entry = { fingerprint: OTHER.celex, readAt: '2027-01-01T00:00:00.000Z', fact }
    const at = Date.parse(entry.readAt)
    expect([isSettled(entry, at + ASK_AGAIN_MS - 1), isSettled(entry, at + ASK_AGAIN_MS), isSettled(undefined, at)]).toEqual([true, false, false])
  })

  it('does not keep the page from asking the portal itself', async () => {
    portal()
    cellar([OTHER])
    const { consultationOfAct, readConsultationsAhead } = await restarted()
    await readConsultationsAhead()
    asked = []
    clearNitroCache()
    expect(await consultationOfAct(OTHER.celex, [OTHER.com])).toMatchObject({ state: 'nicht-gefunden' })
    expect(asked).toHaveLength(1)
  })

  it('is also a period the portal does not have: found, and still unproven', async () => {
    const { isProven } = await restarted()
    const found = (feedbackEnd: string | null, stage: string): EuConsultation => ({
      state: 'gefunden', reference: 'COM(2022)177',
      initiative: { id: 1, title: null, url: '', publications: [{ stage, type: null, reference: null, published: null, feedbackEnd, feedbackCount: null, feedbackStatus: null }] },
    })
    expect([isProven(found('2022-01-10', 'OPC_LAUNCHED')), isProven(found(null, 'OPC_LAUNCHED')), isProven(found('2022-06-29', 'ADOPTION_WORKFLOW'))]).toEqual([true, false, false])
  })
})

describe('the run ahead', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ celex: `32024L010${i}`, com: `COM(2023) ${i + 1}` }))

  it('takes a number the portal refuses for an answer, and goes on', async () => {
    portal(() => { throw new UpstreamHttpError(406, 'x') })
    cellar([...many.slice(0, 4), SLAPP])
    const { provenConsultations, readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead()).toEqual({ total: 5, settled: 0, read: 5, failed: 0, stopped: false })
    expect([...await provenConsultations()]).toEqual([SLAPP.celex])
  })

  it('stops at a portal that is down after three, keeps nothing of it, and says so once', async () => {
    portal(() => { throw new UpstreamHttpError(503, 'x') })
    cellar(many)
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead()).toEqual({ total: 8, settled: 0, read: 0, failed: 3, stopped: true })
    expect(asked).toHaveLength(3)
    expect(warn.mock.calls).toEqual([['[eu-konsultation] 3 von 8 nicht gelesen, abgebrochen:', 'HTTP 503']])
    // The next night begins where this one broke off.
    portal()
    expect(await readConsultationsAhead()).toMatchObject({ settled: 0, read: 8 })
  })

  it('asks nothing for the Commission\'s own directives, nor where the Cellar gives no list', async () => {
    portal()
    cellar([{ celex: '32024L1262', com: null, form: 'delegierte-richtlinie' }, { celex: '32024L0001', com: null, form: 'durchfuehrungsrichtlinie' }])
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead()).toMatchObject({ total: 0 })
    directivesToTranspose.mockResolvedValue(null)
    expect(await readConsultationsAhead()).toMatchObject({ total: 0, failed: 0 })
    expect(railOf).not.toHaveBeenCalled()
    expect(asked).toEqual([])
  })

  it('runs once at a time', async () => {
    portal()
    cellar([SLAPP])
    const { readConsultationsAhead } = await restarted()
    const [a, b] = await Promise.all([readConsultationsAhead(), readConsultationsAhead()])
    expect(a).toBe(b)
    expect(directivesToTranspose).toHaveBeenCalledTimes(1)
  })

  it('reads a broken file as none', async () => {
    portal()
    await (await restarted()).consultationOfAct(SLAPP.celex, [SLAPP.com])
    writeFileSync(join(dir, 'eu-konsultation', 'akte.json'), '{')
    expect([...await (await restarted()).provenConsultations()]).toEqual([])
  })
})
