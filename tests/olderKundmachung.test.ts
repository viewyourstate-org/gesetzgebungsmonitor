import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation } from '#shared/types'
import type { LgblEntry } from '../server/utils/laender/lgblSearch'

/**
 * A Gesetz whose Landesgesetzblatt is from before RIS's authentic ones: RIS
 * links no Regierungsvorlage there, and the Landesgesetzblatt's own text
 * decides, as a Verordnung's does (`resolveByWording`, 30.12.2026).
 */

const keys = vi.hoisted(() => new Map<string, unknown>())
vi.stubGlobal('defineCachedFunction', (fn: unknown, opts: { name: string; getKey: unknown }) => {
  keys.set(opts.name, opts.getKey)
  return fn
})

const amends = (last: string) => `Das Salzburger Naturschutzgesetz 1999, LGBl Nr 73, zuletzt geändert durch das Gesetz LGBl Nr ${last}, wird geändert wie folgt: `
const DRAFT_TEXT = amends('66/2011') + 'Im § 5 wird nach der Ziffer 8 eingefügt: Eingriffe in geschützte Lebensräume dürfen nur bewilligt werden, wenn eine Ersatzleistung im selben politischen Bezirk erbracht wird und der Bestand der dort lebenden Arten erhalten bleibt.'
const REWRITTEN = 'Im § 24 entfällt der Abs 2 und die Landesregierung hat jährlich bis zum Ende des ersten Quartals einen Bericht über die eingehobenen Beträge vorzulegen.'
/** Another law of the same title: other words, and it follows on from a later amendment. */
const OTHER_TEXT = amends('32/2013') + REWRITTEN
const TITLE = 'Gesetz, mit dem das Salzburger Naturschutzgesetz 1999 geändert wird'

const older = (nr: string, datum: string, titel = TITLE): LgblEntry => ({ nr, typ: 'Landesgesetz', titel, datum, url: `https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Lgbl&Dokumentnummer=${nr.replace(/\D+/g, '_')}`, older: true })
const index = vi.hoisted(() => [] as unknown[])
const texts = vi.hoisted(() => new Map<string, string>())
const units = vi.hoisted(() => ({ value: [] as unknown[] }))
const readDraft = vi.hoisted(() => vi.fn())
vi.mock('../server/utils/laender/lgblIndex', () => ({
  fetchDraftLgblIndex: async () => index,
  lgblRecord: async () => null,
  olderRecord: (e: LgblEntry) => ({ nr: e.nr, datum: e.datum, url: e.url, xmlUrl: `https://ris/${e.nr}.xml`, vorlageUrl: null, older: true }),
  lgblFullText: async () => { throw new Error('asked for the materials RIS does not name there') },
}))
vi.mock('../server/utils/upstream/fetch', async (original) => ({
  ...await original<object>(),
  upstreamText: async (url: string) => {
    const text = texts.get(url)
    if (text === undefined) throw new Error('RIS 503')
    return `<risdok><absatz>${text}</absatz></risdok>`
  },
}))
vi.mock('../server/utils/laender/texts/read', async (original) => ({
  ...await original<object>(),
  draftSource: () => ({ read: readDraft }),
}))

const { resolveKundmachung } = await import('../server/utils/laender/texts/kundmachung')

const draft = {
  id: 'sbg-18286', land: 'sbg', kind: 'gesetz', title: TITLE, startedAt: '2013-05-01', deadline: null, url: '', documents: [], active: false,
  stage: { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 92/2013', via: 'suche', unique: false, older: true },
} as unknown as LandConsultation
const decide = async (of = draft) => {
  const { value, complete } = await resolveKundmachung('sbg', of)
  return { verdict: value && value !== 'widerlegt' ? [value.record.nr, value.certainBy, value.searched] : value, complete }
}

beforeEach(() => {
  readDraft.mockReset().mockImplementation(async () => ({ units: units.value, text: DRAFT_TEXT }))
  units.value = [{ heading: null, text: DRAFT_TEXT }]
  index.length = 0
  texts.clear()
})

describe('a Gesetz found in RIS\'s older collection', () => {
  beforeEach(() => {
    index.push(older('LGBl. Nr. 92/2013', '2013-11-29'))
    texts.set('https://ris/LGBl. Nr. 92/2013.xml', `92. Gesetz vom 30. Oktober 2013. ${DRAFT_TEXT}`)
  })

  it('is confirmed by the Landesgesetzblatt\'s own text', async () => {
    expect(await decide()).toEqual({ verdict: ['LGBl. Nr. 92/2013', 'wortlaut', null], complete: true })
  })

  it('finds another of the same title where that one holds the draft', async () => {
    index.push(older('LGBl. Nr. 41/2014', '2014-06-03'))
    texts.set('https://ris/LGBl. Nr. 41/2014.xml', texts.get('https://ris/LGBl. Nr. 92/2013.xml')!)
    texts.set('https://ris/LGBl. Nr. 92/2013.xml', OTHER_TEXT)
    expect(await decide()).toEqual({ verdict: ['LGBl. Nr. 41/2014', 'wortlaut', 'LGBl. Nr. 92/2013'], complete: true })
  })

  it('is refuted where no candidate\'s text holds the draft', async () => {
    texts.set('https://ris/LGBl. Nr. 92/2013.xml', OTHER_TEXT)
    expect(await decide()).toEqual({ verdict: 'widerlegt', complete: true })
  })

  it('is not refuted by other words alone: the Landtag can have rewritten the law', async () => {
    for (const text of [REWRITTEN, amends('66/2011') + REWRITTEN]) {
      texts.set('https://ris/LGBl. Nr. 92/2013.xml', text)
      expect(await decide()).toEqual({ verdict: null, complete: true })
    }
  })

  it('is neither where a text could not be loaded, or the draft reads as no law', async () => {
    texts.clear()
    expect(await decide()).toEqual({ verdict: null, complete: false })
    texts.set('https://ris/LGBl. Nr. 92/2013.xml', OTHER_TEXT)
    units.value = []
    expect(await decide()).toEqual({ verdict: null, complete: true })
  })
})

/**
 * RIS files much of the older collection under a short title, and the title
 * search misses it or takes a later year's of the full title (`shortTitled`).
 */
describe('a Landesgesetzblatt under a short title', () => {
  const LONG = 'Verordnung der Salzburger Landesregierung, mit der pensionsrechtliche Bestimmungen erlassen werden (Pensionsverordnung 2013)'
  const missed = { ...draft, id: 'sbg-7648', kind: 'verordnung', title: LONG, startedAt: '2012-12-13', stage: undefined, lgblSearch: 'nicht-gefunden' } as LandConsultation
  const file = (nr: string, datum: string, titel: string, text: string) => {
    index.push({ ...older(`LGBl. Nr. ${nr}`, datum, titel), typ: 'Verordnung' })
    texts.set(`https://ris/LGBl. Nr. ${nr}.xml`, text)
  }
  const ALIKE = DRAFT_TEXT.replace('im selben politischen Bezirk', 'in derselben Gemeinde')

  it('is found by the text where the search found none', async () => {
    file('6/2013', '2013-02-14', 'Pensionsverordnung 2013', DRAFT_TEXT)
    expect(await decide(missed)).toEqual({ verdict: ['LGBl. Nr. 6/2013', 'wortlaut', null], complete: true })
  })

  it('is no find by its title alone, and nothing there is refuted', async () => {
    file('6/2013', '2013-02-14', 'Pensionsverordnung 2013', OTHER_TEXT)
    expect(await decide(missed)).toEqual({ verdict: null, complete: true })
    index.push(older('LGBl. Nr. 7/2013', '2013-02-14', 'Salzburger Tierzuchtgesetz 2013'))
    texts.set('https://ris/LGBl. Nr. 7/2013.xml', OTHER_TEXT)
    expect(await decide({ ...missed, kind: 'gesetz', title: 'Gesetz über die Tierzucht im Land Salzburg (Salzburger Tierzuchtgesetz 2013 – S.TZG)' })).toEqual({ verdict: null, complete: true })
    expect(readDraft).toHaveBeenCalledTimes(2)
  })

  it('takes the place of the next year\'s, whose text is nearly the same', async () => {
    file('6/2013', '2013-02-14', 'Pensionsverordnung 2013', DRAFT_TEXT)
    file('6/2014', '2014-02-07', 'Verordnung, mit der pensionsrechtliche Bestimmungen erlassen werden (Pensionsverordnung 2014)', ALIKE)
    const found = { ...missed, lgblSearch: undefined, stage: { ...(draft.stage as object), detail: 'LGBl. Nr. 6/2014' } } as LandConsultation
    expect(await decide(found)).toEqual({ verdict: ['LGBl. Nr. 6/2013', 'wortlaut', 'LGBl. Nr. 6/2014'], complete: true })
  })

  it('leaves two alike undecided where the best is another year\'s, or no year tells them apart', async () => {
    file('6/2014', '2014-02-07', 'Pensionsverordnung 2014', DRAFT_TEXT)
    file('6/2013', '2013-02-14', 'Pensionsverordnung 2013', ALIKE)
    expect(await decide(missed)).toEqual({ verdict: null, complete: true })
    expect(await decide({ ...missed, title: LONG.replace(' 2013', '') })).toEqual({ verdict: null, complete: true })
  })

  it('holds the texts of nearly the same title against each other: RIS misspells one', async () => {
    file('8/2014', '2014-01-30', 'Eigenanteils-Verordnung Magistrat', ALIKE)
    const magistrat = { ...missed, title: 'Verordnung über den Eigenanteil an den Fahrtkosten (Eigenanteils-Verordnung Magistrat)' }
    expect(await decide(magistrat)).toMatchObject({ verdict: ['LGBl. Nr. 8/2014', 'wortlaut', null] })
    file('94/2012', '2012-12-30', 'Eigenanteils-Verordung Magistrat', DRAFT_TEXT)
    expect(await decide(magistrat)).toEqual({ verdict: null, complete: true })
  })

  it('leaves the draft unread where no title fits, and where no search answered', async () => {
    file('7/2013', '2013-02-14', 'Tierzuchtverordnung 2013', DRAFT_TEXT)
    expect(await decide(missed)).toEqual({ verdict: null, complete: true })
    file('6/2013', '2013-02-14', 'Pensionsverordnung 2013', DRAFT_TEXT)
    expect(await decide({ ...missed, lgblSearch: 'nicht-abrufbar' })).toEqual({ verdict: null, complete: true })
    expect(readDraft).not.toHaveBeenCalled()
  })

  it('is decided anew once the search answers: the answer without one is held under another key', () => {
    const key = keys.get('land-kundmachung') as (land: string, d: LandConsultation) => string
    expect(key('sbg', missed)).not.toBe(key('sbg', { ...missed, lgblSearch: 'nicht-abrufbar' }))
  })
})
