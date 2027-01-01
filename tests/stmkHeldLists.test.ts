/**
 * How long Steiermark's lists stand while PALLAST is asked again
 * (`stmkHeldList`, 31.12.2026). After a restart, and where the memory gave an
 * entry's room to another, the Land was gone from every list until PALLAST
 * had answered again, one request every ten seconds. Its last whole reading,
 * on disk, stands meanwhile, and no longer than its limit. The caches are
 * Nitro's own code, so an age that adds up over two of them shows here; the
 * clock, PALLAST and its pace are not the real ones.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation } from '../shared/types'
import type { LgblEntry } from '../server/utils/laender/lgblSearch'
import type { StmkPeriod } from '../server/utils/laender/steiermark'
import { nitroDefineCachedFunction } from './helpers/nitropack'

/** The Land's Landesgesetzblatt, empty but where a test fills it, and when RIS has it ready. */
const lgbl: LgblEntry[] = []
let lgblReadyAt = 0
const fetchDraftLgblIndex = async () => {
  const wait = lgblReadyAt - Date.now()
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
  return lgbl
}
vi.mock('../server/utils/laender/lgblIndex', () => ({ fetchDraftLgblIndex: () => fetchDraftLgblIndex(), olderDecidedAt: vi.fn(), lgblRecord: vi.fn() }))
vi.mock('../server/utils/laender/texts/kundmachung', () => ({ RESOLVED: {}, resolveKundmachung: async () => ({ value: null, complete: true }) }))

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const START = Date.parse('2026-12-31T12:00:00Z')
const RUNNING = '94033248-0d80-41f9-a9e5-708aa66e43c7'
const FILED_SINCE = '41497f29-6621-46c1-a75c-43ca65dfcc56'
/** A closed draft of the running period, and its Vorlage (`withAnothersLaw`). */
const CLOSED_DRAFT = '5b8a3c7e-1f0d-4c55-9a51-0f6f0c5d2b11'
const ITS_VORLAGE = '7d1e9f40-2a6b-4d3c-8b7a-3c2d1e0f9a88'
/** The one draft of a closed period. */
const refOf = (period: string) => (Number(period) < 17 ? '3ABCFC6C16116BA2E0530B16010A0287' : `569af1a4-93f5-4285-bef6-4ef9de12a0${period}`)
const CLOSED = ['18', '17', '16', '15']
const WHOLE = [`stmk-${RUNNING}`, ...CLOSED.map((p) => `stmk-${p}-${refOf(p)}`)].sort()

/** PALLAST: the running period's drafts, and how it takes a call; by default it answers. */
let drafts: string[]
let taking: (period: string, isSearch: boolean, url: string, body: string) => Promise<Response | null> | null
const asked: string[] = []
/** Counts the tests: a read that outlives its own gets no answer any more, else it would write into the next one's folder. */
let run = 0
const refused = (status: number) => Promise.resolve(new Response('', { status }))
const silent = () => new Promise<never>(() => {})

async function pallast(input: string | URL | Request, init?: RequestInit): Promise<Response> {
  const url = input instanceof Request ? input.url : String(input)
  asked.push(url)
  const period = /\/pallast-(\d\d)-p\//.exec(url)?.[1] ?? ''
  const isSearch = url.endsWith('/search')
  const askedIn = run
  const taken = await taking(period, isSearch, url, String(init?.body))
  if (askedIn !== run) return silent()
  if (taken) return taken
  if (!isSearch) return Response.json({ uuid: url.slice(url.lastIndexOf('/') + 1), type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'Entwurf eines Gesetzes', tsSubmit: '30.12.2026 11:17:48', datEvaluation: '30.01.2027 23:59:59', attachments: [] })
  const type = /BEGUTACHTUNGSVERFAHREN|REGIERUNGSVORLAGE|BESCHLUSS/.exec(String(init?.body))![0]
  const isDraft = type === 'BEGUTACHTUNGSVERFAHREN'
  // Beside the drafts a report alone: no law's Vorlage, whose own document the index would ask for.
  const rows = isDraft && !period ? drafts : [refOf(period || '18')]
  return Response.json(rows.map((uuid) => ({ uuid, type: { value: type }, subject: isDraft ? 'Entwurf eines Gesetzes' : 'Bericht' })))
}

/** The server as a start leaves it: nothing in memory, the disk as it was. `index`: with the Landtag's index as it is read, else an empty one. */
async function start({ index = false } = {}) {
  const store = new Map<string, string>()
  const cached = nitroDefineCachedFunction({
    getItem: async (key) => JSON.parse(store.get(key) ?? 'null') as never,
    setItem: async (key, value) => void store.set(key, JSON.stringify(value)),
  })
  vi.stubGlobal('defineCachedFunction', (fn: (...args: unknown[]) => Promise<unknown>, opts: { name: string }) =>
    (opts.name === 'land-stmk-landtag-index-3' && !index ? async () => ({ value: { entwuerfe: [], vorlagen: [], finds: {}, laws: {} }, complete: true }) : cached(fn, opts)))
  vi.resetModules()
  const { STMK_PACER } = await import('../server/utils/laender/steiermark')
  vi.spyOn(STMK_PACER, 'turn').mockResolvedValue()
  vi.spyOn(STMK_PACER, 'block').mockImplementation(() => {})
  const { readLaenderInWindow, readLandDraft } = await import('../server/utils/laender/sources')
  const { waitingForFresh } = await import('../server/utils/cache/stale')
  const list = async (status: 'all' | 'open' = 'all') => {
    const { items, sources } = await readLaenderInWindow({ from: '2008-10-28', to: null }, status, ['stmk'])
    return { items, ids: items.map((d) => d.id).sort(), source: sources[0]! }
  }
  return {
    list,
    page: (number: string) => readLandDraft('stmk', number, { chain: index }),
    /** As the build of the EU map reads one. */
    directPage: (number: string) => waitingForFresh(() => readLandDraft('stmk', number, { chain: index })),
    /** As the server itself asks, without a proxy in between. */
    direct: (status: 'all' | 'open' = 'all') => waitingForFresh(() => list(status)),
  }
}

/**
 * A draft whose words the title search finds in a law of 2026 that was passed
 * before its own Vorlage was filed: only the Landtag's register tells.
 */
function withAnothersLaw(): (period: string, isSearch: boolean, url: string, body: string) => Promise<Response | null> | null {
  const title = 'mit dem das Steiermärkische Jagdgesetz geändert wird'
  drafts = [RUNNING, CLOSED_DRAFT]
  lgbl.push({ nr: 'LGBl. Nr. 40/2026', typ: 'Landesgesetz', titel: `Gesetz vom 12. Mai 2026, ${title}`, datum: '2026-06-01', url: null })
  const vorlage = { uuid: ITS_VORLAGE, type: { value: 'REGIERUNGSVORLAGE' }, ez: 900, oz: 1, subject: `Gesetz, ${title}`, tsSubmit: '01.09.2026 10:00:00', attachments: [] }
  return (period, isSearch, url, body) => {
    if (isSearch) return !period && body.includes('REGIERUNGSVORLAGE') ? Promise.resolve(Response.json([vorlage])) : null
    if (url.endsWith(ITS_VORLAGE)) return Promise.resolve(Response.json(vorlage))
    return url.endsWith(CLOSED_DRAFT)
      ? Promise.resolve(Response.json({ uuid: CLOSED_DRAFT, type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: `Entwurf eines Gesetzes, ${title}`, tsSubmit: '02.03.2026 11:17:48', datEvaluation: '30.03.2026 23:59:59', attachments: [] }))
      : null
  }
}

const rowOf = async (stmk: Awaited<ReturnType<typeof start>>) => (await stmk.list()).items.find((d) => d.id === `stmk-${CLOSED_DRAFT}`)!

/** That draft and the register as a run before left them on disk, read whole at `START`. */
async function readWithAnothersLaw() {
  await readClosed()
  taking = withAnothersLaw()
  const stmk = await start({ index: true })
  await vi.waitFor(async () => expect((await rowOf(stmk)).stage).toMatchObject({ station: 'rv', detail: 'EZ 900/1' }), { timeout: 4000 })
  return stmk
}

/** The closed periods as a run before left them on disk, read whole at `START`. */
async function readClosed() {
  const { STMK_PERIODS } = await import('../server/utils/laender/steiermark')
  const { stmkPastDrafts } = await import('../server/utils/laender/stmkPastStore')
  const draftOf = (p: StmkPeriod): LandConsultation => ({ id: `stmk-${p.key}-${refOf(p.key)}`, land: 'stmk', kind: 'gesetz', title: `Entwurf ${p.gp}`, startedAt: '2012-03-01', deadline: '2012-04-01', url: 'u', documents: [], active: false })
  for (const key of CLOSED) {
    const period = STMK_PERIODS.find((p) => p.key === key)!
    await stmkPastDrafts([refOf(key)], period, async () => draftOf(period))
  }
}

describe('Steiermark\'s lists', () => {
  let dir: string
  const later = (ms: number) => vi.setSystemTime(START + ms)
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: START })
    dir = mkdtempSync(join(tmpdir(), 'stmk-held-'))
    vi.stubEnv('BM_STATE_DIR', dir)
    vi.stubGlobal('fetch', vi.fn(pallast))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    drafts = [RUNNING]
    lgbl.length = 0
    lgblReadyAt = 0
    taking = () => null
    asked.length = 0
  })
  afterEach(async () => {
    vi.useRealTimers()
    // What still reads behind the last list comes to a stop, or is written, while the folder is still this test's.
    run += 1
    taking = silent
    await new Promise((resolve) => setTimeout(resolve, 20))
    vi.unstubAllEnvs()
    rmSync(dir, { recursive: true, force: true })
  })
  const isRead = (source: { state: string }) => source.state === 'ok'

  it('are whole at once after a restart, and ask for nothing that was just read', async () => {
    await readClosed()
    expect((await (await start()).list()).ids).toEqual(WHOLE)
    taking = silent
    asked.length = 0
    const stmk = await start()
    expect((await stmk.list()).ids).toEqual(WHOLE)
    expect((await stmk.list('open')).ids).toEqual([`stmk-${RUNNING}`])
    expect(asked).toEqual([])
  })

  it.each([['', false], [' and the server started again', true]] as const)('show nothing older than a day where PALLAST refuses%s, and the journal says so', async (_, isRestarted) => {
    await readClosed()
    let stmk = await start()
    await stmk.list()
    taking = () => refused(403)
    if (isRestarted) stmk = await start()
    const last = { all: 0, open: 0 }
    for (let hour = 1; hour <= 30; hour++) {
      later(hour * HOUR)
      for (const status of ['all', 'open'] as const) if (isRead((await stmk.list(status)).source)) last[status] = hour
      if (hour === 1) await vi.waitFor(() => expect(console.warn).toHaveBeenCalledWith('[laender] stmk XIX nicht abrufbar:', expect.stringContaining('403')))
    }
    // The answers themselves are held a day; a list put together from them stands as much shorter as they may be old by then.
    expect(last).toEqual({ all: 18, open: isRestarted ? 18 : 24 })
  })

  it('show a closed period a fortnight after its last reading and no longer, also where the server starts in between', async () => {
    await readClosed()
    let stmk = await start()
    taking = (period) => (period === '18' ? refused(500) : null)
    let last = 0
    for (let day = 0; day <= 22; day++) {
      later(day * DAY)
      if (day === 6) stmk = await start()
      if (isRead((await stmk.list()).source)) last = day
    }
    expect(last).toBe(14)
  })

  it('show a draft filed since once they are read again, and do not lose it with the memory', async () => {
    await readClosed()
    let stmk = await start()
    await stmk.list()
    drafts = [FILED_SINCE, RUNNING]
    later(40 * MINUTE)
    expect((await stmk.list('open')).ids).toEqual([`stmk-${RUNNING}`])
    const BOTH = [`stmk-${FILED_SINCE}`, `stmk-${RUNNING}`]
    await vi.waitFor(async () => expect((await stmk.list('open')).ids).toEqual(BOTH))
    taking = silent
    stmk = await start()
    later(50 * MINUTE)
    expect((await stmk.list('open')).ids).toEqual(BOTH)
    expect((await stmk.list()).ids).toEqual([`stmk-${FILED_SINCE}`, ...WHOLE].sort())
  })

  it('make the server\'s own request wait for the read, and no visitor beside it', async () => {
    await readClosed()
    let stmk = await start()
    await stmk.list()
    drafts = [FILED_SINCE, RUNNING]
    taking = () => new Promise((resolve) => setTimeout(() => resolve(null), 100))
    later(40 * MINUTE)
    const direct = stmk.direct()
    expect((await stmk.list()).ids).toEqual(WHOLE)
    expect((await direct).ids).toContain(`stmk-${FILED_SINCE}`)
    // It waits longer than a visitor would for a read of minutes (the EU map's build went on without the Land), but not without end: then the Land is said to be read, and no older list passes for today's.
    for (const [seconds, state] of [[20, 'ok'], [600, 'unavailable']] as const) {
      asked.length = 0
      let underWay = 0
      taking = async () => {
        underWay++
        await new Promise((resolve) => setTimeout(resolve, (seconds * 1000) / 2))
        underWay--
        return null
      }
      stmk = await start()
      vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: Date.now() + 40 * MINUTE })
      // The clock stands while nothing is asked of PALLAST: the disk takes real time, and on a slow one the budget ran out over it.
      const answerTo = async <T>(request: Promise<T>): Promise<T> => {
        let isAnswered = false
        void request.then(() => { isAnswered = true })
        while (!isAnswered) {
          await new Promise((resolve) => setImmediate(resolve))
          if (underWay) await vi.advanceTimersByTimeAsync(100)
        }
        return request
      }
      expect((await answerTo(stmk.direct())).source, `${seconds} s`).toMatchObject({ state })
      // It waits for the search for the Landesgesetzblatt, which both share while the memory holds none.
      expect((await answerTo(stmk.list())).source).toMatchObject({ state: 'ok' })
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() })
    }
  })

  it('do not run out of time over the reading on disk while the server is busy', async () => {
    await readClosed()
    const stmk = await start()
    await stmk.list()
    const { stmkPastStore } = await import('../server/utils/laender/stmkPastStore')
    const load = stmkPastStore.load
    let release = () => {}
    const idle = new Promise<void>((resolve) => { release = resolve })
    const reads = vi.spyOn(stmkPastStore, 'load').mockImplementation(async (key) => {
      await idle
      return load(key)
    })
    // Every budget runs out before the first file is in.
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: START })
    const list = stmk.list()
    const page = stmk.page(`18-${refOf('18')}`)
    await vi.waitFor(() => expect(reads).toHaveBeenCalled())
    await vi.advanceTimersByTimeAsync(10_000)
    release()
    expect((await page)?.draft.id).toBe(`stmk-18-${refOf('18')}`)
    const { ids, source } = await list
    expect(source).toEqual({ land: 'stmk', state: 'ok', listUrl: source.listUrl })
    expect(ids).toEqual(WHOLE)
  })

  it('show an old archive that was read, also while the one before it is still being read', async () => {
    await readClosed()
    const { stmkPastStore } = await import('../server/utils/laender/stmkPastStore')
    rmSync(join(dir, 'stmk-perioden', '16.json'))
    expect(await stmkPastStore.load('16')).toBeNull()
    taking = (period) => (period === '16' ? silent() : null)
    const { ids, source } = await (await start()).list()
    expect(ids).toEqual(WHOLE.filter((id) => !id.startsWith('stmk-16-')))
    expect(source.unreadEntries).toHaveLength(1)
  })

  it('name an old archive as missing where it is, and only there, however late it comes in', async () => {
    await readClosed()
    // Two calls: in at 60, 150 and 260 ms, on either side of the time a list waits.
    for (const ms of [30, 75, 130]) {
      rmSync(join(dir, 'stmk-perioden', '16.json'), { force: true })
      taking = (period) => (period === '16' ? new Promise((resolve) => setTimeout(() => resolve(null), ms)) : null)
      const { ids, source } = await (await start()).list()
      expect(ids.some((id) => id.startsWith('stmk-16-')), `${2 * ms} ms`).toBe(!source.unreadEntries)
      await new Promise((resolve) => setTimeout(resolve, 2 * ms))
    }
  })

  it('never show another law\'s Landesgesetzblatt after a restart, nor does the draft\'s page', async () => {
    await readWithAnothersLaw()
    // Seven hours on, past the time the index is read again, and PALLAST gives nothing of the Landtag's: the draft's own answer, which its page needs, alone.
    const answer = taking
    taking = (period, isSearch, url, body) => (url.endsWith(CLOSED_DRAFT) || (!period && body.includes('BEGUTACHTUNGS')) ? answer(period, isSearch, url, body) : silent())
    later(7 * HOUR)
    const after = await start({ index: true })
    const row = await rowOf(after)
    expect(row.stage).toMatchObject({ station: 'rv', detail: 'EZ 900/1' })
    expect(row).not.toHaveProperty('landtagUnread')
    expect((await after.page(CLOSED_DRAFT))?.draft.stage).toMatchObject({ station: 'rv', detail: 'EZ 900/1' })
  })

  it('keep what the register found as long as they stand, and say after a day that it may lack what came since', async () => {
    await readWithAnothersLaw()
    taking = () => refused(403)
    const after = await start({ index: true })
    const hours = { shown: 0, whole: 0 }
    for (let hour = 1; hour <= 30; hour++) {
      later(hour * HOUR)
      const { items, source } = await after.list()
      if (!isRead(source)) continue
      hours.shown = hour
      expect(items.find((d) => d.id === `stmk-${CLOSED_DRAFT}`)?.stage, `hour ${hour}`).toMatchObject({ station: 'rv', detail: 'EZ 900/1' })
      const other = items.find((d) => d.id === `stmk-18-${refOf('18')}`)!
      if (other.landtagUnread) expect(other.landtagUnread).toBe('unavailable')
      else hours.whole = hour
    }
    // The register's answers may be six hours old when it is read, and what is made of it half an hour: 17.5 hours later they are a day.
    expect(hours).toEqual({ shown: 18, whole: 17 })
  })

  it('wait for answers past their time when the register is read again, also where a visitor started it', async () => {
    const stmk = await readWithAnothersLaw()
    const readAt = () => (JSON.parse(readFileSync(join(dir, 'stmk-landtag-index', 'alle.json'), 'utf8')) as { entries: { alle: { readAt: string } } }).entries.alle.readAt
    const first = readAt()
    const answer = taking
    let release = () => {}
    const answered = new Promise<void>((resolve) => { release = resolve })
    taking = (period, isSearch, url, body) => (url.endsWith(CLOSED_DRAFT) ? answered.then(() => answer(period, isSearch, url, body)) : answer(period, isSearch, url, body))
    later(7 * HOUR)
    await stmk.list()
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(readAt()).toBe(first)
    release()
    await vi.waitFor(() => expect(Date.parse(readAt())).toBeGreaterThanOrEqual(START + 7 * HOUR), { timeout: 4000 })
  })

  it('read the register again at once where its reader was corrected, and keep the old one till then', async () => {
    await readWithAnothersLaw()
    const path = join(dir, 'stmk-landtag-index', 'alle.json')
    const fact = () => (JSON.parse(readFileSync(path, 'utf8')) as { entries: { alle: { fact: { reader: number } } } }).entries.alle.fact
    const { reader } = fact()
    writeFileSync(path, readFileSync(path, 'utf8').replace(`"reader":${reader}`, `"reader":${reader - 1}`))
    expect(fact().reader).toBe(reader - 1)
    later(HOUR)
    expect((await rowOf(await start({ index: true }))).stage).toMatchObject({ station: 'rv', detail: 'EZ 900/1' })
    await vi.waitFor(() => expect(fact().reader).toBe(reader), { timeout: 4000 })
  })

  it('do not keep for minutes that the Landesgesetzblatt could not be read, where RIS was only slow', async () => {
    await readWithAnothersLaw()
    const after = await start({ index: true })
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: START })
    lgblReadyAt = START + 3000
    const row = rowOf(after)
    let isAnswered = false
    void row.then(() => { isAnswered = true })
    while (!isAnswered) await vi.advanceTimersByTimeAsync(100)
    expect(await row).toMatchObject({ stage: { station: 'rv' }, lgblSearch: 'nicht-gefunden' })
  })

  it('open a draft they show while PALLAST\'s search is being asked again, for the server\'s own request too, and still ask it for one they lack', async () => {
    await readClosed()
    let stmk = await start()
    await stmk.list()
    drafts = [FILED_SINCE, RUNNING]
    taking = (_, isSearch) => (isSearch ? silent() : null)
    later(40 * MINUTE)
    stmk = await start()
    expect((await stmk.page(RUNNING))?.draft.id).toBe(`stmk-${RUNNING}`)
    expect((await stmk.directPage(RUNNING))?.draft.id).toBe(`stmk-${RUNNING}`)
    taking = () => null
    stmk = await start()
    expect((await stmk.page(FILED_SINCE))?.draft.id).toBe(`stmk-${FILED_SINCE}`)
    // A made-up number costs no request of its own.
    const MADE_UP = '00000000-0000-4000-8000-000000000000'
    expect(await stmk.page(MADE_UP)).toBeNull()
    expect(asked.filter((url) => url.includes(MADE_UP))).toEqual([])
  })

  it('open a closed period\'s draft from its last reading for the server\'s own request too, also where the period cannot be read again', async () => {
    await readClosed()
    taking = (_, isSearch) => (isSearch ? refused(500) : null)
    later(8 * DAY)
    const stmk = await start()
    for (const period of CLOSED) {
      const number = `${period}-${refOf(period)}`
      const draft = (await stmk.directPage(number))?.draft
      expect(draft?.id).toBe(`stmk-${number}`)
      // The two oldest archives: their days come from that reading alone.
      if (Number(period) < 17) expect(draft).toMatchObject({ startedAt: '2012-03-01', deadline: '2012-04-01' })
    }
  })

  it('lack the Land where nothing was ever read whole, and say that it is being read', async () => {
    taking = silent
    expect((await (await start()).list()).source).toMatchObject({ state: 'unavailable', reading: true })
  })

  it('keep the way through the Landtag of an old archive\'s drafts where the Landtag has switched it off', async () => {
    await readClosed()
    const early = async (stmk: Awaited<ReturnType<typeof start>>) => (await stmk.list()).items.filter((d) => /^stmk-1[56]-/.test(d.id))
    const before = await start({ index: true })
    await vi.waitFor(async () => {
      const rows = await early(before)
      expect(rows).toHaveLength(2)
      expect(rows.filter((d) => d.landtagUnread)).toEqual([])
    }, { timeout: 4000 })
    taking = (period, isSearch) => (Number(period) < 17 && period && isSearch ? refused(404) : null)
    later(8 * DAY)
    const after = await start({ index: true })
    await vi.waitFor(async () => {
      const rows = await early(after)
      expect(rows).toHaveLength(2)
      expect(rows.filter((d) => d.landtagUnread)).toEqual([])
    }, { timeout: 4000 })
    expect(vi.mocked(console.warn).mock.calls.filter(([m]) => String(m).includes('Index ohne es'))).toEqual([])
  })
})
