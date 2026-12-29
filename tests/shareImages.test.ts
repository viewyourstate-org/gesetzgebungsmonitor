import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HOME_DE } from '../app/utils/home'
import { LEVEL_PAGES_DE } from '../app/utils/levelPages'
import { FACE, FONT, shareSvg } from '../scripts/share/template'
import { draftPictureSvg } from '../server/utils/share/draftPicture'
import { drawPng } from '../server/utils/share/draw'
import { setInLines } from '../server/utils/share/lines'
import { DRAFT_HEADLINE, PICTURE_COLOR, PICTURE_TILE } from '../server/utils/share/picture'
import { successorPath } from '../shared/utils/formerPaths'
import { SHARE_HEADLINE_DE, SHARE_IMAGE_HEIGHT, SHARE_IMAGE_IDS, SHARE_IMAGE_WIDTH, draftShareImageOf, shareImageIdOf, shareImageOf } from '../shared/utils/shareImages'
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

  // A word or a colour of the site changed: run `pnpm share:images`, look at the pictures and commit them.
  it.each(SHARE_IMAGE_IDS)('%s is drawn from what the site says now', async (id) => {
    const png = readFileSync(file(`public/og/${id}.png`))
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([SHARE_IMAGE_WIDTH, SHARE_IMAGE_HEIGHT])
    expect(png.equals(await drawPng(shareSvg(id), FONT))).toBe(true)
  })

  it('has the site\'s colours and its §', () => {
    const theme = readFileSync(file('app/assets/css/theme.css'), 'utf8')
    for (const [name, value] of Object.entries(PICTURE_COLOR)) expect(theme, name).toContain(`--color-${name}: ${value};`)
    expect(readFileSync(file('public/favicon.svg'), 'utf8')).toContain(PICTURE_TILE)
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

describe('the picture of a draft', () => {
  const lines = (title: string) => setInLines(title, DRAFT_HEADLINE, FACE)
  const texts = (svg: string | null) => [...(svg ?? '').matchAll(/<text[^>]*>([^<]*)</g)].map(([, text]) => text)

  it('stands below the draft\'s page and says its title', () => {
    expect(draftShareImageOf('/bund/entwuerfe/XXVIII/137', 'Klimagesetz')).toEqual({
      path: '/bund/entwuerfe/XXVIII/137/bild.png',
      alt: 'Gesetzgebungsmonitor – Klimagesetz',
    })
  })

  it('says the name, the title and what kind of draft it is, and nothing else', () => {
    expect(texts(draftPictureSvg({ title: 'Klimagesetz – KliG', name: null, below: 'Ministerialentwurf 137/ME' }, FACE)))
      .toEqual(['Gesetzgebungsmonitor', 'Klimagesetz – KliG', 'Ministerialentwurf 137/ME'].map((t) => t.replace(' –', '\u00A0–')))
  })

  it('is headed with the short name, but not with an abbreviation', () => {
    const headed = (title: string, name: string) => texts(draftPictureSvg({ title, name, below: 'Entwurf' }, FACE))[1]
    expect(headed('Verordnung, mit der etwas geregelt wird (Hebeanlagenverordnung 2027)', 'Hebeanlagenverordnung 2027')).toBe('Hebeanlagenverordnung 2027')
    expect(headed('Bundesstraßennotfallgesetz (BStNG)', 'BStNG')).toBe('Bundesstraßennotfallgesetz')
  })

  it('leaves out the office that issues a Verordnung, which would fill it alone', () => {
    const headed = (title: string) => texts(draftPictureSvg({ title, name: null, below: 'Entwurf' }, FACE)).slice(1, -1).join(' ')
    expect(headed('Verordnung der Bundesministerin für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die 2. Tierhaltungsverordnung geändert wird'))
      .toBe('Verordnung, mit der die 2. Tierhaltungsverordnung geändert wird')
    expect(headed('Verordnung des Bundesministers für Finanzen über die Geschäftsordnung des Bewertungsbeirates'))
      .toBe('Verordnung über die Geschäftsordnung des Bewertungsbeirates')
    expect(headed('Verordnung der Salzburger Landesregierung zur Änderung der Hebeanlagenverordnung')).toBe('Verordnung zur Änderung der Hebeanlagenverordnung')
    // An office the draft is about, not from, stays.
    expect(headed('Verordnung über die Bundesministerin für Finanzen')).toBe('Verordnung über die Bundesministerin für Finanzen')
  })

  it('escapes what an SVG would read as its own', () => {
    expect(draftPictureSvg({ title: 'Gesetz <A> & B', name: null, below: 'Entwurf' }, FACE)).toContain('>Gesetz &lt;A> &amp; B<')
  })

  it('breaks between words, into lines of even length', () => {
    expect(lines('Gesetz über eine Änderung des Raumplanungsgesetzes')).toEqual(['Gesetz über eine Änderung', 'des Raumplanungsgesetzes'])
  })

  it('leaves a dash with the word before it', () => {
    expect(lines('Zivilrechtliches Indexierungs-Anpassungsgesetz – ZIAG')?.some((line) => /^[–-]/.test(line))).toBe(false)
  })

  it('breaks a word no line holds at its hyphen, or where two of its nouns meet', () => {
    expect(lines('Umweltverträglichkeitsprüfungsgesetz, Änderung')).toEqual(['Umweltverträglichkeits-', 'prüfungsgesetz, Änderung'])
    expect(lines('Lebensmittelgutachterverordnung')).toEqual(['Lebensmittelgutachter-', 'verordnung'])
    expect(lines('Reisebüroassistent/Reisebüroassistentin-Ausbildungsordnung')).toEqual(['Reisebüroassistent/', 'Reisebüroassistentin-', 'Ausbildungsordnung'])
  })

  it('shows no broken word\'s hyphen inside a line', () => {
    const set = lines('Gesundheitstelematikverordnungsdatenbankgesetz 2027')
    expect(set?.join('').replaceAll('-', '').replaceAll(' ', '')).toBe('Gesundheitstelematikverordnungsdatenbankgesetz2027')
    for (const line of set ?? []) expect(line.slice(0, -1)).not.toMatch(/[-\u00AD]/)
  })

  it('ends a title too long for three lines after a whole word, on „…"', () => {
    const title = 'Verordnung der Salzburger Landesregierung, mit der die Bau-Delegierungsverordnung geändert wird, und vieles mehr'
    const set = lines(title)
    expect(set).toHaveLength(3)
    const said = set!.join(' ').replace(/\u00A0…$/, '')
    expect(title.startsWith(`${said} `) || title.startsWith(`${said},`)).toBe(true)
  })

  it('is not drawn where a letter or a word cannot be set', () => {
    expect(lines('Закон')).toBeNull()
    expect(lines('Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamten')).toBeNull()
  })

  it('keeps every line inside the picture', () => {
    for (const title of ['MMMM MMMM MMMM MMMM MMMM', 'Allgemeine Verwaltungsverfahrensgesetz, Verwaltungsgerichtsverfahrensgesetz u.a., Änderung']) {
      for (const line of lines(title)!) expect(FACE.width(line, DRAFT_HEADLINE.size)).toBeLessThanOrEqual(DRAFT_HEADLINE.width)
    }
  })
})
