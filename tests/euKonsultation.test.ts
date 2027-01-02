import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { EuActRail, EuConsultation, EuDirectiveForm } from '../shared/types/eu'
import { clearNitroCache, nitroCachedFunction } from './helpers/nitroCache'

/**
 * The consultations behind adopted acts, kept once proven
 * (`server/utils/eu/consultationService.ts`): what the file answers without
 * the portal, what the run ahead asks, and when it stops. The portal and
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
/** What the Cellar says of an act with this one proposal. */
const railWith = (com: string | null) => ({ adoptedBy: 'parlament-rat', procedure: { proposals: [{ reference: com, date: null }], events: [] } }) as unknown as EuActRail
/** How long a page waits here: long enough for fakes that answer at once. */
const BUDGET = 1_000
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
  railOf.mockImplementation(async (celex) => railWith(acts.find((a) => a.celex === celex)?.com ?? null))
}

let warn: ReturnType<typeof vi.spyOn>
let info: ReturnType<typeof vi.spyOn>
beforeEach(() => {
  rmSync(join(dir, 'eu-konsultation'), { recursive: true, force: true })
  asked = []
  clearNitroCache()
  vi.clearAllMocks()
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  info = vi.spyOn(console, 'info').mockImplementation(() => {})
})

describe('a proven consultation', () => {
  it('is kept for good: after a restart neither the page nor the run asks the portal again', async () => {
    portal()
    cellar([SLAPP])
    const first = await restarted()
    expect(await first.readConsultationsAhead([])).toEqual({ total: 1, settled: 0, read: 1, failed: 0, stopped: null })
    expect(asked.length).toBeGreaterThan(0)

    asked = []
    clearNitroCache()
    const later = await restarted()
    expect([...await later.provenConsultations()]).toEqual([SLAPP.celex])
    expect(await later.consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)).toMatchObject({ state: 'gefunden', reference: 'COM(2022)177' })
    expect(await later.readConsultationsAhead([])).toMatchObject({ settled: 1, read: 0 })
    expect(asked).toEqual([])
  })

  it('enters the file from the act\'s page too', async () => {
    portal()
    const { consultationOfAct, provenConsultations } = await restarted()
    expect([...await provenConsultations()]).toEqual([])
    await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
    expect([...await provenConsultations()]).toEqual([SLAPP.celex])
    expect([...await (await restarted()).provenConsultations()]).toEqual([SLAPP.celex])
  })

  it('leaves nobody\'s name on disk', async () => {
    portal()
    await (await restarted()).consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
    const file = readFileSync(join(dir, 'eu-konsultation', 'akte.json'), 'utf8')
    expect(file).toContain('COM(2022)177')
    // The portal's record does carry them — otherwise this test proves nothing.
    const raw = fixture('initiative-13192') as { publications: Record<string, unknown>[] }
    const personal = raw.publications.flatMap((p) => [p.authorName, p.authorSurname, p.authorMail, p.authorPhoneNumber, p.surveyContactMail]).filter((v): v is string => typeof v === 'string' && v.length > 0)
    expect(personal.length).toBeGreaterThanOrEqual(16)
    for (const value of personal) expect(file).not.toContain(value)
    expect(file).not.toMatch(/author|surveyContact|@/i)
  })

  it('stands on the page where the Cellar does not name the proposals', async () => {
    portal()
    const { consultationOfAct } = await restarted()
    expect(await consultationOfAct(SLAPP.celex, null, BUDGET)).toBeNull()
    await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
    expect(await consultationOfAct(SLAPP.celex, null, BUDGET)).toMatchObject({ state: 'gefunden' })
    expect(await consultationOfAct(SLAPP.celex, { ...railWith(null), adoptedBy: 'kommission' }, BUDGET)).toBeNull()
  })

  describe('read while a period of the initiative still ran', () => {
    // The last period of this initiative, the one on the proposal, ended on 29.06.2022.
    beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2022-06-29T10:00:00Z') }) })
    afterEach(() => { vi.useRealTimers() })

    it('is asked again by the page, until the period is over', async () => {
      portal()
      const { consultationOfAct } = await restarted()
      await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
      vi.setSystemTime(Date.parse('2022-06-30T10:00:00Z'))
      for (const requests of [2, 0]) {
        asked = []
        clearNitroCache()
        await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
        expect(asked).toHaveLength(requests)
      }
    })

    it('still stands where the portal does not answer, or not in time', async () => {
      portal()
      const { consultationOfAct } = await restarted()
      await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
      clearNitroCache()
      upstreamJson.mockRejectedValue(new UpstreamHttpError(503, 'x'))
      expect(await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)).toMatchObject({ state: 'gefunden' })
      upstreamJson.mockReturnValue(new Promise(() => {}))
      expect(await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), 5)).toMatchObject({ state: 'gefunden' })
    })
  })
})

describe('an answer that proves nothing', () => {
  const OTHER = { celex: '32025L1237', com: 'COM(2025) 106' }

  it('is „ungelesen" where the portal does not answer in time', async () => {
    upstreamJson.mockReturnValue(new Promise(() => {}))
    const { consultationOfAct } = await restarted()
    expect(await consultationOfAct(OTHER.celex, railWith(OTHER.com), 5)).toEqual({ state: 'ungelesen', reference: null })
  })

  it('is no proof, and is asked again after a month, not the next night', async () => {
    portal()
    cellar([OTHER])
    const { ASK_AGAIN_MS, isSettled, provenConsultations, readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toMatchObject({ read: 1, failed: 0 })
    expect([...await provenConsultations()]).toEqual([])
    expect(await readConsultationsAhead([])).toMatchObject({ settled: 1, read: 0 })
    const fact: EuConsultation = { state: 'nicht-gefunden', reference: 'COM(2025)106', exhaustive: true }
    const entry = { fingerprint: OTHER.celex, readAt: '2027-01-01T00:00:00.000Z', fact }
    const at = Date.parse(entry.readAt)
    expect([isSettled(entry, at + ASK_AGAIN_MS - 1), isSettled(entry, at + ASK_AGAIN_MS), isSettled(undefined, at)]).toEqual([true, false, false])
  })

  it('is not even asked for without the proposal\'s number: the next night asks the Cellar again, and then the portal', async () => {
    portal()
    cellar([{ ...SLAPP, com: null }])
    const { provenConsultations, readConsultationsAhead } = await restarted()
    await readConsultationsAhead([])
    expect(asked).toEqual([])
    cellar([SLAPP])
    expect(await readConsultationsAhead([])).toMatchObject({ settled: 0, read: 1 })
    expect([...await provenConsultations()]).toEqual([SLAPP.celex])
  })

  it('does not keep the page from asking the portal itself', async () => {
    portal()
    cellar([OTHER])
    const { consultationOfAct, readConsultationsAhead } = await restarted()
    await readConsultationsAhead([])
    asked = []
    clearNitroCache()
    expect(await consultationOfAct(OTHER.celex, railWith(OTHER.com), BUDGET)).toMatchObject({ state: 'nicht-gefunden' })
    expect(asked).toHaveLength(1)
  })

  it('is also a period the portal does not have: found, and still unproven', async () => {
    const { isProven } = await restarted()
    const found = (feedbackEnd: string | null, stage: string): EuConsultation => ({
      state: 'gefunden', reference: 'COM(2022)177',
      initiative: { id: 1, title: null, url: '', publications: [{ stage, type: null, reference: null, published: null, feedbackEnd, feedbackCount: null, feedbackStatus: null }] },
    })
    expect([isProven(found('2022-01-10', 'OPC_LAUNCHED')), isProven(found(null, 'OPC_LAUNCHED'))]).toEqual([true, false])
    // The period on the draft of an act or on the proposal is another station's; a word the monitor does not know proves nothing.
    for (const stage of ['ADOPTION_WORKFLOW', 'ISC_WORKFLOW', 'NEU_BENANNT']) expect(isProven(found('2022-06-29', stage))).toBe(false)
  })
})

describe('the run ahead', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ celex: `32024L010${i}`, com: `COM(2023) ${i + 1}` }))

  it('takes a number the portal refuses for an answer, and goes on', async () => {
    portal(() => { throw new UpstreamHttpError(406, 'x') })
    cellar([...many.slice(0, 4), SLAPP])
    const { provenConsultations, readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toEqual({ total: 5, settled: 0, read: 5, failed: 0, stopped: null })
    expect([...await provenConsultations()]).toEqual([SLAPP.celex])
  })

  it('stops at a portal that is down after three, keeps nothing of it, and says so once', async () => {
    portal(() => { throw new UpstreamHttpError(503, 'x') })
    cellar(many)
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toEqual({ total: 8, settled: 0, read: 0, failed: 3, stopped: '3 Fehler in Folge' })
    expect(asked).toHaveLength(3)
    expect(info.mock.calls).toEqual([['[eu-konsultation] 0 von 8 Rechtsakten gelesen, 0 Nummern abgelehnt']])
    expect(warn.mock.calls).toEqual([['[eu-konsultation] 3 nicht gelesen, abgebrochen (3 Fehler in Folge):', 'HTTP 503']])
    // The next night begins where this one broke off.
    portal()
    expect(await readConsultationsAhead([])).toMatchObject({ settled: 0, read: 8 })
  })

  it('asks last what failed before, so three that always fail keep nobody else from being read', async () => {
    portal()
    cellar(many)
    const broken = new Set(many.slice(0, 3).map((a) => a.celex))
    const answering = railOf.getMockImplementation()!
    railOf.mockImplementation(async (celex) => (broken.has(celex) ? null : answering(celex)))
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toMatchObject({ read: 0, failed: 3, stopped: '3 Fehler in Folge' })
    expect(warn.mock.calls.at(-1)).toEqual(['[eu-konsultation] 3 nicht gelesen, abgebrochen (3 Fehler in Folge):', 'Cellar: kein Verfahren gelesen'])
    expect(await readConsultationsAhead([])).toMatchObject({ settled: 0, read: 5, failed: 3 })
  })

  it('takes a portal that refuses every number for a refusal of the monitor, and notes nothing', async () => {
    portal(() => { throw new UpstreamHttpError(406, 'x') })
    cellar(many)
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toEqual({ total: 8, settled: 0, read: 0, failed: 5, stopped: 'das Portal lehnt jede Nummer ab' })
    expect(asked).toHaveLength(5)
    portal()
    expect(await readConsultationsAhead([])).toMatchObject({ settled: 0, read: 8 })
  })

  it('does not take numbers it knows to be refused for a refusal of the monitor', async () => {
    const refusing = () => { throw new UpstreamHttpError(406, 'x') }
    portal(refusing)
    cellar([SLAPP, ...many])
    const { ASK_AGAIN_MS, readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toMatchObject({ read: 9, failed: 0, stopped: null })
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + ASK_AGAIN_MS })
    expect(await readConsultationsAhead([])).toMatchObject({ settled: 1, read: 8, failed: 0, stopped: null })
    vi.useRealTimers()
  })

  it.each([403, 429])('stops at once at a portal that turns the monitor away (HTTP %i)', async (status) => {
    portal(() => { throw new UpstreamHttpError(status, 'x') })
    cellar(many)
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toMatchObject({ read: 0, failed: 1, stopped: 'das Portal weist den Monitor ab' })
    expect(asked).toHaveLength(1)
  })

  it('asks for the acts of the map\'s lists after the directives, each once', async () => {
    portal()
    cellar([SLAPP])
    const { readConsultationsAhead } = await restarted()
    const act = (celex: string, title: string | null = null) => ({ celex, title })
    expect(await readConsultationsAhead([
      act('32022R2065'),
      act(SLAPP.celex),
      // Older than the portal, and an act of the Commission: neither has anything to ask for.
      act('32016R0679'),
      act('32024R1000', 'Delegierte Verordnung (EU) 2024/1000 der Kommission vom 1. März 2024 zur Ergänzung'),
    ])).toMatchObject({ total: 2, read: 2 })
    expect(railOf.mock.calls.map(([celex]) => celex)).toEqual([SLAPP.celex, '32022R2065'])
  })

  it('asks nothing for the Commission\'s own directives', async () => {
    portal()
    cellar([{ celex: '32024L1262', com: null, form: 'delegierte-richtlinie' }, { celex: '32024L0001', com: null, form: 'durchfuehrungsrichtlinie' }])
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([])).toMatchObject({ total: 0 })
    expect(railOf).not.toHaveBeenCalled()
    expect(asked).toEqual([])
    expect(info).not.toHaveBeenCalled()
  })

  it('reads the map\'s acts where the Cellar gives no list of directives, and says so', async () => {
    portal()
    cellar([])
    directivesToTranspose.mockResolvedValue(null)
    const { readConsultationsAhead } = await restarted()
    expect(await readConsultationsAhead([{ celex: SLAPP.celex, title: null }])).toMatchObject({ total: 1, read: 1, failed: 0 })
    expect(warn.mock.calls).toEqual([['[eu-konsultation] Cellar: Liste der Richtlinien nicht gelesen']])
  })

  it('never replaces a proof a page filed meanwhile', async () => {
    portal()
    cellar([SLAPP, many[0]!])
    upstreamJson.mockRejectedValueOnce(new UpstreamHttpError(406, 'x'))
    const { consultationOfAct, provenConsultations, readConsultationsAhead } = await restarted()
    const answering = railOf.getMockImplementation()!
    railOf.mockImplementation(async (celex) => {
      if (celex !== SLAPP.celex) await consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
      return answering(celex)
    })
    await readConsultationsAhead([])
    expect([...await provenConsultations()]).toEqual([SLAPP.celex])
  })

  it('runs once at a time', async () => {
    portal()
    cellar([SLAPP])
    const { readConsultationsAhead } = await restarted()
    const [a, b] = await Promise.all([readConsultationsAhead([]), readConsultationsAhead([])])
    expect(a).toBe(b)
    expect(directivesToTranspose).toHaveBeenCalledTimes(1)
  })

  it('reads a broken file as none', async () => {
    portal()
    await (await restarted()).consultationOfAct(SLAPP.celex, railWith(SLAPP.com), BUDGET)
    writeFileSync(join(dir, 'eu-konsultation', 'akte.json'), '{')
    expect([...await (await restarted()).provenConsultations()]).toEqual([])
  })
})
