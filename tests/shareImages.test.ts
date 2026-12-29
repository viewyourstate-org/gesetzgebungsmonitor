import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HOME_DE } from '../app/utils/home'
import { LEVEL_PAGES_DE } from '../app/utils/levelPages'
import { SHARE_HEADLINE_DE, SHARE_IMAGE_HEIGHT, SHARE_IMAGE_IDS, SHARE_IMAGE_WIDTH, shareImageIdOf, shareImageOf } from '../app/utils/shareImages'
import { shareSvg } from '../scripts/share/template'
import { successorPath } from '../shared/utils/formerPaths'
import { isSitePage } from '../shared/utils/sitePages'

const file = (path: string) => new URL(`../${path}`, import.meta.url)

describe('the picture of a shared link', () => {
  it('is the page\'s own, else that of the page above it, else the monitor\'s', () => {
    for (const [path, id] of [
      ['/', 'monitor'],
      ['/suche', 'monitor'],
      ['/daten', 'monitor'],
      ['/eu', 'eu'],
      ['/eu/vorhaben', 'eu'],
      ['/eu-recht', 'eu'],
      ['/bund', 'bund'],
      ['/bund/entwuerfe/XXVIII/137', 'bund'],
      ['/laender/tirol/entwuerfe/12', 'laender'],
      ['/wege', 'wege'],
      ['/zahlen', 'zahlen'],
      ['/vision', 'vision'],
      ['/vision/aenderungen', 'vision'],
      // A word that only begins like a page is not below it.
      ['/bundesrecht', 'monitor'],
    ] as const) expect(shareImageIdOf(path), path).toBe(id)
  })

  it('says in words what stands in it', () => {
    expect(shareImageOf('/laender')).toEqual({ path: '/og/laender.png', alt: 'Gesetzgebungsmonitor – Gesetzgebung der Länder' })
  })

  it('carries the titles the pages carry', () => {
    expect(SHARE_HEADLINE_DE.monitor).toBe(HOME_DE.h1.promise)
    for (const level of ['eu', 'bund', 'laender'] as const) expect(SHARE_HEADLINE_DE[level]).toBe(LEVEL_PAGES_DE[level].searchTitle)
  })

  // A word or a colour of the site changed: run `pnpm share:images`, look at the pictures, commit both files.
  it.each(SHARE_IMAGE_IDS)('%s is drawn from what the site says now', (id) => {
    expect(readFileSync(file(`assets/og/${id}.svg`), 'utf8')).toBe(shareSvg(id))
    const png = readFileSync(file(`public/og/${id}.png`))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT])
  })

  it('is found from the address of the one picture there was before, which is no page', () => {
    expect(successorPath('/og.png')).toBe(shareImageOf('/').path)
    expect(isSitePage('/og.png')).toBe(false)
  })

  it('has no file nobody shows, and no file at the former address, which would hide its redirect', () => {
    expect(readdirSync(file('public/og')).sort()).toEqual(SHARE_IMAGE_IDS.map((id) => `${id}.png`).sort())
    expect(existsSync(file('public/og.png'))).toBe(false)
  })
})
