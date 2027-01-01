/**
 * The two oldest archives of Steiermark's PALLAST (29.12.2026, XV. and XVI.
 * GP): what differs from the periods since (`steiermark.ts`, „THE TWO OLDEST
 * ARCHIVES"), the days a cover letter names (`stmkLetter.ts`), and the list
 * where an archive does not answer.
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation } from '../shared/types'
import { STMK_PACER, STMK_PERIODS, isStmkDocumentUrl, parseStmkDraft, parseStmkRows, stmkDated, stmkEarlyBeilageOf, stmkLetterOf, stmkNumber, stmkPartsOf, stmkRowsOf } from '../server/utils/laender/steiermark'
import { stmkLandtagRowsOf } from '../server/utils/laender/stmkLandtag'
import { stmkLetterDays } from '../server/utils/laender/stmkLetter'
import { LandSourceError } from '../server/utils/laender/gate'
import { isLandDraftNumber } from '../shared/utils/pageNumbers'

const XVI = STMK_PERIODS.find((p) => p.gp === 'XVI')!
const XVII = STMK_PERIODS.find((p) => p.gp === 'XVII')!
const REF = '3ABCFC6C16116BA2E0530B16010A0287'
const UUID = '569af1a4-93f5-4285-bef6-4ef9de12a0db'

/** An answer in the archives' form: no `tsSubmit`, no `datEvaluation`, a Beilage's id a number. Submitters are made up. */
const answer = (attachments: [label: string, filename: string][]) => ({
  uuid: REF,
  type: { value: 'BEGUTACHTUNGSVERFAHREN', text: 'Begutachtungsverfahren' },
  status: { value: 'CLOSED', text: 'Abgeschlossen' },
  subject: 'Entwurf eines Gesetzes,\nmit dem das Steiermärkische Lichtspielgesetz 1983 geändert wird',
  gz: 'A14-70-1/2011-233',
  tsApproval: '29.07.2011 09:48:39',
  attachments: attachments.map(([label, filename], i) => ({ uuid: String(101024507 + i), label, filename, mimeType: 'application/pdf' })),
})
const OFFICIAL: [string, string][] = [['Lichtspielgesetz, Entwurf', 'Lichtspielgesetz_Entwurf.pdf'], ['Vorblatt und Erläuterungen', 'Lichtspielgesetz_Erläuterungen.pdf'], ['Versendschreiben', 'Lichtspielgesetz_Bekanntmachung.pdf']]

describe('a draft of the two oldest archives', () => {
  it('is numbered by its period and its id as PALLAST writes it, and each form of id stands for its own periods', () => {
    expect(stmkPartsOf(`16-${REF}`)).toEqual({ period: XVI, ref: REF })
    expect(stmkNumber(REF, XVI)).toBe(`16-${REF}`)
    // The page's own check of its address knows every period the reader reads (else a listed draft's page is a 404).
    for (const p of STMK_PERIODS) expect(isLandDraftNumber('stmk', stmkNumber(p.early ? REF : UUID, p)), p.gp).toBe(true)
    for (const wrong of [REF, `17-${REF}`, `16-${UUID}`, `16-${REF.toLowerCase()}`, `16-${REF}0`]) expect(stmkPartsOf(wrong), wrong).toBeNull()
    const row = { uuid: REF, type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'x' }
    expect(parseStmkRows([row], XVI)).toEqual([{ ref: REF, title: 'x' }])
    expect(() => parseStmkRows([row], XVII)).toThrow(LandSourceError)
    expect(() => parseStmkRows([{ ...row, uuid: UUID }], XVI)).toThrow(LandSourceError)
  })

  it('stands once where the Land filed it twice', () => {
    const xv = STMK_PERIODS.find((p) => p.gp === 'XV')!
    const row = (uuid: string, type: string) => ({ uuid, type: { value: type }, subject: 'Entwurf eines Gesetzes, mit dem die Steiermärkische Landarbeitsordnung 2001 (9. STLAO-Novelle) geändert wird' })
    expect(stmkRowsOf([row(xv.filedAgain![1]!, 'BEGUTACHTUNGSVERFAHREN'), row(REF, 'BEGUTACHTUNGSVERFAHREN')], xv).map((r) => r.ref)).toEqual([REF])
    expect(stmkLandtagRowsOf([row(xv.filedAgain![1]!, 'BEGUTACHTUNGSVERFAHREN'), row(REF, 'BEGUTACHTUNGSVERFAHREN')], 'BEGUTACHTUNGSVERFAHREN', xv).map((r) => r.ref)).toEqual([REF])
  })

  it('names no day of the Begutachtung: closed, the gap ours, placed by the day it was filed', () => {
    const { draft } = parseStmkDraft(answer(OFFICIAL), REF, XVI)!
    expect(draft).toMatchObject({
      id: `stmk-16-${REF}`,
      title: 'Entwurf eines Gesetzes, mit dem das Steiermärkische Lichtspielgesetz 1983 geändert wird',
      startedAt: null,
      deadline: null,
      fristGap: 'outOfScope',
      placedAt: '2011-07-29',
      url: `https://pallast2.stmk.gv.at/pallast-16-p/pub/document?ref=${REF}`,
    })
    expect(draft.documents.map((d) => d.title)).toEqual(['Lichtspielgesetz, Entwurf', 'Vorblatt und Erläuterungen', 'Versendschreiben'])
    expect(draft.documents.every((d) => isStmkDocumentUrl(d.url))).toBe(true)
  })

  it('takes the days of its cover letter, and is placed by the filing only where the letter names none', () => {
    const { draft } = parseStmkDraft(answer(OFFICIAL), REF, XVI)!
    const dated = stmkDated(draft, { startedAt: '2011-07-28', deadline: '2011-09-02' })
    expect(dated).toMatchObject({ startedAt: '2011-07-28', deadline: '2011-09-02' })
    expect(dated).not.toHaveProperty('fristGap')
    expect(dated).not.toHaveProperty('placedAt')
    // The page lays the days of its list's draft on: nothing else of that one, which was read weeks before.
    const listed: LandConsultation = { ...draft, title: 'Alt', documents: [], startedAt: '2011-07-28', deadline: '2011-09-02' }
    expect(stmkDated(draft, listed)).toEqual(dated)
    // Which of the two it is, the page says: a letter nobody could read, or none.
    expect(stmkDated(draft, { startedAt: null, deadline: null })).toEqual({ ...draft, fristGap: 'letterUnread' })
    expect(stmkDated(draft, null)).toEqual({ ...draft, fristGap: 'noLetter' })
  })

  it('finds the cover letter under each of its names, before any other letter', () => {
    const letter = (attachments: [string, string][]) => stmkLetterOf(answer(attachments))?.label ?? null
    expect(letter([['Anschreiben', 'Erl. II.pdf'], ...OFFICIAL])).toBe('Versendschreiben')
    expect(letter([['Bekanntmachung', '10 _Novelle_Bekanntmachung.pdf']])).toBe('Bekanntmachung')
    expect(letter([['Verfassungsdienst', 'Kundmachungsgesetz_Bekanntmachung.pdf']])).toBe('Verfassungsdienst')
    expect(letter([['Lichtspielgesetz, Entwurf', 'Entwurf.pdf'], ['Stellungnahme zur Bekanntmachung', 'x.pdf']])).toBeNull()
    // The label can be the submitter's name, and the file is what says so.
    expect(letter([['Maria Muster', 'Stellungnahme_zur_Bekanntmachung.pdf']])).toBeNull()
  })
})

describe('a Beilage of the two oldest archives', () => {
  it('is a Stellungnahme where its label is the submitter alone, or its file says so', () => {
    for (const [label, file] of [['Gemeindebund', 'Gesetz_Gemeindebund.pdf'], ['TV Bad Gams', 'TV Bad Gams.pdf'], ['LK Stmk.', 'Landwirtschaftskammer Steiermark.pdf'], ['BMLVS', 'S91087_2.pdf'], ['Bad Gams', 'TV Bad Gams.pdf'], ['Maria Muster', 'Stellungnahme_Muster.pdf'], ['Superintendentur', 'StN Superintendentur.pdf'], ['Stellungnahme der FA1F', 'FA1F_sig.pdf']]) {
      expect(stmkEarlyBeilageOf(label!, file!), label).toBe('statement')
    }
  })

  it('is a document only where nothing says that a submitter sent it', () => {
    for (const [label, file] of [...OFFICIAL, ['Anlage', 'Dienstrechts Novelle 2014_Anlage.pdf'], ['Bekanntmachung', '10_Bekanntmachung.pdf'], ['Gesetzestext', 'JagdG.pdf']]) {
      expect(stmkEarlyBeilageOf(label!, file!), label).toBe('document')
    }
    // What came with a Stellungnahme is never read as the Land's, whatever its label says.
    for (const [label, file] of [['Gesetzesentwurf', 'RettungsdienstG_Stellungnahme_FA1F_Beilage.pdf'], ['Textgegenüberstellung', 'PHG_StN Caritas+Volkshilfe1.pdf'], ['Anlage 1)', 'SozialbetreuungsberufeG_Caritas Anl1.pdf'], ['Anlage', 'Strategiepapier.pdf'], ['FG-Novelle', 'FG-Novelle _6_ _2_.pdf']]) {
      expect(stmkEarlyBeilageOf(label!, file!), file).toBe('unnamed')
    }
    for (const [label, file] of [['Beilage 1)', 'Publikation.pdf'], ['Beilage', 'Beilage_1_-_Stellungnahme_Muster.pdf'], ['Plan I', 'PLAN I.PDF'], ['BH Südoststeiermark (Fristverlängerung)', '20130605_BH SüdO.pdf'], ['Maria Muster', 'scan.pdf'], ['Anschreiben ', 'Erl. II.pdf']]) {
      expect(stmkEarlyBeilageOf(label!, file!), label).toBe('unnamed')
    }
  })

  it('names an organisation and never a person, whichever way the label says it', () => {
    const read = parseStmkDraft(answer([...OFFICIAL, ['Gemeindebund', 'a.pdf'], ['Maria Muster', 'Stellungnahme_Muster.pdf'], ['Stellungnahme der Familie Muster', 'b.pdf'], ['Maria Muster', 'scan.pdf']]), REF, XVI)!
    expect(read.statements.map((s) => s.name)).toEqual(['Gemeindebund', null, null])
    expect(read.draft.documents.map((d) => d.title).at(-1)).toBe('Weitere Beilage (Titel auf der Seite des Landes)')
    expect(JSON.stringify(read)).not.toContain('Muster')
  })
})

describe('the days a cover letter names', () => {
  // The Land's own sentences, without the addresses.
  const LETTER = 'GZ: A14-70-1/2011-233 Graz, am 28. Juli 2011\nBegutachtung\nDas Amt der Steiermärkischen Landesregierung übermittelt in der Anlage den Entwurf einer Novelle\ndes Steiermärkischen Lichtspielgesetzes 1983 zur Stellungnahme bis spätestens\nFreitag, 02. September 2011, 12:00 Uhr (hier einlangend).\nSollte bis zu diesem Zeitpunkt keine Stellungnahme eingelangt sein'

  /** The days, for a draft whose Geschäftszahl every letter here carries. */
  const days = (text: string, filedAt: string | null) => stmkLetterDays(`GZ: A14-70-1/2011-233\n${text}`, { gz: 'A 14-70-1/2011-233', title: '', filedAt })

  it('reads the letter\'s own day and the Frist of its request', () => {
    expect(days(LETTER, '2011-07-29')).toEqual({ startedAt: '2011-07-28', deadline: '2011-09-02' })
    expect(days('Bezug: Graz, am 22.03.2011\nLGBl. Nr. 81/2010 (Stand: 23.02.2011), zur Stellungnahme bis spätestens\nFreitag, den 15. April 2011.', '2011-09-19')).toEqual({ startedAt: '2011-03-22', deadline: '2011-04-15' })
    expect(days('Graz, am 15. April. 2014\nzur Stellungnahme bis spätestens\nFreitag, den 09. Mai 2014.', '2014-08-07')).toEqual({ startedAt: '2014-04-15', deadline: '2014-05-09' })
    expect(days('Graz, am 31.07.09\nzur Stellungnahme bis spätestens\nBeilagen\n31. August 2009.', '2009-08-03')).toEqual({ startedAt: '2009-07-31', deadline: '2009-08-31' })
    expect(days('Graz, am 16 . Dezember 2013\nStellungnahme bis\n21.01.2014', '2013-12-17')).toEqual({ startedAt: '2013-12-16', deadline: '2014-01-21' })
  })

  it('reads the day of a mail where the Land filed the mail', () => {
    expect(days('Datum: Montag, 06. September 2010 12:04:04\nzur Stellungnahme bis spätestens 3.Oktober 2010.', '2011-03-11')).toEqual({ startedAt: '2010-09-06', deadline: '2010-10-03' })
  })

  it('leaves out a day that cannot be the letter\'s, and both where they do not fit', () => {
    // Patientenentschädigung: the letter's year is a typing error, filed on 02.07.2012.
    const typo = 'Graz, am 12. Dezember 2012\nStellungnahme bis\n20. Jänner 2012'
    expect(days(typo, '2012-07-02')).toEqual({ startedAt: null, deadline: '2012-01-20' })
    expect(days(typo, null)).toEqual({ startedAt: null, deadline: null })
    expect(days('Graz, am 1.3.2012\nbis 1.4.2012 … bis 15.4.2012', '2012-05-01')).toEqual({ startedAt: null, deadline: null })
    expect(days('', null)).toEqual({ startedAt: null, deadline: null })
  })

  it('takes nothing from another draft\'s letter', () => {
    // The Land filed the Sozialhilfegesetz's letter under the Jagdgesetz of 2014.
    const other = 'GZ: ABT11-L72-2/20003-268 Graz, am 23. Juni 2014\nNovelle zum SHG (Gemeindestrukturreform und Sozialhilfeverbände)\nzur allfälligen Stellungnahme bis\n30. Juni 2014.'
    const of = (gz: string, title: string) => stmkLetterDays(other, { gz, title, filedAt: '2014-06-26' })
    expect(of('ABT10-21006/2014-6', 'Entwurf eines Gesetzes, mit dem das Steiermärkische Jagdgesetz 1986 geändert wird')).toEqual({ startedAt: null, deadline: null })
    expect(of('ABT11-L72-2/20003-268', 'Entwurf eines Gesetzes, mit dem das Steiermärkische Sozialhilfegesetz geändert wird')).toEqual({ startedAt: '2014-06-23', deadline: '2014-06-30' })
    // The draft's Geschäftszahl mistyped: its law's name says it.
    expect(stmkLetterDays(LETTER, { gz: 'A14-70/2011', title: 'Entwurf eines Gesetzes, mit dem das Steiermärkische Lichtspielgesetz 1983 geändert wird', filedAt: null })).toEqual({ startedAt: '2011-07-28', deadline: '2011-09-02' })
  })
})

/* ------------------------------------------------------------------ *
 * The list
 * ------------------------------------------------------------------ */

const draft = (id: string, startedAt: string): LandConsultation => ({ id: `stmk-${id}`, land: 'stmk', kind: 'gesetz', title: `Entwurf ${id}`, startedAt, deadline: null, fristGap: 'outOfScope', url: `https://pallast2.stmk.gv.at/${id}`, documents: [], active: false })
const RUNNING = '94033248-0d80-41f9-a9e5-708aa66e43c7'
/** An early period's drafts; undefined asks PALLAST, as the reader does. */
const early = vi.fn<(key: string) => Promise<LandConsultation[]> | undefined>()
const detail = vi.fn<() => Promise<unknown>>()
/** The Landtag's index as it was last read; null where it never was. */
const index = vi.fn<(name: string) => unknown>()
const ANSWERS: Record<string, (...args: never[]) => Promise<unknown> | undefined> = {
  'land-stmk-search': async () => [{ uuid: RUNNING, type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'Entwurf eines Gesetzes' }],
  'land-stmk-listed-detail': async () => ({ uuid: RUNNING, type: { value: 'BEGUTACHTUNGSVERFAHREN' }, subject: 'Entwurf eines Gesetzes', tsSubmit: '30.10.2026 11:17:48', datEvaluation: '11.12.2026 23:59:59', attachments: [] }),
  'land-stmk-past-period': (key: string) => (key === '17' ? Promise.resolve([draft(`17-${UUID}`, '2016-03-01')]) : key === '18' ? Promise.resolve([]) : early(key)),
  'land-stmk-landtag-index-3': async (name: string) => ({ value: index(name), complete: true }),
  'land-stmk-landtag-reading': async () => { throw new Error('noch nicht') },
  'land-stmk-detail': () => detail(),
}
/** The running list is kept on disk (`keepStmkRunning`): never in this checkout's own data. */
const stateDir = mkdtempSync(join(tmpdir(), 'stmk-archiv-'))
vi.stubEnv('BM_STATE_DIR', stateDir)
afterAll(() => rmSync(stateDir, { recursive: true, force: true }))
/** Holds nothing, and as Nitro's asks once for who asks at the same time. */
const running = new Map<string, Promise<unknown>>()
vi.stubGlobal('defineCachedFunction', <A extends unknown[], T>(fn: (...args: A) => Promise<T>, opts: { name: string }) =>
  (...args: A): Promise<T> => {
    const own = ANSWERS[opts.name]?.(...args as unknown as never[]) as Promise<T> | undefined
    if (own) return own
    const key = `${opts.name} ${JSON.stringify(args)}`
    if (!running.has(key)) running.set(key, Promise.resolve(fn(...args)).finally(() => running.delete(key)))
    return running.get(key) as Promise<T>
  })
const asked = vi.fn(async () => { throw new Error('nothing is fetched here') })
vi.stubGlobal('fetch', asked)
const lgbls = vi.hoisted(() => ({ index: vi.fn(), decidedAt: vi.fn() }))
const OTHER_LGBL = { nr: 'LGBl. Nr. 1/2015', titel: 'Gesetz über etwas anderes', typ: 'Landesgesetz', datum: '2015-01-02', url: null }
lgbls.index.mockResolvedValue([OTHER_LGBL])
vi.mock('../server/utils/laender/lgblIndex', () => ({ fetchDraftLgblIndex: lgbls.index, olderDecidedAt: lgbls.decidedAt, lgblRecord: vi.fn() }))
vi.mock('../server/utils/laender/texts/kundmachung', () => ({ RESOLVED: {}, resolveKundmachung: async () => ({ value: null, complete: true }) }))
const { readLandDraft, readLaenderInWindow } = await import('../server/utils/laender/sources')

describe('Steiermark\'s list and its two oldest archives', () => {
  beforeEach(() => {
    early.mockReset()
    index.mockReset()
    index.mockReturnValue({ entwuerfe: [], vorlagen: [], laws: {}, finds: {} })
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  const read = (from: string) => readLaenderInWindow({ from, to: null }, 'all', ['stmk'])

  it('holds their drafts, and says of one begun before RIS holds the Landesgesetzblatt that no search reaches it', async () => {
    early.mockImplementation(async (key) => [draft(`${key}-${REF}`, '2012-03-01')])
    const { items, sources } = await read('2008-10-28')
    expect(items.map((d) => d.id).sort()).toEqual([`stmk-15-${REF}`, `stmk-16-${REF}`, `stmk-17-${UUID}`, `stmk-${RUNNING}`])
    expect(items.find((d) => d.id === `stmk-16-${REF}`)).toMatchObject({ lgblSearch: 'vor-ris' })
    expect(sources[0]).toMatchObject({ state: 'ok' })
    expect(sources[0]).not.toHaveProperty('unreadEntries')
  })

  it('stands without an archive that fails, names it, and still searches the Landesgesetzblatt for the rest', async () => {
    early.mockImplementation(async (key) => {
      if (key === '15') throw new Error('PALLAST antwortet nicht')
      return [draft(`${key}-${REF}`, '2012-03-01')]
    })
    const { items, sources } = await read('2008-10-28')
    expect(items.map((d) => d.id).sort()).toEqual([`stmk-16-${REF}`, `stmk-17-${UUID}`, `stmk-${RUNNING}`])
    expect(sources[0]).toMatchObject({ state: 'ok', unreadEntries: [{ title: 'Archiv der Gesetzesentwürfe der XV. Landtagsperiode', state: 'unavailable', archiveOf: 'gesetz' }] })
    expect(items.find((d) => d.id === `stmk-17-${UUID}`)).toMatchObject({ lgblSearch: 'nicht-gefunden' })
    // A list from after its last draft lacks nothing.
    expect((await read('2011-01-01')).sources[0]).not.toHaveProperty('unreadEntries')
  })

  it('names both as one archive where neither answers', async () => {
    early.mockRejectedValue(new Error('PALLAST antwortet nicht'))
    expect((await read('2008-10-28')).sources[0]!.unreadEntries).toEqual([expect.objectContaining({ title: 'Archiv der Gesetzesentwürfe vor Juni 2015' })])
  })

  it('says nothing of the archive in a window its drafts cannot stand in', async () => {
    early.mockRejectedValue(new Error('PALLAST antwortet nicht'))
    expect((await read('2015-06-15')).sources[0]).toHaveProperty('unreadEntries')
    expect((await read('2015-06-16')).sources[0]).not.toHaveProperty('unreadEntries')
  })

  it('looks a draft up in the index of its own periods, so one still being read says nothing of the other', async () => {
    early.mockImplementation(async (key) => [draft(`${key}-${REF}`, '2012-03-01')])
    index.mockImplementation((name) => (name === 'archiv' ? null : { entwuerfe: [], vorlagen: [], laws: {}, finds: {} }))
    const { items } = await read('2008-10-28')
    expect(items.filter((d) => d.landtagUnread).map((d) => d.id).sort()).toEqual([`stmk-15-${REF}`, `stmk-16-${REF}`])
  })

  it('asks an archive that failed once in half an hour, not with every view of a list', async () => {
    vi.spyOn(STMK_PACER, 'turn').mockResolvedValue()
    early.mockReturnValue(undefined)
    asked.mockClear()
    expect((await read('2008-10-28')).sources[0]!.unreadEntries).toHaveLength(1)
    const failures = () => vi.mocked(console.warn).mock.calls.filter(([m]) => /^\[laender\] stmk Archiv XVI? /.test(String(m)))
    await vi.waitFor(() => expect(failures()).toHaveLength(2), { timeout: 4000 })
    const once = asked.mock.calls.length
    for (let i = 0; i < 3; i++) expect((await read('2008-10-28')).sources[0]!.unreadEntries).toHaveLength(1)
    expect(once).toBeGreaterThan(1)
    expect(asked).toHaveBeenCalledTimes(once)
    expect(failures()).toHaveLength(2)
  })
})

describe('the page of a draft of the two oldest archives', () => {
  const TITLE = 'Entwurf eines Gesetzes, mit dem das Steiermärkische Lichtspielgesetz 1983 geändert wird'
  const listed = parseStmkDraft(answer(OFFICIAL), REF, XVI)!.draft
  const page = () => readLandDraft('stmk', `16-${REF}`)
  beforeEach(() => {
    detail.mockReset().mockResolvedValue(answer(OFFICIAL))
    early.mockReset()
    lgbls.decidedAt.mockReset()
    lgbls.index.mockReset().mockResolvedValue([OTHER_LGBL])
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })

  it('takes the days its list read from the cover letter, and names the letter as their source', async () => {
    early.mockResolvedValue([stmkDated(listed, { startedAt: '2011-07-28', deadline: '2011-09-02' })])
    const read = (await page())!
    expect(read.draft).toMatchObject({ startedAt: '2011-07-28', deadline: '2011-09-02' })
    expect(read.fristDocument).toBe(read.draft.documents.find((d) => d.title === 'Versendschreiben')!.url)
  })

  it('says which of the two it is where there are none: a letter that was not read, or no letter', async () => {
    for (const [days, fristGap] of [[{ startedAt: null, deadline: null }, 'letterUnread'], [null, 'noLetter']] as const) {
      early.mockResolvedValue([stmkDated(listed, days)])
      const read = (await page())!
      expect(read.draft).toMatchObject({ startedAt: null, deadline: null, fristGap, placedAt: '2011-07-29' })
      expect(read).not.toHaveProperty('fristDocument')
    }
  })

  it('says of a Landesgesetzblatt it found whether its text names no day of the Beschluss or was not read', async () => {
    early.mockResolvedValue([stmkDated(listed, { startedAt: '2011-07-28', deadline: '2011-09-02' })])
    lgbls.index.mockResolvedValue([OTHER_LGBL, { nr: 'LGBl. Nr. 5/2012', titel: TITLE.replace('Entwurf eines Gesetzes', 'Gesetz'), typ: 'Landesgesetz', datum: '2012-01-20', url: null, older: true }])
    lgbls.decidedAt.mockResolvedValue('2011-11-15')
    const read = (await page())!
    expect(read.draft.stage).toMatchObject({ detail: 'LGBl. Nr. 5/2012', older: true })
    expect(read.enacted).toMatchObject({ decidedAt: '2011-11-15' })
    expect(read).not.toHaveProperty('wayUnread')
    lgbls.decidedAt.mockResolvedValue(null)
    expect(await page()).not.toHaveProperty('wayUnread')
    lgbls.decidedAt.mockRejectedValue(new Error('RIS 503'))
    expect(await page()).toMatchObject({ wayUnread: true, enacted: { decidedAt: null } })
  })
})
