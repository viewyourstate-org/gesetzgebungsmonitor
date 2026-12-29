/**
 * What the address of a detail page's picture answers (`server/utils/share/respond.ts`),
 * in h3's own chain: a preview must never stand without a picture because a
 * source failed for a minute.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FONT } from '../scripts/share/template'
import type { DetailPictureText } from '../server/utils/share/detailPicture'
import { nitroRequestModules } from './helpers/nitropack'

const { h3 } = await nitroRequestModules()
for (const name of ['getHeader', 'isError', 'sendRedirect', 'setHeader', 'setResponseStatus'] as const) vi.stubGlobal(name, h3[name])
const getItemRaw = vi.fn(async () => FONT as Buffer | null)
vi.stubGlobal('useStorage', () => ({ getItemRaw }))
const config = { app: { baseURL: '/' }, public: {} }
vi.stubGlobal('useRuntimeConfig', () => config)
const { respondWithDetailPicture } = await import('../server/utils/share/respond')

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
beforeEach(() => warn.mockClear())
afterAll(() => {
  warn.mockRestore()
  vi.unstubAllGlobals()
})

function ask(path: string, read: () => Promise<DetailPictureText>, headers: Record<string, string> = {}): Promise<Response> {
  const app = h3.createApp().use(h3.eventHandler((event) => respondWithDetailPicture(event, read)))
  return h3.toWebHandler(app)(new Request(`http://localhost${path}`, { headers }))
}
const KLIG: DetailPictureText = { title: 'Klimagesetz – KliG', name: null, below: 'Ministerialentwurf 137/ME' }

describe('the address of a detail page\'s picture', () => {
  // First, while no font is held yet.
  it('reads the font again after a read that failed', async () => {
    getItemRaw.mockResolvedValueOnce(null)
    expect((await ask('/bund/entwuerfe/XXVIII/137/bild.png', async () => KLIG)).status).toBe(302)
    expect((await ask('/bund/entwuerfe/XXVIII/137/bild.png', async () => KLIG)).status).toBe(200)
  })

  it('answers with the picture, and with 304 to whoever has it', async () => {
    const answer = await ask('/bund/entwuerfe/XXVIII/137/bild.png', async () => KLIG)
    expect([answer.status, answer.headers.get('content-type')]).toEqual([200, 'image/png'])
    const png = Buffer.from(await answer.arrayBuffer())
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])

    const again = await ask('/bund/entwuerfe/XXVIII/137/bild.png', async () => KLIG, { 'if-none-match': answer.headers.get('etag')! })
    expect(again.status).toBe(304)
    expect(again.headers.get('cache-control')).toBe(answer.headers.get('cache-control'))
  })

  it('is a 404 where the address names nothing', async () => {
    const answer = await ask('/bund/entwuerfe/XXVIII/9999/bild.png', async () => {
      throw h3.createError({ statusCode: 404, statusMessage: 'Entwurf nicht gefunden' })
    })
    expect(answer.status).toBe(404)
    expect(warn).not.toHaveBeenCalled()
  })

  it.each([
    ['the source fails', '/laender/salzburg/entwuerfe/35442/bild.png', async () => { throw new Error('timeout') }, '/og/laender.png'],
    ['the source answers 503', '/bund/entwuerfe/XXVIII/137/bild.png', async () => { throw h3.createError({ statusCode: 503 }) }, '/og/bund.png'],
    ['the title cannot be set', '/bund/entwuerfe/XXVIII/137/bild.png', async () => ({ ...KLIG, title: 'Закон' }), '/og/bund.png'],
  ])('leads to the level\'s picture where %s, for now', async (_why, path, read, picture) => {
    const answer = await ask(path, read)
    expect([answer.status, answer.headers.get('location')]).toEqual([302, picture])
    expect(answer.headers.get('cache-control')).toBe('no-store')
  })

  it('leads there below the path a copy of the site runs under', async () => {
    config.app.baseURL = '/monitor/'
    try {
      const answer = await ask('/bund/entwuerfe/XXVIII/137/bild.png', async () => { throw new Error('timeout') })
      expect(answer.headers.get('location')).toBe('/monitor/og/bund.png')
    } finally {
      config.app.baseURL = '/'
    }
  })

  it('logs the kind of page and why, never the address', async () => {
    await ask('/bund/petitionen/XXVIII/12/bild.png?fbclid=abc', async () => { throw h3.createError({ statusCode: 503 }) })
    expect(warn.mock.calls).toEqual([['[bild] bund nicht gezeichnet:', 'HTTP 503']])
  })

  it('does not wait for a source that takes too long', async () => {
    vi.useFakeTimers()
    try {
      const answer = ask('/eu/initiativen/14807/bild.png', () => new Promise(() => {}))
      await vi.advanceTimersByTimeAsync(10_000)
      expect((await answer).headers.get('location')).toBe('/og/eu.png')
    } finally {
      vi.useRealTimers()
    }
  })
})
