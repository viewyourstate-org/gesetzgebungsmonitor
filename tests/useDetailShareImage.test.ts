/**
 * The picture a detail page names (`app/composables/useDetailShareImage.ts`),
 * with Nuxt's auto-imports stubbed. What it says before the data is there has
 * been wrong once: null takes the level's picture away.
 */
import { join } from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'

type Page = { path: string; title: string } | null
type Seo = Record<'ogImage' | 'ogImageAlt', () => string | undefined>

let seo: Seo
vi.stubGlobal('useRuntimeConfig', () => ({ app: { baseURL: '/' }, public: { siteUrl: 'https://monitor.example' } }))
vi.stubGlobal('computed', <T>(get: () => T) => ({ get value() { return get() } }))
vi.stubGlobal('toValue', <T>(source: () => T) => source())
vi.stubGlobal('useSeoMeta', (meta: Seo) => { seo = meta })
afterAll(() => vi.unstubAllGlobals())

const path: string = join(import.meta.dirname, '..', 'app', 'composables', 'useDetailShareImage.ts')
const { useDetailShareImage } = (await import(/* @vite-ignore */ path)) as { useDetailShareImage: (page: () => Page) => void }

describe('useDetailShareImage', () => {
  it('names the page\'s picture once its data is there, and until then nothing at all', () => {
    let page: Page = null
    useDetailShareImage(() => page)
    expect([seo.ogImage(), seo.ogImageAlt()]).toEqual([undefined, undefined])
    page = { path: '/bund/petitionen/XXVIII/12', title: '„Glyphosat verbieten!“' }
    expect(seo.ogImage()).toBe('https://monitor.example/bund/petitionen/XXVIII/12/bild.png')
    expect(seo.ogImageAlt()).toBe('Gesetzgebungsmonitor – „Glyphosat verbieten!“')
  })
})
