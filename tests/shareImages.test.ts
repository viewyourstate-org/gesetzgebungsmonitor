import { existsSync, globSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HOME_DE } from '../app/utils/home'
import { LEVEL_PAGES_DE } from '../app/utils/levelPages'
import { FACE, FONT, shareSvg } from '../scripts/share/template'
import { demandPicture, detailPictureSvg, euActPicture, proposalPicture } from '../server/utils/share/detailPicture'
import { drawPng } from '../server/utils/share/draw'
import { setInLines } from '../server/utils/share/lines'
import { DETAIL_HEADLINE, FOOT, LINE_BELOW, PAGE_HEADLINE, PICTURE_COLOR, PICTURE_TILE, pictureSvg } from '../server/utils/share/picture'
import { demandOf, inMarks } from '../shared/utils/demandTitle'
import { successorPath } from '../shared/utils/formerPaths'
import { SHARE_HEADLINE_DE, SHARE_IMAGE_HEIGHT, SHARE_IMAGE_IDS, SHARE_IMAGE_WIDTH, detailShareImageOf, shareImageIdOf, shareImageOf } from '../shared/utils/shareImages'
import { SITE_PAGE_TEMPLATES, isSitePage } from '../shared/utils/sitePages'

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

describe('a demand outside its page', () => {
  it('stands in quotation marks, without Parliament\'s note, its own marks single', () => {
    const said = (title: string) => inMarks(demandOf(title))
    expect(said('Volksbegehren "Kein NATO-Beitritt"')).toBe('„Kein NATO-Beitritt“')
    expect(said('Nein zu "Smart Metern" - Verhandlungsgegenstand gem. § 21 Abs. 1a GOG')).toBe('„Nein zu ‚Smart Metern‘“')
  })
})

describe('the picture of a detail page', () => {
  const lines = (title: string, quoted = false) => setInLines(title, DETAIL_HEADLINE, FACE, { quoted })
  const texts = (svg: string | null) => [...(svg ?? '').matchAll(/<text[^>]*>([^<]*)</g)].map(([, text]) => text)

  it('stands below the page and says its title', () => {
    expect(detailShareImageOf('/bund/entwuerfe/XXVIII/137', 'Klimagesetz')).toEqual({
      path: '/bund/entwuerfe/XXVIII/137/bild.png',
      alt: 'Gesetzgebungsmonitor – Klimagesetz',
    })
  })

  it('has an address for every detail page', () => {
    const detailPages = SITE_PAGE_TEMPLATES.filter((page) => page.endsWith(']') && page !== '/laender/[land]')
    const drawn = new Set(globSync('**/bild.png.ts', { cwd: file('server/routes') }).map((path) => `/${path.replace('/bild.png.ts', '')}`))
    // The one route that draws for pages of other templates than its own. Any other page needs its own: a request
    // for it would reach a route that does not know it, and be a 404.
    const items = '/bund/[kind]/[gp]/[inr]'
    const drawnByItems = ['/bund/petitionen/[gp]/[nr]', '/bund/buergerinitiativen/[gp]/[nr]', '/bund/volksbegehren/[gp]/[nr]']
    expect(detailPages.length).toBeGreaterThan(10)
    expect(detailPages.filter((page) => !drawn.has(drawnByItems.includes(page) ? items : page))).toEqual([])
  })

  it('says the name, the title and what kind of draft it is, and nothing else', () => {
    expect(texts(detailPictureSvg({ title: 'Klimagesetz – KliG', name: null, below: 'Ministerialentwurf 137/ME' }, FACE)))
      .toEqual(['Klimagesetz – KliG', 'Ministerialentwurf 137/ME', 'Gesetzgebungsmonitor'].map((t) => t.replace(' –', '\u00A0–')))
  })

  it('is headed with the short name, but not with an abbreviation', () => {
    const headed = (title: string, name: string) => texts(detailPictureSvg({ title, name, below: 'Entwurf' }, FACE))[0]
    expect(headed('Verordnung, mit der etwas geregelt wird (Hebeanlagenverordnung 2027)', 'Hebeanlagenverordnung 2027')).toBe('Hebeanlagenverordnung 2027')
    expect(headed('Bundesstraßennotfallgesetz (BStNG)', 'BStNG')).toBe('Bundesstraßennotfallgesetz')
    // Nor with what stands in parentheses for another reason.
    expect(headed('Gleichhaltung von Zeugnissen aus der Autonomen Provinz Bozen (Südtirol)', 'Südtirol')).toMatch(/^Gleichhaltung/)
  })

  it('leaves out the office that issues a Verordnung, which would fill it alone', () => {
    const headed = (title: string) => texts(detailPictureSvg({ title, name: null, below: 'Entwurf' }, FACE)).slice(0, -2).join(' ')
    expect(headed('Verordnung der Bundesministerin für Arbeit, Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die 2. Tierhaltungsverordnung geändert wird'))
      .toBe('Verordnung, mit der die 2. Tierhaltungsverordnung geändert wird')
    expect(headed('Verordnung des Bundesministers für Finanzen über die Geschäftsordnung des Bewertungsbeirates'))
      .toBe('Verordnung über die Geschäftsordnung des Bewertungsbeirates')
    expect(headed('Verordnung der Salzburger Landesregierung zur Änderung der Hebeanlagenverordnung')).toBe('Verordnung zur Änderung der Hebeanlagenverordnung')
    // A second office goes with the first: cut there, the draft would name the one that only agrees.
    expect(headed('Verordnung des Bundesministers für Arbeit und Wirtschaft, im Einvernehmen mit dem Bundesminister für Soziales, Gesundheit, Pflege und Konsumentenschutz, mit der die Lehrberufslisteverordnung geändert wird'))
      .toBe('Verordnung, mit der die Lehrberufslisteverordnung geändert wird')
    // An office the draft is about, not from, stays.
    expect(headed('Verordnung über die Bundesministerin für Finanzen')).toBe('Verordnung über die Bundesministerin für Finanzen')
  })

  it('escapes what an SVG would read as its own', () => {
    expect(detailPictureSvg({ title: 'Gesetz <A> & B', name: null, below: 'Entwurf' }, FACE)).toContain('>Gesetz &lt;A> &amp; B<')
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

  it('keeps the number of an act and the name of a Land on one line', () => {
    const set = lines('Änderung der Verordnungen (EU) 2016/679, (EU) 2016/1036, (EG) Nr. 663/2009')!
    for (const line of set) expect(line).not.toMatch(/(?:\((?:EU|EG)\)|Nr\.)$/)
    const below = setInLines('Gesetz des Landes Niederösterreich, LGBl. Nr. 7/2026', LINE_BELOW, FACE)
    expect(below?.map((line) => line.replaceAll('\u00A0', ' '))).toEqual(['Gesetz des Landes Niederösterreich,', 'LGBl. Nr. 7/2026'])
  })

  it('quotes a demand, also where it is cut, and makes its own marks single', () => {
    expect(lines('Nein zum Pandemievertrag der WHO', true)?.join(' ')).toBe('„Nein zum Pandemievertrag der WHO“')
    expect(lines('Konsequenzen aus dem "Fall Anna"', true)?.join(' ')).toBe('„Konsequenzen aus dem ‚Fall Anna‘“')
    const cut = lines('Wiedereinführung der Haltestelle Leogang Steinberge und Erhalt der Haltestellen Gerling und Eschenau', true)!
    expect(cut).toHaveLength(3)
    expect(cut.join(' ')).toMatch(/^„Wieder.*…“$/)
  })

  it('names a Volksbegehren by what it demands', () => {
    const demand = (title: string) => demandPicture(title, 'Volksbegehren').title
    expect(demand('Volksbegehren "Kein NATO-Beitritt" - Verhandlungsgegenstand gem. § 21 Abs. 1a GOG')).toBe('Kein NATO-Beitritt')
    expect(demand('Volksbegehren "ORF-Haushaltsabgabe NEIN“')).toBe('ORF-Haushaltsabgabe NEIN')
    // Marks around a part of the title stay the title's.
    expect(demand('"Schülertransport" der Marktgemeinde Passail')).toBe('"Schülertransport" der Marktgemeinde Passail')
  })

  it('heads an act of the EU with its number and says below what it is about', () => {
    expect(euActPicture('Richtlinie (EU) 2025/1237', 'zur Änderung der Richtlinie 92/43/EWG des Rates in Bezug auf den Schutzstatus des Wolfs')).toEqual({
      title: 'Richtlinie (EU) 2025/1237',
      below: 'zur Änderung der Richtlinie 92/43/EWG in Bezug auf den Schutzstatus des Wolfs',
    })
    expect(euActPicture('Richtlinie (EU) 2025/1237', null).below).toBe('Rechtsakt der Europäischen Union')
  })

  it('heads a proposal with its name, else with the kind of act', () => {
    expect(proposalPicture('Vorschlag für eine VERORDNUNG DES EUROPÄISCHEN PARLAMENTS UND DES RATES zur Bekämpfung von Zahlungsverzug', null))
      .toEqual({ title: 'Vorschlag für eine Verordnung', below: 'zur Bekämpfung von Zahlungsverzug' })
    expect(proposalPicture('Vorschlag für einen BESCHLUSS DES RATES über den Beitritt', null).title).toBe('Vorschlag für einen Beschluss')
    expect(proposalPicture('Vorschlag für eine VERORDNUNG DES RATES zur Vereinfachung (Digital-Omnibus-Verordnung)', 'Digital-Omnibus-Verordnung'))
      .toMatchObject({ name: 'Digital-Omnibus-Verordnung', below: 'Vorschlag der Europäischen Kommission' })
    expect(proposalPicture('Proposal for a COUNCIL DIRECTIVE', null)).toMatchObject({ title: 'Proposal for a COUNCIL DIRECTIVE', below: 'Vorschlag der Europäischen Kommission' })
  })

  it('ends above the sign at the foot, however many lines it takes', () => {
    const full = (n: number) => Array.from({ length: n }, () => 'g')
    for (const style of [PAGE_HEADLINE, DETAIL_HEADLINE]) {
      const baselines = [...pictureSvg(full(style.lines), style, full(LINE_BELOW.lines)).matchAll(/y="(\d+)" font-size="\d+" fill="[^"]*">g</g)].map(([, y]) => Number(y))
      expect(baselines).toHaveLength(style.lines + LINE_BELOW.lines)
      expect(Math.max(...baselines) + LINE_BELOW.size / 4).toBeLessThan(FOOT.top)
    }
  })

  it('keeps every line inside the picture', () => {
    for (const title of ['MMMM MMMM MMMM MMMM MMMM', 'Allgemeine Verwaltungsverfahrensgesetz, Verwaltungsgerichtsverfahrensgesetz u.a., Änderung']) {
      for (const line of lines(title)!) expect(FACE.width(line, DETAIL_HEADLINE.size)).toBeLessThanOrEqual(DETAIL_HEADLINE.width)
    }
  })
})
