/**
 * What each `bild.png` below a detail page reads and says (29.12.2026): the
 * picture's words for a record that is there, a 404 for an address that names
 * nothing, and the level's picture where the source did not answer. The two
 * are told apart by the route alone: a 404 for an outage would leave a
 * preview without a picture for good. What the answer itself does with them
 * is `detailPictureRoute.test.ts`.
 *
 * Run in h3's own router. Mocked: the readers, and the drawing, which hands
 * back the SVG.
 */
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { FONT } from '../scripts/share/template'
import { nitroRequestModules } from './helpers/nitropack'

const { h3 } = await nitroRequestModules()
for (const name of ['createError', 'getHeader', 'getRouterParam', 'isError', 'sendRedirect', 'setHeader', 'setResponseStatus'] as const) vi.stubGlobal(name, h3[name])
vi.stubGlobal('defineEventHandler', h3.eventHandler)
vi.stubGlobal('useStorage', () => ({ getItemRaw: async () => FONT }))
vi.stubGlobal('useRuntimeConfig', () => ({ app: { baseURL: '/' }, public: {} }))
vi.stubGlobal('getCurrentGp', async () => 'XXVIII')

/** The readers behind the routes, each a mock the cases below set. */
const read = vi.hoisted(() => ({
  requireDraft: vi.fn(),
  getRisConsultation: vi.fn(),
  getEuMap: vi.fn(),
  requireVorlageItem: vi.fn(),
  requireAnliegenRecord: vi.fn(),
  getBundLandMap: vi.fn(),
  actHeadOf: vi.fn(),
  directiveHeadFromCellar: vi.fn(),
  proposalOf: vi.fn(),
  initiativeById: vi.fn(),
  eciByNumber: vi.fn(),
  landDraftOfPage: vi.fn(),
  findLandAntrag: vi.fn(),
  landLawEntry: vi.fn(),
}))
for (const name of ['requireDraft', 'getRisConsultation', 'getEuMap'] as const) vi.stubGlobal(name, read[name])
vi.mock('../server/utils/share/draw', () => ({ drawPng: async (svg: string) => Buffer.from(svg) }))
vi.mock('../server/utils/parliament/vorlageDetail', () => ({ requireVorlageItem: read.requireVorlageItem }))
vi.mock('../server/utils/parliament/anliegenService', () => ({ requireAnliegenRecord: read.requireAnliegenRecord }))
vi.mock('../server/utils/bund-land/bundLandMapService', () => ({ getBundLandMap: read.getBundLandMap, actHeadOf: read.actHeadOf }))
vi.mock('../server/utils/eu/cellarService', () => ({ directiveHeadFromCellar: read.directiveHeadFromCellar, proposalOf: read.proposalOf }))
vi.mock('../server/utils/eu/portalService', () => ({ initiativeById: read.initiativeById }))
vi.mock('../server/utils/eu/eciService', () => ({ eciByNumber: read.eciByNumber }))
vi.mock('../server/utils/laender/landRoute', () => ({ landDraftOfPage: read.landDraftOfPage }))
vi.mock('../server/utils/laender/antraege/antraegeService', () => ({ findLandAntrag: read.findLandAntrag }))
vi.mock('../server/utils/laender/landLawsService', () => ({ landLawEntry: read.landLawEntry }))

const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
beforeEach(() => {
  vi.resetAllMocks()
  warn.mockImplementation(() => {})
})
afterAll(() => {
  warn.mockRestore()
  vi.unstubAllGlobals()
})

/** Asks the route of a page's template for the picture of one page of it. */
async function ask(template: string, page: string): Promise<{ status: number; texts: string[]; location: string | null }> {
  const path: string = join(import.meta.dirname, '..', 'server', 'routes', ...template.split('/').filter(Boolean), 'bild.png.ts')
  const { default: handler } = (await import(/* @vite-ignore */ path)) as { default: ReturnType<typeof h3.eventHandler> }
  const router = h3.createRouter().use(`${template.replace(/\[(\w+)\]/g, ':$1')}/bild.png`, handler)
  const answer = await h3.toWebHandler(h3.createApp().use(router))(new Request(`http://localhost${page}/bild.png`))
  const texts = [...(await answer.text()).matchAll(/<text[^>]*>([^<]*)</g)].map(([, text]) => text!.replaceAll('\u00A0', ' '))
  return { status: answer.status, texts: texts.slice(0, -1), location: answer.headers.get('location') }
}

const notFound = () => h3.createError({ statusCode: 404, statusMessage: 'nicht gefunden' })
const outage = () => h3.createError({ statusCode: 503, statusMessage: 'nicht abrufbar' })
const DIRECTIVE = { label: 'Richtlinie (EU) 2024/1069', title: 'Richtlinie (EU) 2024/1069 des Europäischen Parlaments und des Rates vom 11. April 2024 über den Schutz von Personen' }

interface Case {
  template: string
  page: string
  /** The reader's answer for a record that is there, for none, and for a source that did not answer. */
  found: () => void
  none: () => void
  unread: () => void
  texts: string[]
  level: string
}

const CASES: Case[] = [
  {
    template: '/bund/entwuerfe/[gp]/[inr]', page: '/bund/entwuerfe/xxviii/137', level: '/og/bund.png',
    found: () => read.requireDraft.mockResolvedValue({ title: 'Klimagesetz – KliG', citation: '137/ME' }),
    none: () => read.requireDraft.mockRejectedValue(notFound()),
    unread: () => read.requireDraft.mockRejectedValue(outage()),
    texts: ['Klimagesetz – KliG', 'Ministerialentwurf 137/ME'],
  },
  {
    template: '/bund/entwuerfe/[id]', page: '/bund/entwuerfe/BEGUT_COO_2026_100_2_1752739', level: '/og/bund.png',
    found: () => read.getRisConsultation.mockResolvedValue({ title: 'Verordnung, mit der Hebeanlagen geregelt werden (Hebeanlagenverordnung 2027)', kind: 'verordnung' }),
    none: () => read.getRisConsultation.mockResolvedValue(null),
    unread: () => read.getRisConsultation.mockRejectedValue(new Error('timeout')),
    texts: ['Hebeanlagenverordnung 2027', 'Verordnungsentwurf des Bundes'],
  },
  {
    template: '/bund/[kind]/[gp]/[inr]', page: '/bund/vorlagen/XXVIII/727', level: '/og/bund.png',
    found: () => read.requireVorlageItem.mockResolvedValue({ title: 'Bäderhygienegesetz, Änderung', doktyp: 'RV' }),
    none: () => read.requireVorlageItem.mockRejectedValue(notFound()),
    unread: () => read.requireVorlageItem.mockRejectedValue(outage()),
    texts: ['Bäderhygienegesetz, Änderung', 'Regierungsvorlage 727 d.B.'],
  },
  {
    template: '/bund/[kind]/[gp]/[inr]', page: '/bund/buergerinitiativen/XXVIII/12', level: '/og/bund.png',
    found: () => read.requireAnliegenRecord.mockResolvedValue({ title: 'PFAS-Pestizide verbieten' }),
    none: () => read.requireAnliegenRecord.mockRejectedValue(notFound()),
    unread: () => read.requireAnliegenRecord.mockRejectedValue(outage()),
    texts: ['„PFAS-Pestizide verbieten“', 'Bürgerinitiative an den Nationalrat'],
  },
  {
    template: '/bund/bundesratspetitionen/[nr]', page: '/bund/bundesratspetitionen/56', level: '/og/bund.png',
    found: () => read.requireAnliegenRecord.mockResolvedValue({ title: 'Schutzwege für Gerlos' }),
    none: () => read.requireAnliegenRecord.mockRejectedValue(notFound()),
    unread: () => read.requireAnliegenRecord.mockRejectedValue(outage()),
    texts: ['„Schutzwege für Gerlos“', 'Petition an den Bundesrat'],
  },
  {
    template: '/bund/gesetze/[year]/[number]', page: '/bund/gesetze/2025/44', level: '/og/bund.png',
    found: () => {
      read.getBundLandMap.mockResolvedValue({ acts: new Proxy({}, { get: () => ({}) }) })
      read.actHeadOf.mockResolvedValue({ title: null, shortName: 'Schul-Grundsatzgesetz', citation: 'BGBl. I Nr. 44/2025' })
    },
    none: () => read.getBundLandMap.mockResolvedValue({ acts: {} }),
    unread: () => read.getBundLandMap.mockResolvedValue(null),
    texts: ['Schul-Grundsatzgesetz', 'Grundsatzgesetz des Bundes,', 'BGBl. I Nr. 44/2025'],
  },
  {
    template: '/laender/[land]/entwuerfe/[id]', page: '/laender/salzburg/entwuerfe/2026001', level: '/og/laender.png',
    found: () => read.landDraftOfPage.mockResolvedValue({ draft: { title: 'Jagdgesetz 1993; Änderung', kind: 'gesetz', land: 'sbg' } }),
    none: () => read.landDraftOfPage.mockRejectedValue(notFound()),
    unread: () => read.landDraftOfPage.mockRejectedValue(new Error('timeout')),
    texts: ['Jagdgesetz 1993; Änderung', 'Gesetzesentwurf des Landes Salzburg'],
  },
  {
    template: '/laender/[land]/gesetze/[year]/[nr]', page: '/laender/salzburg/gesetze/2026/108', level: '/og/laender.png',
    found: () => read.landLawEntry.mockResolvedValue({ titel: 'Gesetz, mit dem das Tourismusgesetz geändert wird', typ: 'Landesverfassungsgesetz', nr: 'LGBl. Nr. 108/2026', meta: { kurztitel: 'Tourismusgesetz' } }),
    none: () => read.landLawEntry.mockResolvedValue(null),
    unread: () => read.landLawEntry.mockRejectedValue(new Error('timeout')),
    texts: ['Tourismusgesetz', 'Verfassungsgesetz des Landes Salzburg,', 'LGBl. Nr. 108/2026'],
  },
  {
    template: '/eu/[kind]/[year]/[number]', page: '/eu/richtlinien/2024/1069', level: '/og/eu.png',
    found: () => {
      read.getEuMap.mockResolvedValue({ acts: {} })
      read.directiveHeadFromCellar.mockResolvedValue({ state: 'gelesen', act: DIRECTIVE })
    },
    none: () => {
      read.getEuMap.mockResolvedValue({ acts: {} })
      read.directiveHeadFromCellar.mockResolvedValue({ state: 'unbekannt' })
    },
    unread: () => {
      read.getEuMap.mockResolvedValue({ acts: {} })
      read.directiveHeadFromCellar.mockResolvedValue({ state: 'ungelesen' })
    },
    texts: ['Richtlinie (EU) 2024/1069', 'über den Schutz von Personen'],
  },
  {
    template: '/eu/vorschlaege/[year]/[number]', page: '/eu/vorschlaege/2023/533', level: '/og/eu.png',
    found: () => read.proposalOf.mockResolvedValue({ state: 'gelesen', record: { title: 'Vorschlag für eine VERORDNUNG DES EUROPÄISCHEN PARLAMENTS UND DES RATES zur Bekämpfung von Zahlungsverzug' } }),
    none: () => read.proposalOf.mockResolvedValue({ state: 'unbekannt' }),
    unread: () => read.proposalOf.mockResolvedValue({ state: 'ungelesen' }),
    texts: ['Vorschlag für eine Verordnung', 'zur Bekämpfung von Zahlungsverzug'],
  },
  {
    template: '/eu/initiativen/[id]', page: '/eu/initiativen/14807', level: '/og/eu.png',
    found: () => read.initiativeById.mockResolvedValue({ state: 'gelesen', initiative: { titleDe: 'Marktüberwachung', title: 'Market surveillance' } }),
    none: () => read.initiativeById.mockResolvedValue({ state: 'unbekannt' }),
    unread: () => read.initiativeById.mockResolvedValue({ state: 'ungelesen' }),
    texts: ['Marktüberwachung', 'Vorhaben der Europäischen Kommission'],
  },
  {
    template: '/eu/buergerinitiativen/[year]/[number]', page: '/eu/buergerinitiativen/2022/2', level: '/og/eu.png',
    found: () => read.eciByNumber.mockResolvedValue({ state: 'gelesen', initiative: { title: 'Pelzfreies Europa' } }),
    none: () => read.eciByNumber.mockResolvedValue({ state: 'unbekannt' }),
    unread: () => read.eciByNumber.mockResolvedValue({ state: 'ungelesen' }),
    texts: ['„Pelzfreies Europa“', 'Europäische Bürgerinitiative'],
  },
  {
    template: '/laender/[land]/antraege/[id]', page: '/laender/oberoesterreich/antraege/123-2026', level: '/og/laender.png',
    found: () => read.findLandAntrag.mockResolvedValue({ found: { title: 'Oö. Bauordnung, Änderung' } }),
    none: () => read.findLandAntrag.mockResolvedValue(null),
    unread: () => read.findLandAntrag.mockRejectedValue(outage()),
    texts: ['Oö. Bauordnung, Änderung', 'Initiativantrag im Landtag Oberösterreich'],
  },
]

describe.each(CASES)('the picture below $page', ({ template, page, found, none, unread, texts, level }) => {
  it('says what the record is headed with and what it is', async () => {
    found()
    expect(await ask(template, page)).toMatchObject({ status: 200, texts })
  })

  it('is a 404 where the address names nothing', async () => {
    none()
    expect((await ask(template, page)).status).toBe(404)
  })

  it('is the level\'s where the source did not answer', async () => {
    unread()
    expect(await ask(template, page)).toMatchObject({ status: 302, location: level })
    expect(warn.mock.calls[0]![0]).toBe(`[bild] ${template.replace(/\[(\w+)\]/g, ':$1')}/bild.png nicht gezeichnet:`)
  })
})
