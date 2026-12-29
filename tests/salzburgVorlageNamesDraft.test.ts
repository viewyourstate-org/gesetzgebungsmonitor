import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation } from '#shared/types'
import type { LgblRecord } from '../server/utils/laender/lgblIndex'

vi.stubGlobal('defineCachedFunction', <A extends unknown[], R>(fn: (...args: A) => R) => fn)

/* The two Landesgesetzblätter the draft could be, and what each one's Vorlage says and links. */
const record = (nr: string, vorlageUrl: string | null, session = '3'): LgblRecord => ({
  nr, datum: '2024-10-11', url: null, xmlUrl: `https://ris/${nr}.xml`, vorlageUrl, vorlageNr: '531', ausschussUrl: null, ausschussNr: null, beschluss: '2024-07-03', periode: '17.', session,
}) as LgblRecord
const VORLAGE = 'https://www.salzburg.gv.at/00201lpi/17Gesetzgebungsperiode/2Session/531.pdf'
const OTHER = 'https://www.salzburg.gv.at/00201lpi/17Gesetzgebungsperiode/3Session/99.pdf'
const DRAFT_TEXT = 'Im § 5 wird nach der Ziffer 8 eingefügt: Eingriffe in geschützte Lebensräume dürfen nur bewilligt werden, wenn eine Ersatzleistung im selben politischen Bezirk erbracht wird und der Bestand der dort lebenden Arten erhalten bleibt.'
const REWRITTEN = 'Im § 24 entfällt der Abs 2 und die Landesregierung hat jährlich bis zum Ende des ersten Quartals einen Bericht über die eingehobenen Beträge vorzulegen.'

const vorlagen = vi.hoisted(() => new Map<string, { text: string; links: string[] | null }>())
const records = vi.hoisted(() => new Map<string, unknown>())
vi.mock('../server/utils/laender/lgblIndex', () => ({
  fetchDraftLgblIndex: async () => [],
  lgblRecord: async (_: string, nr: string) => records.get(nr) ?? null,
  lgblFullText: async () => [...records.values()].slice(1),
}))
vi.mock('../server/utils/upstream/fetch', async (original) => ({
  ...await original<object>(),
  upstreamText: async () => 'zuletzt geändert durch das Gesetz LGBl Nr 41/2022',
}))
vi.mock('../server/utils/laender/amendmentChain', async (original) => ({
  ...await original<object>(),
  lastAmendments: () => new Map([['73/1999', '41/2022']]),
}))
vi.mock('../server/utils/laender/texts/read', async (original) => ({
  ...await original<object>(),
  draftSource: () => ({ read: async () => ({ units: [{ heading: null, text: DRAFT_TEXT }], text: DRAFT_TEXT }) }),
  landPdfBytes: async (url: string) => new TextEncoder().encode(url),
  pagesOfBytes: async (bytes: Uint8Array) => [vorlagen.get(new TextDecoder().decode(bytes))!.text],
  pdfLinks: async (bytes: Uint8Array) => {
    const { links } = vorlagen.get(new TextDecoder().decode(bytes))!
    if (!links) throw new Error('Annotationen nicht lesbar')
    return links
  },
}))

const { salzburgDraftsNamed } = await import('../server/utils/laender/salzburg')
const { resolveKundmachung } = await import('../server/utils/laender/texts/kundmachung')

const draft = {
  id: 'sbg-28633', land: 'sbg', kind: 'gesetz', title: 'Gesetz, mit dem das Salzburger Naturschutzgesetz 1999 geändert wird',
  startedAt: '2023-08-03', deadline: null, url: '', documents: [], active: false,
  stage: { station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 85/2024', via: 'suche', unique: false },
} as unknown as LandConsultation
const read = () => resolveKundmachung('sbg', draft)
const decide = async () => {
  const { value } = await read()
  return value && value !== 'widerlegt' ? [value.record.nr, value.certainBy, value.searched] : value
}

describe('a Regierungsvorlage that names its draft (Salzburg)', () => {
  beforeEach(() => {
    records.clear()
    vorlagen.clear()
    records.set('LGBl. Nr. 85/2024', record('LGBl. Nr. 85/2024', VORLAGE))
    vorlagen.set(VORLAGE, { text: REWRITTEN, links: ['https://service.salzburg.gv.at/pub/get/attachments/28633'] })
  })

  it('reads the draft\'s number off the address of its Stellungnahmen, printed or only linked', () => {
    expect([...salzburgDraftsNamed('Sie sind abrufbar (https://service.salzburg.gv.at/pub/get/attachments/ 32999). Das Bundeskanzleramt', [])]).toEqual(['32999'])
    expect([...salzburgDraftsNamed('', ['https://service.salzburg.gv.at/pub/get/attachments/28633'])]).toEqual(['28633'])
    // A document of another draft that the Vorlage cites is no name for its own (LGBl. Nr. 118/2024).
    expect(salzburgDraftsNamed('service.salzburg.gv.at/pub/get/29376', ['https://service.salzburg.gv.at/pub/get/29382']).size).toBe(0)
  })

  it('decides a draft its Vorlage was rewritten too far to hold', async () => {
    expect(await decide()).toEqual(['LGBl. Nr. 85/2024', 'verweis', null])
  })

  it('lets the text decide first, and says so', async () => {
    vorlagen.set(VORLAGE, { text: DRAFT_TEXT, links: ['https://service.salzburg.gv.at/pub/get/attachments/28633'] })
    expect(await decide()).toEqual(['LGBl. Nr. 85/2024', 'vorlage', null])
  })

  it('keeps the text of a Vorlage whose links cannot be read, and holds the answer no week', async () => {
    vorlagen.set(VORLAGE, { text: DRAFT_TEXT, links: null })
    expect(await decide()).toEqual(['LGBl. Nr. 85/2024', 'vorlage', null])
    expect((await read()).complete).toBe(false)
    // Without its links nobody knows whom it names: it refutes nothing.
    vorlagen.set(VORLAGE, { text: REWRITTEN, links: null })
    expect(await decide()).toBeNull()
  })

  it('finds another Landesgesetzblatt than the title search did', async () => {
    records.set('LGBl. Nr. 90/2024', record('LGBl. Nr. 90/2024', OTHER))
    vorlagen.set(OTHER, vorlagen.get(VORLAGE)!)
    vorlagen.set(VORLAGE, { text: REWRITTEN, links: [] })
    expect(await decide()).toEqual(['LGBl. Nr. 90/2024', 'verweis', 'LGBl. Nr. 85/2024'])
  })

  it('decides nothing where another draft is named, or two Vorlagen name this one', async () => {
    vorlagen.set(VORLAGE, { text: REWRITTEN, links: ['https://service.salzburg.gv.at/pub/get/attachments/19719'] })
    expect(await decide()).toBe('widerlegt')
    records.set('LGBl. Nr. 90/2024', record('LGBl. Nr. 90/2024', OTHER))
    for (const url of [VORLAGE, OTHER]) vorlagen.set(url, { text: REWRITTEN, links: ['https://service.salzburg.gv.at/pub/get/attachments/28633'] })
    expect(await decide()).not.toContain('verweis')
  })
})
