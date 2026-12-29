/**
 * The link to the Textgegenüberstellung on Parliament's document list
 * (`parliamentAnnex`, `server/utils/annex/annexSource.ts`): whose document
 * its label names. Until 29.12.2026 an Antrag's said „des Ministeriums",
 * over the Parlamentsdirektion's own working document. Parliament is mocked.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nitroCachedFunction } from './helpers/nitroCache'

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.stubGlobal('DERIVED_CACHE', '/derived')
vi.mock('../server/utils/parliament/drafts', () => ({ getGegenstand: vi.fn() }))
vi.mock('../server/utils/upstream/fetchDocument', () => ({ fetchDocument: vi.fn() }))
vi.mock('../server/utils/annex/annexPdfService', () => ({ annexFromPdf: vi.fn(), annexFromParliamentPdf: vi.fn() }))

const { getGegenstand } = vi.mocked(await import('../server/utils/parliament/drafts'))
const { parliamentAnnex } = await import('../server/utils/annex/annexSource')

/** Parliament's record of an item with one document group in these formats. */
const record = (title: string, ...types: ('PDF' | 'HTML')[]) =>
  ({ content: { documents: [{ title, documents: types.map((type) => ({ link: `/dokument/XXVIII/A/1/x.${type.toLowerCase()}`, type })) }] } }) as never

beforeEach(() => {
  vi.clearAllMocks()
})

describe('the label of Parliament\'s copy of a Textgegenüberstellung', () => {
  it('names the ministry at a draft and at a Regierungsvorlage', async () => {
    getGegenstand.mockResolvedValue(record('Textgegenüberstellung', 'PDF', 'HTML'))
    for (const ityp of ['ME', 'I'] as const) {
      const annex = await parliamentAnnex('XXVIII', 1, ityp)
      expect(annex.pdf?.label).toBe('Textgegenüberstellung des Ministeriums beim Parlament (PDF)')
      expect(annex.html?.label).toBe('Textgegenüberstellung des Ministeriums beim Parlament (HTML)')
    }
  })

  it('names an Antrag\'s by the title Parliament gives it, never as the ministry\'s', async () => {
    getGegenstand.mockResolvedValue(record('Textgegenüberstellung (Arbeitsdokument ParlDion)', 'PDF', 'HTML'))
    const working = await parliamentAnnex('XXVIII', 1, 'A')
    expect(working.pdf?.label).toBe('Textgegenüberstellung (Arbeitsdokument ParlDion, PDF)')
    expect(working.html?.label).toBe('Textgegenüberstellung (Arbeitsdokument ParlDion, HTML)')
    // A title without a bracket of its own gets one for the format.
    getGegenstand.mockResolvedValue(record('Textgegenüberstellung', 'PDF'))
    const plain = await parliamentAnnex('XXVIII', 2, 'A')
    expect(plain).toEqual({ pdf: { label: 'Textgegenüberstellung (PDF)', url: expect.stringContaining('x.pdf') }, html: null })
  })

  it('links nothing where the list has no Textgegenüberstellung', async () => {
    getGegenstand.mockResolvedValue(record('Gesetzestext (Arbeitsdokument ParlDion)', 'PDF', 'HTML'))
    expect(await parliamentAnnex('XXVIII', 3, 'A')).toEqual({ pdf: null, html: null })
  })
})
