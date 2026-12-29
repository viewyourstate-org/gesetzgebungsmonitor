import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation } from '#shared/types'
import type { LgblEntry } from '../server/utils/laender/lgblSearch'

/**
 * A Gesetz whose Landesgesetzblatt is from before RIS's authentic ones: RIS
 * links no Regierungsvorlage there, and the Landesgesetzblatt's own text
 * decides, as a Verordnung's does (`resolveByWording`, 30.12.2026).
 */

vi.stubGlobal('defineCachedFunction', <A extends unknown[], R>(fn: (...args: A) => R) => fn)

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
  draftSource: () => ({ read: async () => ({ units: units.value, text: DRAFT_TEXT }) }),
}))

const { resolveKundmachung } = await import('../server/utils/laender/texts/kundmachung')

const draft = {
  id: 'sbg-18286', land: 'sbg', kind: 'gesetz', title: TITLE, startedAt: '2013-05-01', deadline: null, url: '', documents: [], active: false,
  stage: { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 92/2013', via: 'suche', unique: false, older: true },
} as unknown as LandConsultation
const decide = async () => {
  const { value, complete } = await resolveKundmachung('sbg', draft)
  return { verdict: value && value !== 'widerlegt' ? [value.record.nr, value.certainBy, value.searched] : value, complete }
}

describe('a Gesetz found in RIS\'s older collection', () => {
  beforeEach(() => {
    index.length = 0
    index.push(older('LGBl. Nr. 92/2013', '2013-11-29'))
    texts.clear()
    texts.set('https://ris/LGBl. Nr. 92/2013.xml', `92. Gesetz vom 30. Oktober 2013. ${DRAFT_TEXT}`)
    units.value = [{ heading: null, text: DRAFT_TEXT }]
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
