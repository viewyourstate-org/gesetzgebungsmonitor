import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * The period's RIS map where two records fit one draft
 * (`server/utils/ris/begutCorpus.ts`, `getRisMapForGp`, 30.12.2026): the
 * draft's record at Parliament is read for that draft alone, and a map whose
 * read fails or hangs says what it said before.
 */

vi.stubGlobal('defineCachedFunction', (fn: unknown) => fn)
vi.stubGlobal('DERIVED_CACHE', '/derived')
vi.stubGlobal('useStorage', () => ({ hasItem: async () => true }))
vi.stubGlobal('createError', (e: object) => Object.assign(new Error('h3'), e))

const OWN = 'Bundesgesetz, mit dem das Allgemeine Sozialversicherungsgesetz, das Beamten-Kranken- und Unfallversicherungsgesetz und das Primärversorgungsgesetz geändert werden'
const record = (id: string, kurztitel: string, titel: string, stelle: string) => ({
  id, kurztitel, titel, abk: null, stelle, beginn: '2026-12-23', ende: '2027-01-18', geaendert: null,
  mainDocument: { html: null, xml: `https://ris.example/${id}.xml`, pdf: null, rtf: null },
  textComparison: null, textComparisonParts: [], textComparisonCandidates: [], textComparisonBundles: [], explanations: null, coverLetter: null, otherDocuments: [],
})
const draft = (inr: number, title: string, ministryCode: string) => ({ gp: 'XXVIII', inr, citation: `${inr}/ME`, title, ministryCode, arrivedAt: '2026-12-23T00:00:00', deadline: '2027-01-18T00:00:00' })

vi.mock('../server/utils/upstream/fetch', () => ({ RIS_API_BASE: 'https://ris.example', risJson: vi.fn(), sleep: vi.fn(async () => {}) }))
vi.mock('../server/utils/ris/risRecord', async (original) => ({ ...(await original<object>()), flattenRisRecord: (doc: unknown) => doc }))
vi.mock('../server/utils/parliament/drafts', () => ({ getDraftsForGp: vi.fn(), getGegenstand: vi.fn() }))

const { risJson } = vi.mocked(await import('../server/utils/upstream/fetch'))
const { getDraftsForGp, getGegenstand } = vi.mocked(await import('../server/utils/parliament/drafts'))
const { getRisMapForGp } = await import('../server/utils/ris/begutCorpus')

const records = [
  record('BEGUT_DIGA', 'DiGA-Gesetz', 'Bundesgesetz, mit dem das Digitale Gesundheitsanwendungen-Gesetz erlassen und das Allgemeine Sozialversicherungsgesetz und das Beamten-Kranken- und Unfallversicherungsgesetz geändert werden', 'BMASGPK (x)'),
  record('BEGUT_OWN', OWN, OWN, 'BMASGPK (x)'),
  record('BEGUT_WEIN', 'Weingesetz 2009, Änderung', 'Bundesgesetz, mit dem das Weingesetz 2009 geändert wird', 'BMLUK (x)'),
]
const answer = (content: object) => ({ content: { ityp: 'ME', gp_code: 'XXVIII', inr: 177, ...content } }) as never
const rowOf = async (inr: number) => (await getRisMapForGp('XXVIII')).rows.find((r) => r.inr === inr)!

beforeEach(() => {
  risJson.mockResolvedValue({ OgdDocumentResults: { OgdDocumentReference: records, Hits: { '#text': '3' } } } as never)
  getDraftsForGp.mockResolvedValue({ items: [
    draft(177, 'Allgemeine Sozialversicherungsgesetz, Beamten-Kranken- und Unfallversicherungsgesetz u.a., Änderung', 'BMASGPK'),
    draft(178, 'Weingesetz 2009, Änderung', 'BMLUK'),
  ] } as never)
  getGegenstand.mockReset()
})
afterEach(() => { vi.useRealTimers() })

describe('a draft two RIS records fit', () => {
  it('has the record its full title names, and no other draft is asked for', async () => {
    getGegenstand.mockResolvedValue(answer({ description: `Ministerialentwurf betreffend ${OWN}` }))
    const map = await getRisMapForGp('XXVIII')
    expect(map.rows.find((r) => r.inr === 177)).toMatchObject({ status: 'matched', risId: 'BEGUT_OWN', risDocument: { xml: 'https://ris.example/BEGUT_OWN.xml' } })
    expect(map.counts).toEqual({ matched: 2, matched_weak: 0, ambiguous: 0, unmatched: 0 })
    expect(getGegenstand.mock.calls).toEqual([['XXVIII', 'ME', 177]])
  })

  it('stays ambiguous, beside a map that stands, where the record is not read', async () => {
    getGegenstand.mockRejectedValue(new Error('Parlament-API nicht erreichbar'))
    const map = await getRisMapForGp('XXVIII')
    expect(map.rows.map((r) => r.status)).toEqual(['ambiguous', 'matched'])
    getGegenstand.mockResolvedValue({ content: null } as never)
    expect((await rowOf(177)).status).toBe('ambiguous')
  })

  it('does not take the title of another item', async () => {
    getGegenstand.mockResolvedValue(answer({ ityp: 'I', description: `Ministerialentwurf betreffend ${OWN}` }))
    expect((await rowOf(177)).status).toBe('ambiguous')
    getGegenstand.mockResolvedValue(answer({ gp_code: 'XXVII', description: `Ministerialentwurf betreffend ${OWN}` }))
    expect((await rowOf(177)).status).toBe('ambiguous')
  })

  it('waits a second for a record that does not come, less than a page waits for the map', async () => {
    vi.useFakeTimers()
    getGegenstand.mockReturnValue(new Promise(() => {}) as never)
    const row = rowOf(177)
    await vi.advanceTimersByTimeAsync(1_000)
    expect((await row).status).toBe('ambiguous')
  })
})
