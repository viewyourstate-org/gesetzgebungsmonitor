import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandDraftDetail } from '../shared/types'
import type { TguParagraph } from '../server/utils/laender/landTgu'

/**
 * The comparison of a Land's Textgegenüberstellung with RIS
 * (`server/utils/laender/landTguService.ts`), with the reader and RIS
 * replaced: what the page is told about every § it does not show.
 *
 * Kärnten's reader stands in for all of them — the service treats every
 * Land's §§ alike once they are read.
 */

vi.mock('../server/utils/laender/landKons', () => ({ lawInForce: vi.fn(), paragraphText: vi.fn(), paragraphByPhrase: vi.fn() }))
// `isMailTitle` is the module's own: the pick of the Textgegenüberstellung asks it (05.12.2026), and a stand-in would only repeat it.
vi.mock('../server/utils/laender/texts/read', async (importOriginal) => ({
  landPdfBytes: vi.fn(async () => new Uint8Array()),
  draftSource: vi.fn(),
  isMailTitle: (await importOriginal<typeof import('../server/utils/laender/texts/read')>()).isMailTitle,
}))
vi.mock('../server/utils/annex/annexPdfPages', () => ({ pagesOf: vi.fn(async () => [{ width: 842, items: [] }]) }))
// Salzburg's two columns, as the Bund's reader returns their rows (`readSalzburg`).
vi.mock('../server/utils/annex/annexPdf', () => ({ parseAnnexPdf: vi.fn(() => ({ rows: [], droppedPages: 0 })) }))
// Steiermark's form is told by the header pair of the document's pages (`readSteiermark`).
vi.mock('../server/utils/laender/landTguPdf', () => ({ tguPages: vi.fn(async () => []) }))
vi.mock('../server/utils/laender/landTguColourPages', () => ({ colourTguPages: vi.fn(async () => []) }))
vi.mock('../server/utils/laender/landTguColour', () => ({ colourTguReading: vi.fn(() => ({ paragraphs: [] })), colourTguDated: vi.fn(() => null) }))
vi.mock('../server/utils/laender/landTguKaernten', () => {
  const ktnTguParagraphs = vi.fn()
  return { ktnTguParagraphs, ktnTguReading: vi.fn((pages: unknown, laws: unknown) => ({ paragraphs: ktnTguParagraphs(pages, laws) })) }
})

const { lawInForce, paragraphText, paragraphByPhrase } = vi.mocked(await import('../server/utils/laender/landKons'))
const { draftSource, landPdfBytes } = vi.mocked(await import('../server/utils/laender/texts/read'))
const { ktnTguParagraphs, ktnTguReading } = vi.mocked(await import('../server/utils/laender/landTguKaernten'))
const { pagesOf } = vi.mocked(await import('../server/utils/annex/annexPdfPages'))
const { parseAnnexPdf } = vi.mocked(await import('../server/utils/annex/annexPdf'))
const { tguPages } = vi.mocked(await import('../server/utils/laender/landTguPdf'))
const { colourTguReading } = vi.mocked(await import('../server/utils/laender/landTguColour'))
const { compareTgu, continuesParagraph, lawBetween, ooeColumnPages, sideBySide, withFullStops, withoutPageNumber, withoutWienHead } = await import('../server/utils/laender/landTguService')

const LAW = 'Kärntner Beispielgesetz'
const detail = (title = `Gesetz, mit dem das ${LAW} geändert wird`): LandDraftDetail => ({
  draft: {
    id: 'ktn-1-2025-1', land: 'ktn', kind: 'gesetz', title, startedAt: '2025-03-01', deadline: '2025-04-01', active: false,
    url: 'https://www.ktn.gv.at/e.pdf',
    documents: [{ title: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf' }, { title: 'Textgegenüberstellung', url: 'https://www.ktn.gv.at/t.pdf' }],
  },
  statements: null, statementsUrl: null, filing: { kind: 'document' }, summary: null, procedure: null, landtag: null,
  retentionNote: null, listUrl: 'https://www.ktn.gv.at/', comparisons: [['geltend', 'entwurf']],
} as unknown as LandDraftDetail)

/**
 * RIS's § text, as `standsInRis` reads it: the § heading's words, then its
 * body — after RIS's „Text" heading, where its law text begins
 * (`risLawText`), and before its own fields.
 */
const ris = (text: string) => `<nutzdaten><ueberschrift typ="titel" halign="j">Text</ueberschrift>${text}<ueberschrift typ="titel" halign="j">Im RIS seit</ueberschrift><absatz typ="erltext" ct="veroeffentlicht" halign="j">01.01.2020</absatz></nutzdaten>`
const TEXT_5 = 'Begriffe (1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen.'
const para = (number: string, over: Partial<TguParagraph> = {}): TguParagraph => ({ law: LAW, number, old: [], neu: [], changed: true, ...over })

/** RIS knows §§ 5 and 6 of the law, in the words above. */
function risKnows(paras: Record<string, string> = { 5: TEXT_5, 6: 'Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.' }) {
  lawInForce.mockImplementation(async (_land, law) => (law === LAW ? new Map(Object.keys(paras).map((n) => [n, `ris:${n}`])) : new Map()))
  paragraphText.mockImplementation(async (url: string) => ris(paras[url.slice('ris:'.length)] ?? ''))
}

beforeEach(() => {
  vi.clearAllMocks()
  paragraphByPhrase.mockResolvedValue(null)
  draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf', publisher: 'Land Kärnten' }, read: async () => ({ units: null, text: '' }) })
  risKnows()
})

const reasonsOf = (r: { withheld: { id: string; reason?: string }[] }) => Object.fromEntries(r.withheld.map((w) => [w.id, w.reason ?? 'standing']))

describe('compareTgu — every § not shown, with why (25.10.2026)', () => {
  it('shows a new § RIS does not have yet, and says of one RIS cannot rule out that it is new — not that its text differs', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('5', { old: [TEXT_5], neu: ['Begriffe (1) Begriffe sind neu zu verstehen.'] }),
      para('5a', { neu: ['Ausnahmen (1) Ausnahmen gibt es keine.'] }),
      para('6', { neu: ['Pflichten (1) Neu gefasst.'] }),
    ])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => [u.id, u.change])).toEqual([['§5', 'changed'], ['§5a', 'inserted']])
    // § 6 is printed as new, but RIS has a § 6: inserted, not „nicht wortgleich".
    expect(reasonsOf(r)).toEqual({ '§6': 'inserted' })
  })

  it('shows a § whose text in force has one figure otherwise than RIS, and names the difference (31.12.2026)', async () => {
    const inForce = 'Fristen (1) Die Behörde hat über den Antrag binnen 20 Tagen nach seinem Einlangen zu entscheiden, sofern der Antrag vollständig ist und die Beilagen in deutscher Sprache vorliegen; sie hat die Entscheidung der antragstellenden Person unverzüglich schriftlich mitzuteilen und im Akt zu vermerken, wann die Mitteilung abgefertigt worden ist und auf welchem Weg.'
    risKnows({ 5: inForce, 6: TEXT_5 })
    ktnTguParagraphs.mockReturnValue([
      para('5', { old: [inForce.replace('20 Tagen', '30 Tagen')], neu: [`${inForce.replace('20 Tagen', '30 Tagen')} (2) Neu.`] }),
      para('6', { old: [TEXT_5], neu: [`${TEXT_5} (2) Neu.`] }),
    ])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => u.id)).toEqual(['§5', '§6'])
    expect(r.leftColumn).toEqual([{ law: LAW, id: '§5', change: 'changed', differences: [{ word: '20', printed: 'Antrag binnen 30', standing: 'Antrag binnen 20' }] }])
  })

  it('names it at the § that moves, not at the one struck under its new number (31.12.2026)', async () => {
    const moved = 'Fristen (1) Die Behörde hat über den Antrag binnen 20 Tagen nach seinem Einlangen zu entscheiden, sofern der Antrag vollständig ist und die Beilagen in deutscher Sprache vorliegen; sie hat die Entscheidung der antragstellenden Person unverzüglich schriftlich mitzuteilen und im Akt zu vermerken, wann die Mitteilung abgefertigt worden ist und auf welchem Weg.'
    risKnows({ 5: TEXT_5, 6: moved })
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf', publisher: 'Land Kärnten' }, read: async () => ({ units: null, text: '1. § 5 entfällt. 2. § 6 erhält die Bezeichnung „§ 5“.' }) })
    const printed = moved.replace('20 Tagen', '30 Tagen')
    ktnTguParagraphs.mockReturnValue([para('5', { old: [TEXT_5] }), para('5', { from: '6', old: [printed], neu: [`${printed} (2) Neu.`] })])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => [u.id, u.fromId, u.change])).toEqual([['§5', '§5', 'removed'], ['§5', '§6', 'changed']])
    expect(r.leftColumn?.map((l) => [l.id, l.change])).toEqual([['§5', 'changed']])
  })

  it('says of every new § why, where RIS knows the law under no name the draft uses', async () => {
    lawInForce.mockResolvedValue(new Map())
    ktnTguParagraphs.mockReturnValue([para('55b', { neu: ['Neu (1) Ganz neu.'] }), para('95a', { neu: ['Neu (1) Auch neu.'] })])
    const r = (await compareTgu('ktn', detail())).value
    expect(reasonsOf(r)).toEqual({ '§55b': 'inserted', '§95a': 'inserted' })
  })

  it('names a § whose text in force RIS refuses as such, and an elided one RIS lacks as elided', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('5', { old: ['Begriffe (1) Begriffe sind ganz anders zu verstehen, als sie hier stehen.'], neu: ['Begriffe (1) Neu.'] }),
      para('6', { old: [TEXT_5], neu: ['x'] }),
      para('9', { old: ['(1) bis (4) …'], neu: ['(1) bis (4) …', '(5) Neu.'] }),
    ])
    const r = (await compareTgu('ktn', detail())).value
    expect(reasonsOf(r)).toEqual({ '§5': 'standing', '§6': 'standing', '§9': 'elided' })
  })

  it('holds a § against RIS without the heading of the division it opens, which RIS files with no § (Salzburg 31780 § 6, 30.12.2026)', async () => {
    paragraphText.mockResolvedValue(ris('<ueberschrift typ="para" ct="text" halign="c">Begriffe</ueberschrift><ueberschrift typ="para" ct="text" halign="c">§ 5</ueberschrift>(1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen.'))
    const p = (text: string) => ({ old: ['2. Abschnitt Allgemeine Bestimmungen Begriffe', text], neu: ['2. Abschnitt Allgemeine Bestimmungen Begriffe', '(1) Begriffe sind neu zu verstehen.'] })
    ktnTguParagraphs.mockReturnValue([para('5', p('(1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen.'))])
    expect((await compareTgu('ktn', detail())).value.units).toMatchObject([{ id: '§5', change: 'changed', heading: 'Begriffe', fromText: '(1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen.' }])
    ktnTguParagraphs.mockReturnValue([para('5', p('(1) Begriffe sind in diesem Gesetz ganz anders zu verstehen, als sie hier stehen.'))])
    expect(reasonsOf((await compareTgu('ktn', detail())).value)).toEqual({ '§5': 'standing' })
  })

  it('names a § without new text whose repeal the draft does not state as such, not as refused by RIS', async () => {
    ktnTguParagraphs.mockReturnValue([para('5', { old: [TEXT_5] }), para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] })])
    const r = (await compareTgu('ktn', detail())).value
    expect(reasonsOf(r)).toEqual({ '§5': 'deletion' })
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf', publisher: 'Land Kärnten' }, read: async () => ({ units: null, text: '1. § 5 entfällt.' }) })
    expect(((await compareTgu('ktn', detail())).value).units.map((u) => [u.id, u.change])).toEqual([['§5', 'removed'], ['§6', 'changed']])
  })

  it('asks the draft for the repeal of an elided § too (Steiermark, 14.03.2014: „§ 57 (1) ……" beside a new Abs. 10)', async () => {
    ktnTguParagraphs.mockReturnValue([para('5', { old: ['Begriffe (1) ……………'] }), para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] })])
    expect(reasonsOf((await compareTgu('ktn', detail())).value)).toEqual({ '§5': 'deletion' })
  })

  it('takes a § of which only a later Absatz is printed for no new one, whatever RIS lacks (Steiermark, 2011: § 83 (13))', async () => {
    ktnTguParagraphs.mockReturnValue([para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }), para('83', { neu: ['Inkrafttreten von Novellen …… (13) Die Änderung des § 6 tritt in Kraft.'] })])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => u.id)).toEqual(['§6'])
    expect(reasonsOf(r)).toEqual({ '§83': 'unsure' })
    expect(['Zuschuss (1) Der Zuschuss (§ 3) …', 'Übergangsbestimmung zur Novelle LGBl. Nr. … (1) Auf …', 'Genehmigungsfiktion Auf Verfahren nach § 3 …'].map(continuesParagraph)).toEqual([false, false, false])
  })

  it('files a § a package names no law for under the law beside it only where the numbers run on to it and nothing speaks against it', () => {
    const at = (numbers: string[], placed: (string | null)[]) => lawBetween(numbers.map((number) => ({ number })), placed, placed.indexOf('later'))
    expect(at(['53', '53a', '54'], ['Jagdgesetz', 'later', 'Jagdgesetz'])).toBe('Jagdgesetz')
    expect(at(['119d', '119h', '3'], ['Baugesetz', 'later', null]), 'the numbers begin anew behind it').toBe('Baugesetz')
    expect(at(['119h', '3a', '4'], ['Baugesetz', 'later', 'Tanzschulgesetz']), 'and before it').toBe('Tanzschulgesetz')
    expect(at(['45', '46a', '47'], ['Jagdgesetz', 'later', null]), 'a § RIS refused beside it').toBeNull()
    expect(at(['45', '46a', '47'], ['Jagdgesetz', 'later', 'Baugesetz'])).toBeNull()
    expect(at(['46a'], ['later'])).toBeNull()
  })

  it('names a § printed without any text as unsure — it was shown empty, which is gone, where RIS lacked its number', async () => {
    ktnTguParagraphs.mockReturnValue([para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }), para('25')])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => u.id)).toEqual(['§6'])
    expect(reasonsOf(r)).toEqual({ '§25': 'unsure' })
  })

  it('names a § printed twice as such', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }),
      para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Anders neu.'] }),
      para('5', { old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
    ])
    expect(reasonsOf((await compareTgu('ktn', detail())).value)).toEqual({ '§6': 'twice' })
  })

  it('names a § printed unchanged but cut short in both columns as unsure, never „unverändert" (Salzburg 34574 § 3, 19.11.2026)', async () => {
    risKnows({ 5: TEXT_5, 6: 'Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen. (2) Wer sie verletzt, hat die Folgen zu tragen, die das Gesetz bestimmt.' })
    const cut = ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz']
    ktnTguParagraphs.mockReturnValue([para('5', { old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }), para('6', { old: cut, neu: cut, changed: false })])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => [u.id, u.change])).toEqual([['§5', 'changed']])
    expect(reasonsOf(r)).toEqual({ '§6': 'unsure' })
  })

  it('hands on the reader\'s own reasons', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('5', { old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
      para('6', { unread: true, because: 'wording' }),
      para('7', { unread: true }),
      para('8', { unread: true, because: 'unsure' }),
    ])
    expect(reasonsOf((await compareTgu('ktn', detail())).value)).toEqual({ '§6': 'wording', '§7': 'unread', '§8': 'unsure' })
  })
})

describe('compareTgu — nothing shown, everything named (25.10.2026)', () => {
  it('names every § where the reader composes none of them (Kärnten 15193/2025: 21 §§, none named)', async () => {
    ktnTguParagraphs.mockReturnValue([para('3', { unread: true, because: 'wording' }), para('14b', { unread: true }), para('3', { unread: true, because: 'wording' })])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.available).toBe(false)
    expect(r.unavailableReason).toMatch(/^Nicht lesbar: Aus dieser Textgegenüberstellung zeigt der Monitor keinen Paragraphen/)
    expect(r.withheld).toEqual([{ law: LAW, id: '§3', reason: 'wording' }, { law: LAW, id: '§14b', reason: 'unread' }])
    expect(lawInForce).not.toHaveBeenCalled()
  })

  it('names them where RIS confirms none, each with why', async () => {
    ktnTguParagraphs.mockReturnValue([para('5', { old: ['Begriffe (1) Ganz anders, als RIS es druckt, und das in vielen Worten.'], neu: ['x'] }), para('9', { unread: true })])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.available).toBe(false)
    expect(reasonsOf(r)).toEqual({ '§5': 'standing', '§9': 'unread' })
  })

  it('says only that it found nothing, where it read no § at all', async () => {
    ktnTguParagraphs.mockReturnValue([])
    const r = (await compareTgu('ktn', detail())).value
    expect(r).toMatchObject({ available: false, unavailableReason: 'Nicht lesbar: In der Textgegenüberstellung fand der Monitor keine Paragraphen, die er lesen kann.', withheld: [] })
  })
})

describe('compareTgu — a failed read is no verdict (25.10.2026)', () => {
  const two = () => [
    para('5', { old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
    para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }),
  ]

  it('is complete where every read answered', async () => {
    ktnTguParagraphs.mockReturnValue(two())
    expect(await compareTgu('ktn', detail())).toMatchObject({ complete: true, value: { available: true, withheld: [] } })
  })

  it('names the §§ of a law RIS did not answer for as unchecked, not as refused, and is incomplete', async () => {
    ktnTguParagraphs.mockReturnValue([...two(), para('5a', { neu: ['Neu (1) Ganz neu.'] })])
    lawInForce.mockRejectedValue(new Error('RIS timed out'))
    const r = await compareTgu('ktn', detail())
    expect(r.complete).toBe(false)
    expect(reasonsOf(r.value)).toEqual({ '§5': 'unchecked', '§6': 'unchecked', '§5a': 'unchecked' })
  })

  it('names only the § whose own text RIS did not deliver', async () => {
    ktnTguParagraphs.mockReturnValue(two())
    const ok = paragraphText.getMockImplementation()!
    paragraphText.mockImplementation(async (url: string) => (url === 'ris:6' ? Promise.reject(new Error('502')) : ok(url)))
    const r = await compareTgu('ktn', detail())
    expect(r.complete).toBe(false)
    expect(r.value.units.map((u) => u.id)).toEqual(['§5'])
    expect(reasonsOf(r.value)).toEqual({ '§6': 'unchecked' })
  })

  it('takes a draft it could not read for no repeal, but for unchecked', async () => {
    ktnTguParagraphs.mockReturnValue([para('5', { old: [TEXT_5] }), two()[1]!])
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf', publisher: 'Land Kärnten' }, read: () => Promise.reject(new Error('timeout')) })
    const r = await compareTgu('ktn', detail())
    expect(r.complete).toBe(false)
    expect(reasonsOf(r.value)).toEqual({ '§5': 'unchecked' })
  })
})

describe('compareTgu — one law, one group (25.10.2026)', () => {
  it('files the withheld §§ of a law RIS knows by another name where it confirmed the others', async () => {
    // The draft names the law as it was called; RIS confirms § 5 under its present name.
    lawInForce.mockResolvedValue(new Map())
    paragraphByPhrase.mockResolvedValue({ url: 'ris:5', law: 'Kärntner Bildungsbaufondsgesetz – K-BBFG' })
    ktnTguParagraphs.mockReturnValue([
      para('5', { law: 'Kärntner Schulbaufondsgesetz', old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
      para('6', { law: 'Kärntner Schulbaufondsgesetz', unread: true, because: 'wording' }),
    ])
    const r = (await compareTgu('ktn', detail('Gesetz, mit dem das Kärntner Schulbaufondsgesetz geändert wird'))).value
    expect(r.units.map((u) => u.article)).toEqual(['Kärntner Bildungsbaufondsgesetz – K-BBFG'])
    expect(r.withheld).toEqual([{ law: 'Kärntner Bildungsbaufondsgesetz – K-BBFG', id: '§6', reason: 'wording' }])
    // Headed by the name the draft prints, RIS's after it; the group stays RIS's (26.10.2026).
    expect(r.renamed).toEqual([{ law: 'Kärntner Bildungsbaufondsgesetz – K-BBFG', printed: 'Kärntner Schulbaufondsgesetz' }])
  })

  it('keeps RIS\'s name where the draft declines the adjective after its article, and files the withheld §§ there', async () => {
    lawInForce.mockResolvedValue(new Map())
    paragraphByPhrase.mockResolvedValue({ url: 'ris:5', law: 'Kärntner landwirtschaftliches Schulgesetz 1993 - K-LSchG' })
    ktnTguParagraphs.mockReturnValue([
      para('5', { law: 'Kärntner landwirtschaftliche Schulgesetz 1993', old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
      para('6', { law: 'Kärntner landwirtschaftliche Schulgesetz 1993', unread: true }),
    ])
    const r = (await compareTgu('ktn', detail('Gesetz, mit dem das Kärntner landwirtschaftliche Schulgesetz 1993 geändert wird'))).value
    expect(r.units.map((u) => u.article)).toEqual(['Kärntner landwirtschaftliches Schulgesetz 1993 - K-LSchG'])
    expect(r.withheld.map((w) => w.law)).toEqual(['Kärntner landwirtschaftliches Schulgesetz 1993 - K-LSchG'])
    // One name, declined: not renamed.
    expect(r.renamed).toBeUndefined()
  })

  // Salzburg 18151: the Land's document sets the old law against the new one, § by number.
  it('says which new law a group of the law in force stands beside, where the draft puts it in that law\'s place', async () => {
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf', publisher: 'Land Kärnten' }, read: async () => ({ units: null, text: '§ 9 (2) Gleichzeitig tritt das Kärntner Beispielgesetz, LGBl Nr 1/2000, zuletzt geändert durch das Gesetz LGBl Nr 2/2020, außer Kraft.' }) })
    // The title amends no law; RIS finds the one in force by the §'s words.
    paragraphByPhrase.mockResolvedValue({ url: 'ris:5', law: LAW })
    ktnTguParagraphs.mockReturnValue([para('5', { law: null, old: [TEXT_5], neu: ['Begriffe (1) Neu.'] })])
    const r = (await compareTgu('ktn', detail(`Gesetz, mit dem ein ${LAW} 2026 erlassen wird`))).value
    expect(r.units.map((u) => [u.article, u.id])).toEqual([[LAW, '§5']])
    expect(r.replaced).toEqual([{ law: LAW, by: `${LAW} 2026` }])
    expect(r.renamed).toBeUndefined()
  })

  it('asks RIS for the elided and new §§ of a renamed law under the name it confirmed the others under (Salzburg 19504)', async () => {
    const NOW = 'Kärntner Bildungsbaufondsgesetz – K-BBFG'
    lawInForce.mockImplementation(async (_land, law) => (law === NOW ? new Map([['5', 'ris:5'], ['6', 'ris:6']]) : new Map()))
    paragraphByPhrase.mockResolvedValue({ url: 'ris:5', law: NOW })
    ktnTguParagraphs.mockReturnValue([
      para('5', { law: 'Kärntner Schulbaufondsgesetz', old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
      para('6', { law: 'Kärntner Schulbaufondsgesetz', old: ['Pflichten (1) bis (3) …'], neu: ['Pflichten (1) bis (3) … (4) Neu.'] }),
      para('7', { law: 'Kärntner Schulbaufondsgesetz', neu: ['Neu (1) Ganz neu.'] }),
    ])
    const r = (await compareTgu('ktn', detail('Gesetz, mit dem das Kärntner Schulbaufondsgesetz geändert wird'))).value
    expect(r.units.map((u) => [u.article, u.id, u.change])).toEqual([[NOW, '§5', 'changed'], [NOW, '§6', 'changed'], [NOW, '§7', 'inserted']])
    expect(r.withheld).toEqual([])
  })

  it('leaves a law alone whose confirmed §§ stand under more than one law', async () => {
    lawInForce.mockResolvedValue(new Map())
    paragraphByPhrase.mockImplementation(async (_l: string, _ph: string, n: string) => ({ url: `ris:${n}`, law: n === '5' ? 'Gesetz A' : 'Gesetz B' }))
    ktnTguParagraphs.mockReturnValue([
      para('5', { law: 'Kärntner Sammelgesetz', old: [TEXT_5], neu: ['Begriffe (1) Neu.'] }),
      para('6', { law: 'Kärntner Sammelgesetz', old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }),
      para('7', { law: 'Kärntner Sammelgesetz', unread: true }),
    ])
    const r = (await compareTgu('ktn', detail('Gesetz, mit dem das Kärntner Sammelgesetz geändert wird'))).value
    expect(r.withheld).toEqual([{ law: 'Kärntner Sammelgesetz', id: '§7', reason: 'unread' }])
  })
})

describe('compareTgu — a sentence many laws share names no law (23.12.2026)', () => {
  const OTHER = 'Kärntner Nachbargesetz'
  const SHARED = 'Personenbezogene Bezeichnungen Die in diesem Gesetz verwendeten personenbezogenen Bezeichnungen gelten für alle Geschlechter.'
  const both = `Gesetz, mit dem das ${LAW} und das ${OTHER} geändert werden`
  const sentences = { 5: TEXT_5, 7: SHARED, 8: SHARED }

  beforeEach(() => {
    risKnows(sentences)
    lawInForce.mockImplementation(async (_land, law) => (law === LAW ? new Map([['5', 'ris:5']]) : law === OTHER ? new Map([['7', 'ris:7'], ['8', 'ris:8']]) : new Map()))
  })

  it('withholds a § RIS lacks in its own law, and does not file it under the law beside it that has the same words', async () => {
    ktnTguParagraphs.mockReturnValue([para('5', { old: [TEXT_5], neu: [`${TEXT_5} (2) Neu.`] }), para('7', { old: [SHARED], neu: ['Ganz anders.'] })] as never)
    const r = (await compareTgu('ktn', detail(both))).value
    expect(r.units.map((u) => [u.article, u.id])).toEqual([[LAW, '§5']])
    expect(r.withheld).toEqual([{ law: LAW, id: '§7' }])
  })

  it('takes no such hit from RIS\'s search for the words either, but takes one under a name the draft does not use', async () => {
    ktnTguParagraphs.mockReturnValue([para('7', { old: [SHARED], neu: ['Ganz anders.'] })] as never)
    paragraphByPhrase.mockResolvedValue({ law: OTHER, url: 'ris:7' } as never)
    expect((await compareTgu('ktn', detail(both))).value.withheld).toEqual([{ law: LAW, id: '§7' }])
    paragraphByPhrase.mockResolvedValue({ law: 'Kärntner Beispielgesetz 1999', url: 'ris:7' } as never)
    expect((await compareTgu('ktn', detail(both))).value.units.map((u) => [u.article, u.id])).toEqual([['Kärntner Beispielgesetz 1999', '§7']])
  })

  it('leaves the law beside it its own § of that number', async () => {
    ktnTguParagraphs.mockReturnValue([para('7', { old: [SHARED], neu: ['Ganz anders.'] }), para('7', { law: OTHER, old: [SHARED], neu: ['Ganz anders.'] })] as never)
    const r = (await compareTgu('ktn', detail(both))).value
    expect(r.units.map((u) => [u.article, u.id])).toEqual([[OTHER, '§7']])
    expect(r.withheld).toEqual([{ law: LAW, id: '§7' }])
  })

  it('still finds the law of a § the document files under none', async () => {
    ktnTguParagraphs.mockReturnValue([para('7', { law: null, old: [SHARED], neu: ['Ganz anders.'] })] as never)
    expect((await compareTgu('ktn', detail(both))).value.units.map((u) => [u.article, u.id])).toEqual([[OTHER, '§7']])
  })
})

describe('compareTgu — what the reader says beside the §§ (26.10.2026)', () => {
  it('hands on the instructions that reach §§ they do not name, and the pages it did not read', async () => {
    ktnTguReading.mockReturnValueOnce({
      paragraphs: [para('5', { old: [TEXT_5], neu: ['Begriffe (1) Neu.'] })],
      reaches: [{ law: LAW, instruction: 'Im V. Abschnitt wird jeweils das Wort „Kindergärtnerin" ersetzt.' }],
      droppedPages: 2,
    })
    const r = (await compareTgu('ktn', detail())).value
    expect(r).toMatchObject({ available: true, reaches: [{ law: LAW, instruction: 'Im V. Abschnitt wird jeweils das Wort „Kindergärtnerin" ersetzt.' }], droppedPages: 2 })
  })

  it('names a § once per cause — two causes, two lines; the same cause twice, one', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('6', { unread: true, because: 'division' }),
      para('6', { unread: true, because: 'wording' }),
      para('6', { unread: true, because: 'wording' }),
    ])
    expect((await compareTgu('ktn', detail())).value.withheld).toEqual([
      { law: LAW, id: '§6', reason: 'division' },
      { law: LAW, id: '§6', reason: 'wording' },
    ])
  })

  it('names an Artikel and an Anlage by their own designation', async () => {
    ktnTguParagraphs.mockReturnValue([para('Art. 19', { unread: true, because: 'wording' }), para('Anlage 2', { unread: true, because: 'annex' })])
    expect((await compareTgu('ktn', detail())).value.withheld.map((w) => w.id)).toEqual(['Art. 19', 'Anlage 2'])
  })
})

describe('Wien reads the newest version of its draft (26.10.2026)', () => {
  it('opens the last document, not the first', async () => {
    const wien = {
      ...detail(),
      draft: { ...detail().draft, id: 'w-2026003', land: 'w', documents: [{ title: 'Entwurf', url: 'https://www.wien.gv.at/a.pdf', date: '2026-03-18' }, { title: 'Entwurf', url: 'https://www.wien.gv.at/b.pdf', date: '2026-05-05' }] },
    } as unknown as LandDraftDetail
    await compareTgu('w', wien)
    expect(landPdfBytes).toHaveBeenCalledWith('https://www.wien.gv.at/b.pdf')
  })
})

describe('two-column documents for the federal reader (26.10.2026)', () => {
  const run = (text: string, x: number, y: number, width = text.length * 5) => ({ text, x, y, width })
  const page = (...items: ReturnType<typeof run>[]) => ({ width: 842, items, geometry: { runs: items.length, offTurn: 0, skewed: 0 } })

  it('gives a § designation its full stop, in one run or in several, where its line holds nothing else', () => {
    const out = withFullStops(page(run('§ 64', 60, 500), run('§', 220, 480, 6), run(' ', 226, 480, 3), run('8c', 229, 480, 10), run('§', 60, 460, 6), run(' ', 66, 460, 3), run('5', 69, 460, 5), run(' Abs. 2 gilt.', 74, 460)))
    expect(out.items.map((i) => i.text)).toEqual(['§ 64.', '§ 8c.', '§', ' ', '5', ' Abs. 2 gilt.'])
    expect(out.items[1]).toMatchObject({ x: 220, width: 19 })
  })

  // Salzburg 22320, § 80: „§ 15g" and „;" are two runs of a line in the text;
  // read as „§ 15g." the citation opened a § and cut § 80 at „… nach".
  it('leaves a § cited at a line\'s start without a full stop, and gives one to a § whose Absatz begins beside it', () => {
    const out = withFullStops(page(run('§ 15g', 460, 289, 23), run(';', 483, 289, 3), run('§ 64', 446, 260, 20), run('(1) Der Antrag ist schriftlich zu stellen.', 470, 260)))
    expect(out.items.map((i) => i.text)).toEqual(['§ 15g', ';', '§ 64.', '(1) Der Antrag ist schriftlich zu stellen.'])
  })

  // Wien 2026010: „§ 1b …" stood without its full stop, and §§ 1b and 8 read as the end of § 1a.
  it('gives the full stop also to a § that opens with an omission, and not to a citation before one', () => {
    const out = withFullStops(page(run('§ 1b …', 85, 500), run('(2) Die Erziehungsberechtigten haben Anspruch', 85, 485), run('§ 8…', 85, 460), run('nach § 3 …', 85, 440)))
    expect(out.items.map((i) => i.text)).toEqual(['§ 1b. …', '(2) Die Erziehungsberechtigten haben Anspruch', '§ 8.…', 'nach § 3 …'])
  })

  // Wien's Tierhaltegesetz (2026012) and Pflanzenschutzmittelgesetz (2026003): the head stood in each § over a page's end, and a day set as a run of its own left its sentence.
  it('takes Wien\'s running head, foot and signature out by whole lines at the page\'s edges, and no day out of a sentence', () => {
    const out = withoutWienHead(page(run('GZ: 1083557-2026', 85, 554), run('2 von 9', 727, 554), run('Stand: 16. Dezember 2026', 85, 539), run('Geltende Fassung', 212, 498),
      run('Aufzeichnungen, die vor dem', 85, 480), run('1. Jänner 2027', 240, 480), run('geführt wurden, bis', 310, 480), run('31. Dezember 2027', 85, 468), run('gelten nicht.', 85, 456), run('Art. I', 105, 440), run('Z 12 bis 14:', 131, 440), run('§ 5a.', 85, 425),
      run('Dieses Dokument wurde amtssigniert.', 138, 316), run('Diese Amtssignatur gilt für Wien als Gemeinde und Land.', 138, 302), run('', 85, 60)))
    expect(out.items.map((i) => i.text)).toEqual(['Geltende Fassung', 'Aufzeichnungen, die vor dem', '1. Jänner 2027', 'geführt wurden, bis', '31. Dezember 2027', 'gelten nicht.', '§ 5a.', ''])
    // 2026003's „MA58-1668854-2025 | 1 von 3", 2026009's three lines, and 2026008's foot, one run a word.
    expect(withoutWienHead(page(run('MA58-1668854-2025', 85, 554), run('1 von 3', 727, 554), run('Stand: 18.03.2026', 85, 539), run('§ 5.', 85, 500))).items.map((i) => i.text)).toEqual(['§ 5.'])
    expect(withoutWienHead(page(run('Seite 1 von 2', 705, 554), run('821297/2026', 85, 539), run('15. September 2026', 85, 524), run('§ 2.', 85, 500), run('Seite', 708, 49), run('1', 735, 49), run('von', 744, 49), run('1', 765, 49))).items.map((i) => i.text)).toEqual(['§ 2.'])
  })

  // Read as text, the page number ended the § above it: „… in Kraft. 3" (18093), „… nicht über7" (18192).
  it('takes out a page\'s number, alone on its first or last line, and nothing else', () => {
    const out = withoutPageNumber(page(run('7', 415, 571), run('Geltende Fassung', 201, 499), run('in Kraft.', 90, 120), run('3', 85, 81)))
    expect(out.items.map((i) => i.text)).toEqual(['Geltende Fassung', 'in Kraft.'])
    const table = page(run('Geltende Fassung', 201, 499), run('15', 90, 81), run('17', 120, 81))
    expect(withoutPageNumber(table).items).toHaveLength(3)
    // 18214, page 5: an empty run under the „5" kept it in § 86, „… zu verbessern. 5".
    const under = withoutPageNumber(page(run('Geltende Fassung', 201, 499), run('sern.', 421, 168), run('5', 751, 100), run('', 85, 78)))
    expect(under.items.map((i) => i.text)).toEqual(['Geltende Fassung', 'sern.', ''])
  })

  it('takes Oberösterreich\'s side-by-side document for two columns, and names its draft header as the template does (2021-16029)', () => {
    const tgu = [{ items: [{ s: 'Geltende Fassung - Oö. ADIG', x: 153, y: 438, w: 154 }, { s: 'Begutachtungsentwurf – Oö. ADIG-Novelle 2021', x: 450, y: 438, w: 251 }] }]
    expect(sideBySide(tgu)).toBe(true)
    expect(sideBySide([{ items: [{ s: 'Geltende Fassung', x: 153, y: 438, w: 80 }] }])).toBe(false)
    // Set sideways in a portrait PDF (Steiermärkisches Rettungsdienstgesetz, 2008): the line runs along y, and no glyph is upright.
    const sideways = [{ s: 'geltender Text', x: 120, y: 193, w: 74 }, { s: 'vorgeschlagener Text', x: 120, y: 566, w: 110 }]
    expect(sideBySide([{ items: sideways, boxes: [] }])).toBe(true)
    expect(sideBySide([{ items: sideways, boxes: [{ u: 'g', x: 120, w: 5, y: 193 }] }])).toBe(false)
    const [p] = ooeColumnPages([page(run('Geltende Fassung - Oö. ADIG', 153, 438), run('Begutachtungsentwurf – Oö. ADIG-Novelle', 450, 438), run('2021', 660, 438), run('§', 220, 400, 6), run('12', 229, 400, 10))])
    expect(p!.items.map((i) => i.text)).toEqual(['Geltende Fassung - Oö. ADIG', 'Vorgeschlagene Fassung', '§ 12.'])
  })
})

describe('compareTgu — a renumbered § is compared with its origin (26.10.2026)', () => {
  it('checks it where it stands in force, pairs it old → new, and takes a new § under the number it frees for new', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('9', { from: '5', old: [TEXT_5], neu: [TEXT_5] }),
      para('5', { neu: ['Neu (1) Ganz neu.'] }),
      para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }),
    ])
    const r = (await compareTgu('ktn', detail())).value
    // Only what the draft edits is marked: nothing — and the new § 5 is new, although RIS still has the § 5 that moves.
    expect(r.units.map((u) => [u.fromId, u.id, u.change])).toEqual([['§5', '§9', 'unchanged'], [null, '§5', 'inserted'], ['§6', '§6', 'changed']])
    expect(r.withheld).toEqual([])
  })

  it('names one RIS refuses under both its numbers', async () => {
    ktnTguParagraphs.mockReturnValue([
      para('9', { from: '5', old: ['Begriffe (1) Ganz andere Begriffe als die im RIS stehenden Begriffe.'], neu: ['x'] }),
      para('6', { old: ['Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'], neu: ['Pflichten (1) Neu.'] }),
    ])
    const r = (await compareTgu('ktn', detail())).value
    expect(r.withheld).toEqual([{ law: LAW, id: '§9', fromId: '§5' }])
  })
})

describe('compareTgu — a renumbering the draft\'s own text orders, read into two columns (Salzburg, 26.10.2026)', () => {
  const SBG_LAW = 'Salzburger Beispielgesetz'
  const TEXT_6 = 'Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'
  const sbg = (): LandDraftDetail => {
    const d = detail(`Gesetz, mit dem das ${SBG_LAW} geändert wird`)
    return { ...d, draft: { ...d.draft, id: 'sbg-1', land: 'sbg', documents: [{ title: 'Entwurf', url: 'https://service.salzburg.gv.at/pub/get/1' }, { title: 'Textgegenüberstellung', url: 'https://service.salzburg.gv.at/pub/get/2' }] } } as unknown as LandDraftDetail
  }
  /** One row of the two columns: what each prints, the § designation in its text. */
  const row = (para: string, current: string, proposed: string) => ({ kind: 'pair', law: null, heading: null, para, current, proposed, change: current && proposed ? 'changed' : proposed ? 'inserted' : 'removed' })
  const rows = (...r: ReturnType<typeof row>[]) => parseAnnexPdf.mockReturnValue({ rows: r, droppedPages: 0 } as never)
  const draftText = (text: string) => draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://service.salzburg.gv.at/pub/get/1', publisher: 'Land Salzburg' }, read: async () => ({ units: null, text }) })
  const ORDERS = `Das ${SBG_LAW}, LGBl Nr 1/2000, wird geändert wie folgt: 1. Der bisherige § 5 erhält die Paragraphenbezeichnung „§ 9“. 2. Der bisherige § 6 erhält die Paragraphenbezeichnung „§ 10“.`
  const sorted = (r: { units: { fromId?: string | null; id: string; change: string }[] }) => r.units.map((u) => [u.fromId ?? null, u.id, u.change]).sort((a, b) => String(a[1]).localeCompare(String(b[1])))

  beforeEach(() => {
    lawInForce.mockImplementation(async (_land, law) => (law === SBG_LAW ? new Map([['5', 'ris:5'], ['6', 'ris:6']]) : new Map()))
    paragraphText.mockImplementation(async (url: string) => ris({ 5: TEXT_5, 6: TEXT_6 }[url.slice('ris:'.length)] ?? ''))
    draftText(ORDERS)
  })

  it('compares a moved § with its origin, takes a new § under the number it frees for new, and says what it could not pair', async () => {
    rows(
      row('§ 5.', `Begriffe § 5. ${TEXT_5.slice('Begriffe '.length)}`, 'Neu § 5. (1) Ganz neu.'),
      row('§ 9.', '', `Begriffe § 9. ${TEXT_5.slice('Begriffe '.length)}`),
      row('§ 6.', `Pflichten § 6. ${TEXT_6.slice('Pflichten '.length)}`, 'Pflichten § 6. (1) Neu.'),
    )
    const r = (await compareTgu('sbg', sbg())).value
    expect(sorted(r)).toEqual([[null, '§5', 'inserted'], ['§6', '§6', 'changed'], ['§5', '§9', 'unchanged']])
    expect(r.withheld).toEqual([])
    // § 6 → § 10: the document prints no § 10, so § 6 stays by its number — said above the list.
    expect(r.renumbered).toEqual(['Der bisherige § 6 erhält die Paragraphenbezeichnung „§ 10“'])
  })

  it('takes a new § under the number an elided § leaves for new, where RIS confirms only that number (19400)', async () => {
    rows(
      row('§ 5.', 'Begriffe § 5. (1) bis (3) …', 'Neu § 5. (1) Ganz neu.'),
      row('§ 9.', '', 'Begriffe § 9. (1) bis (3) …'),
      row('§ 6.', `Pflichten § 6. ${TEXT_6.slice('Pflichten '.length)}`, 'Pflichten § 6. (1) Neu.'),
    )
    const r = (await compareTgu('sbg', sbg())).value
    expect(sorted(r)).toEqual([[null, '§5', 'inserted'], ['§6', '§6', 'changed'], ['§5', '§9', 'unchanged']])
    expect(r.withheld).toEqual([])
  })

  it('checks a § that only moves, printed by its heading on both sides, by its number (32075)', async () => {
    rows(
      row('§ 5.', 'Begriffe § 5.', 'Neu § 5. (1) Ganz neu.'),
      row('§ 9.', '', 'Begriffe § 9.'),
      row('§ 6.', 'Pflichten § 6.', 'Pflichten § 6.'),
    )
    draftText(`Das ${SBG_LAW}, LGBl Nr 1/2000, wird geändert wie folgt: 1. Der bisherige § 5 erhält die Paragraphenbezeichnung „§ 9“.`)
    const r = (await compareTgu('sbg', sbg())).value
    expect(sorted(r)).toEqual([[null, '§5', 'inserted'], ['§5', '§9', 'unchanged']])
    // A § that does not move keeps the check it had: its heading alone is too short for RIS.
    expect(r.withheld).toEqual([{ law: SBG_LAW, id: '§6' }])
  })

  it('hands the reader the package\'s Artikel, read from the draft\'s text, so that each law is read on its own (23522)', async () => {
    const d = sbg()
    const pkg = { ...d, draft: { ...d.draft, title: `Gesetz, mit dem das ${SBG_LAW} und das Salzburger Zweitgesetz geändert werden` } } as LandDraftDetail
    draftText(`Artikel I Das ${SBG_LAW}, LGBl Nr 1/2000, wird geändert wie folgt: 1. Im § 6 wird angefügt: „(2) Neu.“ Artikel II Das Salzburger Zweitgesetz, LGBl Nr 2/2000, wird geändert wie folgt: 1. Im § 6 wird angefügt: „(3) Neu.“`)
    rows(row('§ 6.', `Pflichten § 6. ${TEXT_6.slice('Pflichten '.length)}`, 'Pflichten § 6. (1) Neu.'))
    await compareTgu('sbg', pkg)
    expect(parseAnnexPdf.mock.calls.at(-1)![1]!.map((a) => [a.number, a.key])).toEqual([['Artikel I', SBG_LAW], ['Artikel II', 'Salzburger Zweitgesetz']])
  })

  it('says nothing of renumbering where no § is compared', async () => {
    rows(row('§ 6.', 'Pflichten § 6. (1) Ganz andere Pflichten als die im RIS stehenden Pflichten.', 'Pflichten § 6. (1) Neu.'))
    const r = (await compareTgu('sbg', sbg())).value
    expect(r.available).toBe(false)
    expect(r.renumbered).toBeUndefined()
  })
})

describe('compareTgu — Steiermark\'s two forms (23.12.2026)', () => {
  const STMK_LAW = 'Steiermärkisches Beispielgesetz'
  const stmk = (): LandDraftDetail => {
    const d = detail('Entwurf eines Gesetzes, mit dem das Steiermärkische Beispielgesetz geändert wird')
    return { ...d, draft: { ...d.draft, id: 'stmk-1', land: 'stmk', documents: [{ title: 'Entwurf', url: 'https://pallast2.stmk.gv.at/1' }, { title: 'Textgegenüberstellung', url: 'https://pallast2.stmk.gv.at/2' }] } } as unknown as LandDraftDetail
  }
  const header = (...texts: string[]) => tguPages.mockResolvedValue([{ width: 842, items: texts.map((s, i) => ({ s, x: 200 + i * 340, y: 520, w: 80, h: 10 })) }] as never)
  const changed = { kind: 'pair', law: null, heading: null, para: '§ 5.', current: `2. Abschnitt Landesarchiv § 5. ${TEXT_5}`, proposed: `2. Abschnitt Landesarchiv § 5. ${TEXT_5} (2) Neu.`, change: 'changed' }

  beforeEach(() => {
    lawInForce.mockImplementation(async (_land, law) => (law === STMK_LAW ? new Map([['5', 'ris:5']]) : new Map()))
    parseAnnexPdf.mockReturnValue({ rows: [changed], droppedPages: 0 } as never)
    colourTguReading.mockReturnValue({ paragraphs: [para('5', { law: STMK_LAW, old: [TEXT_5], neu: [`${TEXT_5} (2) Neu.`] })] } as never)
  })

  it('reads two columns by the Bund\'s reader, the draft\'s declined name as RIS titles the law, a division\'s heading as no text of the §', async () => {
    header('Geltende Fassung', 'Vorgeschlagene Fassung')
    const r = (await compareTgu('stmk', stmk())).value
    expect(r.units.map((u) => [u.id, u.change])).toEqual([['§5', 'changed']])
    expect(r.units[0]!.segments!.map((s) => s.text).join('')).not.toContain('Landesarchiv')
    expect(r.fromDocument).toMatchObject({ publisher: 'Land Steiermark', label: 'Textgegenüberstellung' })
    expect(colourTguReading).not.toHaveBeenCalled()
  })

  it('files a § in doubt between two laws of a package under the one beside it only where that law\'s instructions name it, else under none (2014)', async () => {
    header('Entwurf')
    const [jagd, bau] = ['Steiermärkisches Jagdgesetz', 'Steiermärkisches Baugesetz']
    const [hege, abstand] = ['Hege (1) Das Wild ist zu hegen, soweit es dieses Gesetz bestimmt.', 'Abstände (1) Zwischen Gebäuden ist der Abstand einzuhalten, den dieses Gesetz bestimmt.']
    lawInForce.mockImplementation(async (_land, law) => (law === jagd ? new Map([['45', 'ris:45']]) : law === bau ? new Map([['48', 'ris:48']]) : new Map()))
    paragraphText.mockImplementation(async (url: string) => ris(url === 'ris:45' ? hege : abstand))
    const RUHE = 'Wildruhe (1) Das Wild darf im Winter nicht gestört werden.'
    colourTguReading.mockReturnValue({ paragraphs: [
      para('45', { law: null, old: [hege], neu: ['Hege (1) Das Wild ist überall zu hegen.'] }),
      para('46a', { law: null, neu: [RUHE] }),
      para('46b', { law: null, neu: ['Futter (1) Das Wild darf im Winter gefüttert werden.'] }),
      para('48', { law: null, old: [abstand], neu: ['Abstände (1) Zwischen Gebäuden ist kein Abstand einzuhalten.'] }),
    ] } as never)
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://pallast2.stmk.gv.at/1', publisher: 'Land Steiermark' }, read: async () => ({ units: null, text: [
      'Artikel 1', `Das ${jagd.replace('isches', 'ische')}, LGBl. Nr. 1/2000, wird wie folgt geändert:`, '1. § 45 lautet:', '„§ 45', 'Hege', '(1) Das Wild ist überall zu hegen.“', '2. Nach § 45 wird folgender § 46a eingefügt:', '„§ 46a', 'Wildruhe', '(1) Das Wild darf im Winter nicht gestört werden.“',
      'Artikel 2', `Das ${bau.replace('isches', 'ische')}, LGBl. Nr. 2/2000, wird wie folgt geändert:`, '1. § 48 lautet:', '„§ 48', 'Abstände', '(1) Zwischen Gebäuden ist kein Abstand einzuhalten.“',
    ].join('\n') }) })
    const d = stmk()
    const r = (await compareTgu('stmk', { ...d, draft: { ...d.draft, title: 'Entwurf eines Gesetzes, mit dem das Steiermärkische Jagdgesetz und das Steiermärkische Baugesetz geändert werden' } } as LandDraftDetail)).value
    expect(r.units.map((u) => [u.article, u.id, u.change])).toEqual([[jagd, '§45', 'changed'], [jagd, '§46a', 'inserted'], [bau, '§48', 'changed']])
    expect(r.withheld).toEqual([{ law: null, id: '§46b', reason: 'inserted' }])
  })

  // Behindertengesetz, 10.12.2013: „… neuerlich gewähren. 20" was shown as § 24a's new wording.
  it('hands the reader each page without the number at its foot', async () => {
    header('Geltende Fassung', 'Vorgeschlagene Fassung')
    const item = (text: string, x: number, y: number) => ({ text, x, y, width: 80, height: 10 })
    pagesOf.mockResolvedValueOnce([{ width: 842, items: [item('neuerlich gewähren.', 440, 90), item('20', 785, 57)] }] as never)
    await compareTgu('stmk', stmk())
    expect(parseAnnexPdf.mock.calls.at(-1)![0].map((p) => p.items.map((i) => i.text))).toEqual([['neuerlich gewähren.']])
  })

  it('reads one column by its colours, and fetches the document once', async () => {
    header('Textgegenüberstellung')
    const r = (await compareTgu('stmk', stmk())).value
    expect(r.units.map((u) => [u.id, u.change])).toEqual([['§5', 'changed']])
    expect(parseAnnexPdf).not.toHaveBeenCalled()
    expect(landPdfBytes).toHaveBeenCalledTimes(1)
  })
})

describe('compareTgu — the right column held against the draft\'s own text (12.11.2026)', () => {
  const SBG_LAW = 'Salzburger Beispielgesetz'
  const TEXT_6 = 'Pflichten (1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.'
  /* What the Land's document shows as § 6's new text: fourteen words the text in force does not carry. */
  const NEW_6 = 'Pflichten § 6. (1) Jede Person hat die Pflichten nach diesem Gesetz und nach der Verordnung über die Meldung gefährlicher Tiere binnen vierzehn Tagen schriftlich zu erfüllen.'
  const PAYLOAD_6 = '(1) Jede Person hat die Pflichten nach diesem Gesetz und nach der Verordnung über die Meldung gefährlicher Tiere binnen vierzehn Tagen schriftlich zu erfüllen.'
  const sbg = (): LandDraftDetail => {
    const d = detail(`Gesetz, mit dem das ${SBG_LAW} geändert wird`)
    return { ...d, draft: { ...d.draft, id: 'sbg-1', land: 'sbg', documents: [{ title: 'Entwurf', url: 'https://service.salzburg.gv.at/pub/get/1' }, { title: 'Textgegenüberstellung', url: 'https://service.salzburg.gv.at/pub/get/2' }] } } as unknown as LandDraftDetail
  }
  const row = (para: string, current: string, proposed: string) => ({ kind: 'pair', law: null, heading: null, para, current, proposed, change: current && proposed ? 'changed' : proposed ? 'inserted' : 'removed' })
  const rows = (...r: ReturnType<typeof row>[]) => parseAnnexPdf.mockReturnValue({ rows: r, droppedPages: 0 } as never)
  /** The draft as its PDF's text reads: the enacting clause, the amending clause, one instruction per §. */
  const draft = (...instructions: string[]) => draftSource.mockReturnValue({
    document: { label: 'Entwurf', url: 'https://service.salzburg.gv.at/pub/get/1', publisher: 'Land Salzburg' },
    read: async () => ({ units: null, text: ['Der Salzburger Landtag hat beschlossen:', `Das ${SBG_LAW}, LGBl Nr 1/2000, wird geändert wie folgt:`, ...instructions].join('\n') }),
  })

  beforeEach(() => {
    lawInForce.mockImplementation(async (_land, law) => (law === SBG_LAW ? new Map([['5', 'ris:5'], ['6', 'ris:6']]) : new Map()))
    paragraphText.mockImplementation(async (url: string) => ris({ 5: TEXT_5, 6: TEXT_6 }[url.slice('ris:'.length)] ?? ''))
    rows(
      row('§ 5.', `Begriffe § 5. ${TEXT_5.slice('Begriffe '.length)}`, 'Begriffe § 5. (1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen und gelten.'),
      row('§ 6.', `Pflichten § 6. ${TEXT_6.slice('Pflichten '.length)}`, NEW_6),
    )
  })

  it('shows a § whose new text the draft carries, as before', async () => {
    draft('1. Im § 5 Abs. 1 wird nach dem Wort „stehen“ die Wortfolge „und gelten“ eingefügt.', '2. § 6 Abs. 1 lautet:', `„${PAYLOAD_6}“`)
    const r = await compareTgu('sbg', sbg())
    expect(r.complete).toBe(true)
    expect(r.value.units.map((u) => [u.id, u.change])).toEqual([['§5', 'changed'], ['§6', 'changed']])
    expect(r.value.withheld).toEqual([])
    expect(r.value.stats).toMatchObject({ total: 2, changed: 2 })
  })

  it('withholds a § whose new text the draft does not carry, named with the reason, and counts it no more', async () => {
    draft('1. Im § 5 Abs. 1 wird nach dem Wort „stehen“ die Wortfolge „und gelten“ eingefügt.', '2. § 6 Abs. 1 lautet:', '„(1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.“')
    const r = await compareTgu('sbg', sbg())
    expect(r.complete).toBe(true)
    expect(r.value.available).toBe(true)
    expect(r.value.units.map((u) => u.id)).toEqual(['§5'])
    // Since 20.11.2026 the § is held word for word first (`landTguStrict.ts`): the payload is there, and it is another.
    expect(r.value.withheld).toEqual([{ law: SBG_LAW, id: '§6', reason: 'draftDiffers' }])
    expect(r.value.stats).toMatchObject({ total: 1, changed: 1 })
  })

  it('says nothing shown, and names the §, where it was the only one', async () => {
    rows(row('§ 6.', `Pflichten § 6. ${TEXT_6.slice('Pflichten '.length)}`, NEW_6))
    draft('1. § 6 Abs. 1 lautet:', '„(1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.“')
    const r = (await compareTgu('sbg', sbg())).value
    expect(r.available).toBe(false)
    expect(r.withheld).toEqual([{ law: SBG_LAW, id: '§6', reason: 'draftDiffers' }])
  })

  // The sentence promises „Welche Paragraphen die Novelle ändert … steht darunter"; asked was only where RIS confirmed at least one § (30.12.2026).
  it('names what the draft changes and the document does not print also where RIS confirms no § at all', async () => {
    rows(row('§ 6.', 'Pflichten § 6. (1) Ganz anders als das Gesetz es in seinem geltenden Wortlaut sagt.', NEW_6))
    draft('1. § 6 Abs. 1 lautet:', `„${PAYLOAD_6}“`, '2. § 7 entfällt.')
    const r = await compareTgu('sbg', sbg())
    expect(r.value.available).toBe(false)
    expect(r.value.withheld).toEqual([{ law: SBG_LAW, id: '§6' }, { law: SBG_LAW, id: '§7', reason: 'unprinted' }])
    expect(r.complete).toBe(true)
  })

  it('withholds a § for one number the draft writes otherwise, which the bag rule passed (20.11.2026)', async () => {
    draft('1. Im § 5 Abs. 1 wird nach dem Wort „stehen“ die Wortfolge „und gelten“ eingefügt.', '2. § 6 Abs. 1 lautet:', `„${PAYLOAD_6.replace('vierzehn', '14')}“`)
    rows(
      row('§ 5.', `Begriffe § 5. ${TEXT_5.slice('Begriffe '.length)}`, 'Begriffe § 5. (1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen und gelten.'),
      row('§ 6.', `Pflichten § 6. ${TEXT_6.slice('Pflichten '.length)}`, NEW_6.replace('vierzehn', '21')),
    )
    const r = (await compareTgu('sbg', sbg())).value
    expect(r.units.map((u) => u.id)).toEqual(['§5'])
    expect(r.withheld).toEqual([{ law: SBG_LAW, id: '§6', reason: 'draftDiffers' }])
  })

  it('keeps „nicht im Entwurf" where the draft\'s wording for the § cannot be held word for word (20.11.2026)', async () => {
    // The instruction leaves the wording to the reader's grammar: not held strictly, and the bag rule finds the new words nowhere.
    draft('1. Im § 5 Abs. 1 wird nach dem Wort „stehen“ die Wortfolge „und gelten“ eingefügt.', '2. Im § 6 wird das Wort „Pflicht“ in der jeweiligen grammatikalischen Form durch das Wort „Aufgabe“ ersetzt.')
    const r = (await compareTgu('sbg', sbg())).value
    expect(r.withheld).toEqual([{ law: SBG_LAW, id: '§6', reason: 'notInDraft' }])
  })

  it('leaves a § it cannot judge as it is: too few new words', async () => {
    // § 5 shows two new words the draft does not carry — under `MIN_NEW_WORDS`, no verdict.
    draft('1. § 7 entfällt.')
    rows(row('§ 5.', `Begriffe § 5. ${TEXT_5.slice('Begriffe '.length)}`, 'Begriffe § 5. (1) Begriffe sind in diesem Gesetz so zu verstehen, wie sie hier stehen und gelten.'))
    const r = (await compareTgu('sbg', sbg())).value
    expect(r.units.map((u) => [u.id, u.change])).toEqual([['§5', 'changed']])
    // § 5 is not withheld. The draft repeals § 7, which the comparison does not print: named, not dropped (21.11.2026).
    expect(r.withheld).toEqual([{ law: SBG_LAW, id: '§7', reason: 'unprinted' }])
  })

  it('withholds nothing and stores nothing where the draft could not be read', async () => {
    let calls = 0
    draftSource.mockReturnValue({
      document: { label: 'Entwurf', url: 'https://service.salzburg.gv.at/pub/get/1', publisher: 'Land Salzburg' },
      // The reader's own read of the draft answers; the guard's does not.
      read: () => (++calls === 1 ? Promise.resolve({ units: null, text: '' }) : Promise.reject(new Error('timeout'))),
    })
    const r = await compareTgu('sbg', sbg())
    expect(r.complete).toBe(false)
    expect(r.value.units.map((u) => u.id)).toEqual(['§5', '§6'])
    expect(r.value.withheld).toEqual([])
    // …and says at every § shown that its new text was not held against the draft (20.11.2026).
    expect(r.value.draftUnchecked).toEqual([{ law: SBG_LAW, id: '§5', change: 'changed', reason: 'draftUnread' }, { law: SBG_LAW, id: '§6', change: 'changed', reason: 'draftUnread' }])
  })

  it('marks every § shown and stores nothing where the draft is read but yields no law text (20.11.2026)', async () => {
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://service.salzburg.gv.at/pub/get/1', publisher: 'Land Salzburg' }, read: async () => ({ units: null, text: 'Erläuterungen ohne Gesetzestext.' }) })
    const r = await compareTgu('sbg', sbg())
    expect(r.complete).toBe(false)
    expect(r.value.units.map((u) => u.id)).toEqual(['§5', '§6'])
    expect(r.value.draftUnchecked?.map((m) => [m.id, m.reason])).toEqual([['§5', 'draftUnread'], ['§6', 'draftUnread']])
  })

  it('marks a § shown that no instruction of the draft names, and none it held (20.11.2026)', async () => {
    draft('1. § 7 entfällt.', '2. § 6 Abs. 1 lautet:', `„${PAYLOAD_6}“`)
    const r = await compareTgu('sbg', sbg())
    expect(r.complete).toBe(true)
    expect(r.value.units.map((u) => u.id)).toEqual(['§5', '§6'])
    expect(r.value.draftUnchecked).toEqual([{ law: SBG_LAW, id: '§5', change: 'changed', reason: 'unassigned' }])
  })

  it('does not ask Kärnten: its right column is the Novelle\'s own instructions', async () => {
    ktnTguParagraphs.mockReturnValue([para('6', { old: [TEXT_6], neu: [NEW_6.replace(' § 6.', '')] })])
    risKnows({ 6: TEXT_6 })
    // A draft the rule could read, and whose § 6 carries none of the new words.
    draftSource.mockReturnValue({ document: { label: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf', publisher: 'Land Kärnten' }, read: async () => ({ units: null, text: `Der Kärntner Landtag hat beschlossen:\nDas ${LAW} wird wie folgt geändert:\n1. § 6 Abs. 1 lautet:\n„(1) Jede Person hat die Pflichten zu erfüllen.“` }) })
    const r = (await compareTgu('ktn', detail())).value
    expect(r.units.map((u) => [u.id, u.change])).toEqual([['§6', 'changed']])
    expect(r.withheld).toEqual([])
  })

  it('keeps the response\'s shape: the same keys as before, the reason one more value', async () => {
    draft('1. Im § 5 Abs. 1 wird nach dem Wort „stehen“ die Wortfolge „und gelten“ eingefügt.', '2. § 6 Abs. 1 lautet:', '„(1) Jede Person hat die Pflichten nach diesem Gesetz zu erfüllen.“')
    const r = (await compareTgu('sbg', sbg())).value
    expect(Object.keys(r).sort()).toEqual(['addedLaws', 'available', 'droppedLaws', 'from', 'fromDocument', 'sharedWith', 'stats', 'to', 'toDocument', 'unavailableReason', 'units', 'withheld'])
    expect(Object.keys(r.withheld[0]!).sort()).toEqual(['id', 'law', 'reason'])
  })
})

describe('compareTgu — no Textgegenüberstellung found is no proof the Land published none (21.11.2026)', () => {
  it('says what it searched — the titles of the draft\'s documents — not that the Land did not publish one', async () => {
    const untitled = { ...detail(), draft: { ...detail().draft, documents: [{ title: 'Entwurf', url: 'https://www.ktn.gv.at/e.pdf' }] } } as unknown as LandDraftDetail
    const r = (await compareTgu('ktn', untitled)).value
    expect(r.available).toBe(false)
    expect(r.unavailableReason).toBe('Nicht lesbar: Unter den Dokumenten zu diesem Entwurf fand der Monitor keine Textgegenüberstellung.')
  })

  it('says for Wien that it read the draft itself and found none there', async () => {
    const wien = { ...detail(), draft: { ...detail().draft, id: 'w-2026003', land: 'w', documents: [{ title: 'Entwurf', url: 'https://www.wien.gv.at/a.pdf' }] } } as unknown as LandDraftDetail
    const r = (await compareTgu('w', wien)).value
    expect(r.unavailableReason).toBe('Nicht lesbar: Im Entwurf fand der Monitor keine Textgegenüberstellung.')
  })
})
