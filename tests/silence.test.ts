/**
 * A source that takes every request and answers none
 * (`server/utils/upstream/silence.ts`, 27.12.2026): what one read learned of
 * it holds for the next, and one answer ends it for all.
 *
 * The second half runs the real client (`upstream/fetch.ts`) with
 * Parliament's own policy. `AbortSignal.timeout` keeps real time under
 * vitest's fake timers, so it is rebuilt on `setTimeout` here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSilence, SIGN_OF_LIFE_MS, SILENT_AFTER_MS, type Silence } from '../server/utils/upstream/silence'

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-27T00:50:00Z') })
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms)

describe('when a source counts as silent', () => {
  /** An attempt of `ms` that starts now and gets no answer. */
  async function unanswered(silence: Silence, ms = 8_000): Promise<void> {
    const sentAt = Date.now()
    await pass(ms)
    silence.timedOut(sentAt)
  }

  it('is after three attempts of one read, not after two', async () => {
    const silence = createSilence('quelle', async () => {})
    await unanswered(silence)
    await unanswered(silence)
    expect(silence.silent).toBe(false)
    await unanswered(silence)
    expect(silence.silent).toBe(true)
  })

  it('is not when anything was answered in between', async () => {
    const silence = createSilence('quelle', async () => {})
    await unanswered(silence)
    await unanswered(silence)
    silence.answered()
    await unanswered(silence)
    expect(silence.silent).toBe(false)
  })

  it('does not count the time before the last answer to an attempt that overlaps it', async () => {
    const silence = createSilence('quelle', async () => {})
    const sentAt = Date.now()
    await pass(SILENT_AFTER_MS)
    silence.answered()
    await pass(1_000)
    silence.timedOut(sentAt)
    expect(silence.silent).toBe(false)
  })

  it('is not on a quiet site where single attempts failed hours apart', async () => {
    const silence = createSilence('quelle', async () => {})
    for (let i = 0; i < 5; i++) {
      await unanswered(silence)
      await pass(3 * 3_600_000)
    }
    expect(silence.silent).toBe(false)
  })

  it('is not after one attempt that had longer than all three: a document speaks for itself alone', async () => {
    const silence = createSilence('quelle', async () => {})
    await unanswered(silence, 25_000)
    expect(silence.silent).toBe(false)
  })

  it('stays, however long nobody asks', async () => {
    const silence = createSilence('quelle', () => Promise.reject(new Error('none')))
    for (let i = 0; i < 3; i++) await unanswered(silence)
    await pass(3 * 3_600_000)
    expect(await silence.signOfLife()).toBe(false)
    await unanswered(silence)
    expect(silence.silent).toBe(true)
  })

  it('knows whether it was silent since a moment', async () => {
    const silence = createSilence('quelle', async () => {})
    const before = Date.now()
    expect(silence.silentSince(before)).toBe(false)
    for (let i = 0; i < 3; i++) await unanswered(silence)
    expect(silence.silentSince(before)).toBe(true)
    silence.answered()
    expect(silence.silentSince(before)).toBe(true)
    await pass(1)
    expect(silence.silentSince(Date.now())).toBe(false)
  })

  it('writes one line when it begins and one when it ends', async () => {
    const silence = createSilence('quelle', async () => {})
    for (let i = 0; i < 5; i++) await unanswered(silence)
    expect(console.warn).toHaveBeenCalledTimes(1)
    silence.answered()
    silence.answered()
    expect(vi.mocked(console.info).mock.calls).toEqual([['[upstream] quelle antwortet wieder, nach 40 s']])
  })
})

describe('a read of Parliament', () => {
  /** Whether the source answers, how many requests reached it, and the one address that never answers. */
  const source = { answers: true, asked: 0, takesMs: 100, hangs: '' }

  /** The client with no memory of an earlier test. */
  async function client() {
    vi.resetModules()
    const { upstreamJson, UpstreamUnreachableError } = await import('../server/utils/upstream/fetch')
    const read = async (path: string, { retries = 2, timeoutMs = 8_000 } = {}) => {
      const began = Date.now()
      const reason = await upstreamJson(`https://www.parlament.gv.at/${path}`, { timeoutMs, retries, backoffMs: () => 300 })
        .then(() => 'answered', (err: unknown) => (err instanceof UpstreamUnreachableError ? err.reason : String(err)))
      return { reason, tookMs: Date.now() - began }
    }
    return { read }
  }

  beforeEach(() => {
    Object.assign(source, { answers: true, asked: 0, takesMs: 100, hangs: '' })
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const gone = new AbortController()
      setTimeout(() => gone.abort(new DOMException('timeout', 'TimeoutError')), ms)
      return gone.signal
    })
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
      source.asked++
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason))
      if (source.answers && !(source.hangs && url.includes(source.hangs))) setTimeout(() => resolve(new Response('{}')), source.takesMs)
    }))
  })

  /** Silent, and one read has waited it out. */
  async function silentSource() {
    const { read } = await client()
    source.answers = false
    const first = read('first')
    await pass(26_000)
    expect(await first).toEqual({ reason: 'Zeitüberschreitung', tookMs: 24_600 })
    source.asked = 0
    return { read }
  }

  it('waits two seconds for a silent source, not 25, and all of them send one request', async () => {
    const { read } = await silentSource()
    const reads = Array.from({ length: 30 }, (_, i) => read(`later/${i}`))
    await pass(SIGN_OF_LIFE_MS)
    for (const { reason, tookMs } of await Promise.all(reads)) {
      expect(reason).toBe('Quelle antwortet auf keine Anfrage')
      expect(tookMs).toBe(SIGN_OF_LIFE_MS)
    }
    expect(source.asked).toBe(1)
    // The one under way has had its two seconds: the next read does not wait at all.
    expect((await read('later/still')).tookMs).toBe(0)
    expect(source.asked).toBe(1)
  })

  it('is whole again with the first page after the outage', async () => {
    const { read } = await silentSource()
    await pass(3_600_000)
    source.answers = true
    const page = ['list81', 'gegenstand', 'list142', 'vorlage'].map((path) => read(path))
    await pass(1_000)
    for (const { reason, tookMs } of await Promise.all(page)) {
      expect(reason).toBe('answered')
      expect(tookMs).toBe(200)
    }
  })

  it('hears an answer that takes longer than the sign of life', async () => {
    const { read } = await silentSource()
    Object.assign(source, { answers: true, takesMs: 5_000 })
    const early = read('early')
    await pass(SIGN_OF_LIFE_MS)
    expect((await early).reason).toBe('Quelle antwortet auf keine Anfrage')
    await pass(3_100)
    const later = read('later')
    await pass(5_000)
    expect(await later).toEqual({ reason: 'answered', tookMs: 5_000 })
  })

  it('goes on reading beside one document that hangs, whoever asks first afterwards', async () => {
    const { read } = await client()
    source.hangs = 'pdf'
    // Three attempts of 20 s, and nobody asks anything else meanwhile: by the count the source is silent.
    const document = read('pdf', { timeoutMs: 20_000 })
    await pass(61_000)
    expect((await document).reason).toBe('Zeitüberschreitung')
    const again = read('pdf', { timeoutMs: 20_000 })
    const page = ['list81', 'gegenstand', 'list142'].map((path) => read(path))
    await pass(1_000)
    for (const { reason, tookMs } of await Promise.all(page)) expect([reason, tookMs]).toEqual(['answered', 200])
    await pass(61_000)
    expect((await again).reason).toBe('Zeitüberschreitung')
  })

  it('gives the attempt its whole timeout after the wait for a sign of life', async () => {
    const { read } = await silentSource()
    Object.assign(source, { answers: true, takesMs: 1_500, hangs: 'pdf' })
    const document = read('pdf', { retries: 0, timeoutMs: 25_000 })
    await pass(30_000)
    // Not „Warteschlange", which would name this server's queue for a source that did not answer.
    expect(await document).toEqual({ reason: 'Zeitüberschreitung', tookMs: 26_500 })
  })

  it('empties the queue once the source is silent, instead of asking it in turn', async () => {
    const { read } = await client()
    source.answers = false
    const reads = Array.from({ length: 100 }, (_, i) => read(`map/${i}`))
    await pass(60_000)
    await Promise.all(reads)
    // Three times the 16 slots until it is known, then the one request; not three attempts of each of the 100.
    expect(source.asked).toBe(3 * 16 + 1)
  })
})

/* What a silence must not do to a map built from hundreds of reads, each of
 * which may fail (`gatheredFromParliament`). Nitro's cache is an object here:
 * a build that throws writes nothing. */
describe('a build from many records of Parliament', () => {
  const source = { answers: true }

  async function build() {
    vi.resetModules()
    vi.stubGlobal('createError', (e: object) => Object.assign(new Error('h3'), e))
    const { fetchGegenstand, gatheredFromParliament } = await import('../server/utils/upstream/parliament')
    const stored: { value?: { read: number; complete: boolean } } = {}
    const refresh = async () => {
      const value = await gatheredFromParliament(async () => {
        const reads = await Promise.all(Array.from({ length: 40 }, (_, i) => fetchGegenstand('XXVIII', 'ME', i + 1).then(() => true, () => false)))
        return { read: reads.filter(Boolean).length, complete: reads.every(Boolean) }
      })
      stored.value = value
    }
    return { refresh, stored }
  }

  beforeEach(() => {
    source.answers = true
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const gone = new AbortController()
      setTimeout(() => gone.abort(new DOMException('timeout', 'TimeoutError')), ms)
      return gone.signal
    })
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) => new Promise<Response>((resolve, reject) => {
      init.signal!.addEventListener('abort', () => reject(init.signal!.reason))
      if (source.answers) setTimeout(() => resolve(new Response('{}')), 100)
    }))
  })

  it('leaves the whole one where Parliament goes silent under it, and does not begin on a silent one', async () => {
    const { refresh, stored } = await build()
    const first = refresh()
    await pass(1_000)
    await first
    expect(stored.value).toEqual({ read: 40, complete: true })

    source.answers = false
    const under = refresh().catch((e: { statusCode?: number }) => e.statusCode)
    await pass(60_000)
    expect(await under).toBe(502)
    const on = refresh().catch((e: { statusCode?: number }) => e.statusCode)
    await pass(SIGN_OF_LIFE_MS)
    expect(await on).toBe(502)
    expect(stored.value).toEqual({ read: 40, complete: true })

    source.answers = true
    await pass(10_000)
    const after = refresh()
    await pass(1_000)
    await after
    expect(stored.value).toEqual({ read: 40, complete: true })
  })
})
