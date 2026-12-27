import { beforeEach, describe, expect, it, vi } from 'vitest'
import { findHouseDecision, type RawPhase } from '../server/utils/parliament/detailJson'
import { lawTextGroupOf, versionListOf, versionRecordsOf } from '../server/utils/parliament/textVersions'
import type { VersionsContent } from '../server/utils/parliament/textVersionsService'
import { clearNitroCache, nitroCachedFunction } from './helpers/nitroCache'

/**
 * The versions of a law text whose record lists none, from the committee's
 * report and the Nationalrat's Beschluss
 * (`server/utils/parliament/textVersions.ts`, `textVersionsService.ts`,
 * 27.12.2026). The stages are Parliament's own, movers replaced by „N. N.".
 */

vi.stubGlobal('defineCachedFunction', nitroCachedFunction)
vi.mock('../server/utils/parliament/drafts', () => ({ getGegenstand: vi.fn() }))
vi.mock('../server/utils/upstream/parliament', () => ({ fetchGegenstand: vi.fn() }))
vi.mock('../server/utils/upstream/fetch', () => ({ upstreamBytes: vi.fn() }))
const { getGegenstand } = vi.mocked(await import('../server/utils/parliament/drafts'))
const { fetchGegenstand } = vi.mocked(await import('../server/utils/upstream/parliament'))
const { upstreamBytes } = vi.mocked(await import('../server/utils/upstream/fetch'))
const { REPORT_BUDGET_MS } = await import('../server/utils/parliament/committeeReportService')
const { changedByOwnRecord, textVersionsOf, textVersionsWithin, withVersions } = await import('../server/utils/parliament/textVersionsService')

const REPORT_STAGE = 'Justizausschuss: Bericht <a href="/gegenstand/XXVII/I/786">786 d.B.</a>'
const DEADLINE_STAGE = 'Gesundheitsausschuss: Fristsetzung für Berichterstattung: 24.05.2021'
const DECISION_STAGE = 'Beschluss im Nationalrat <a href="/gegenstand/XXVII/BNR/274">274/BNR</a>'
const amendment = (outcome: string) => `99. Sitzung des Nationalrates: Abänderungsantrag der Abgeordneten N. N., Kolleginnen und Kollegen (<a href="/gegenstand/XXVII/AA/6">AA-6</a>)<br><b>${outcome}</b><br>Dafür: FPÖ, dagegen: ÖVP, SPÖ, GRÜNE, NEOS`

/** The Verlauf of 770 d.B. XXVII, with the given stages in committee and in plenary. */
const verlauf = (committee: string[] = [REPORT_STAGE], plenary: string[] = [DECISION_STAGE]): RawPhase[] => [
  { name: 'Ausschussberatungen NR', stages: committee.map((text) => ({ date: '13.04.2021', text })) },
  { name: 'Plenarberatungen NR', stages: plenary.map((text) => ({ date: '22.04.2021', text })) },
  // The Bundesrat's row links the same Beschluss, and is no decision of the Nationalrat's.
  { name: 'Plenarberatungen BR', stages: [{ date: '06.05.2021', text: 'Beschluss im Bundesrat <a href="/gegenstand/XXVII/BNR/274">274/BNR</a>' }] },
]
const REPORT_URL = 'https://www.parlament.gv.at/gegenstand/XXVII/I/786'
const DECISION = { gp: 'XXVII', inr: 274 }

const lawText = (path: string) => ({ title: 'Gesetzestext', documents: [{ type: 'PDF', link: `${path}.pdf` }, { type: 'HTML', link: `${path}.html` }] })
const OF_REPORT = lawText('/dokument/XXVII/I/786/fnameorig_1')
const OF_DECISION = lawText('/dokument/XXVII/BNR/274/fnameorig_2')

describe('findHouseDecision', () => {
  it('reads the Beschluss the Nationalrat\'s stage links, never the Bundesrat\'s', () => {
    expect(findHouseDecision(verlauf())).toEqual(DECISION)
    expect(findHouseDecision(verlauf([REPORT_STAGE], []))).toBeNull()
    expect(findHouseDecision(null)).toBeNull()
  })
})

describe('versionRecordsOf', () => {
  it('names the report, the Beschluss, and whether an Abänderungsantrag was adopted', () => {
    expect(versionRecordsOf({ phase: verlauf() }, 'regierungsvorlage')).toEqual({ reportUrl: REPORT_URL, decision: DECISION, changedInPlenary: false })
    expect(versionRecordsOf({ phase: verlauf([REPORT_STAGE], [amendment('angenommen'), DECISION_STAGE]) }, 'initiativantrag')?.changedInPlenary).toBe(true)
    expect(versionRecordsOf({ phase: verlauf([REPORT_STAGE], [amendment('abgelehnt'), DECISION_STAGE]) }, 'initiativantrag')?.changedInPlenary).toBe(false)
  })

  // 1635/A XXVII: the plenary took it up by a Fristsetzung, no committee wrote a report.
  it('takes an item without a report only where the Verlauf says why there is none', () => {
    expect(versionRecordsOf({ phase: verlauf([DEADLINE_STAGE]) }, 'initiativantrag')).toEqual({ reportUrl: null, decision: DECISION, changedInPlenary: false })
    expect(versionRecordsOf({ phase: verlauf([]) }, 'initiativantrag')).toBeNull()
  })

  it('takes a committee\'s motion as its own report', () => {
    expect(versionRecordsOf({ phase: verlauf([]) }, 'ausschussantrag')).toEqual({ reportUrl: null, decision: DECISION, changedInPlenary: false })
  })

  it('asks nothing before a Beschluss, and nothing of a kind not measured', () => {
    expect(versionRecordsOf({ phase: verlauf([REPORT_STAGE], []) }, 'regierungsvorlage')).toBeNull()
    expect(versionRecordsOf({ phase: verlauf() }, 'staatsvertrag')).toBeNull()
    expect(versionRecordsOf({ phase: verlauf() }, null)).toBeNull()
  })
})

describe('versionListOf', () => {
  const titles = (list: ReturnType<typeof versionListOf>) => list?.map((g) => g.title) ?? null

  it('writes the list under Parliament\'s own titles, in their order', () => {
    const list = versionListOf({ changed: true, text: OF_REPORT }, { changed: true, text: OF_DECISION })
    expect(titles(list)).toEqual(['Geändert im Ausschuss', 'Geändert im Plenum'])
    expect(list![0]!.documents).toBe(OF_REPORT.documents)
  })

  // An Antrag's report carries its text whether or not the committee changed it (84/A XXVII, 8 d.B.).
  it('a text on a record is no change: empty where neither step changed it', () => {
    expect(versionListOf({ changed: false, text: OF_REPORT }, { changed: false, text: OF_DECISION })).toEqual([])
  })

  it('says nothing where a step does not say', () => {
    expect(versionListOf({ changed: null, text: OF_REPORT }, { changed: false, text: null })).toBeNull()
    expect(versionListOf({ changed: true, text: OF_REPORT }, { changed: null, text: null })).toBeNull()
  })

  // 55 d.B. XXVII, the Bundesfinanzgesetz 2020: changed in committee, no Gesetzestext at the report.
  it('leaves the row of a changed text out that nobody publishes, and keeps the other', () => {
    expect(titles(versionListOf({ changed: true, text: null }, { changed: true, text: OF_DECISION }))).toEqual(['Geändert im Plenum'])
    expect(titles(versionListOf({ changed: true, text: OF_REPORT }, { changed: true, text: null }))).toEqual(['Geändert im Ausschuss'])
  })
})

describe('lawTextGroupOf', () => {
  it('takes the group of that exact title, with a document in it', () => {
    expect(lawTextGroupOf([{ title: 'Berichterstattung', documents: [{ type: 'PDF', link: '/x.pdf' }] }, OF_REPORT])).toBe(OF_REPORT)
    expect(lawTextGroupOf([{ title: 'Gesetzestext', documents: [] }, { title: 'Gesetzestext und Anlagen', documents: OF_REPORT.documents }])).toBeNull()
    expect(lawTextGroupOf(null)).toBeNull()
  })
})

describe('textVersionsOf', () => {
  const ITEM = { gp: 'XXVII', ityp: 'I' as const, inr: 770 }
  const content = (plenary?: string[]) => ({ doktyp: 'RV', phase: verlauf(undefined, plenary), statements: null })
  /** The report's record: its recommendation, the item it is on, its text. */
  const report = (recommends: 'veränderten' | 'unveränderten', inr = 770) => ({
    content: {
      stages: [{ date: '13.04.2021', text: `Justizausschuss: Antrag auf Annahme des ${recommends} Gesetzesvorschlags<br>Dafür: ÖVP, GRÜNE, dagegen: SPÖ, FPÖ, NEOS` }],
      reference: [{ art: 'HG', url: `/gegenstand/XXVII/I/${inr}` }],
      documents: [OF_REPORT],
    },
  })
  const beschluss = (inr = 274, ityp = 'BNR') => ({ content: { ityp, inr, documents: [OF_DECISION] } })

  beforeEach(() => {
    clearNitroCache()
    fetchGegenstand.mockReset()
    getGegenstand.mockReset()
    // The report's own words are read beside its record, for its vote (`committeeReportService.ts`).
    upstreamBytes.mockResolvedValue({ bytes: new TextEncoder().encode('<p class=MsoNormal>Der Justizausschuss hat die Vorlage in Verhandlung genommen.</p>').buffer as ArrayBuffer, contentType: 'text/html; charset=utf-8' })
  })

  it('leaves Parliament\'s own list as it is, and asks nothing', async () => {
    const documents = [{ title: 'Gesetzestext', documents: OF_REPORT.documents }]
    expect(await textVersionsOf({ ...content(), statements: { documents } }, ITEM)).toBe(documents)
    expect(fetchGegenstand).not.toHaveBeenCalled()
  })

  it('reads the committee\'s text from its report, and no Beschluss the plenary left alone', async () => {
    fetchGegenstand.mockResolvedValue(report('veränderten') as never)
    expect(await textVersionsOf(content(), ITEM)).toEqual([{ ...OF_REPORT, title: 'Geändert im Ausschuss' }])
    expect(getGegenstand).not.toHaveBeenCalled()
  })

  it('reads the plenary\'s text from the Beschluss', async () => {
    fetchGegenstand.mockResolvedValue(report('unveränderten') as never)
    getGegenstand.mockResolvedValue(beschluss() as never)
    expect(await textVersionsOf(content([amendment('angenommen'), DECISION_STAGE]), ITEM)).toEqual([{ ...OF_DECISION, title: 'Geändert im Plenum' }])
    expect(getGegenstand).toHaveBeenCalledWith('XXVII', 'BNR', 274)
  })

  it('takes neither a report on another item nor another Beschluss', async () => {
    fetchGegenstand.mockResolvedValue(report('veränderten', 771) as never)
    expect(await textVersionsOf(content(), ITEM)).toBeNull()
    clearNitroCache()
    fetchGegenstand.mockResolvedValue(report('unveränderten') as never)
    getGegenstand.mockResolvedValue(beschluss(275) as never)
    await expect(textVersionsOf(content([amendment('angenommen'), DECISION_STAGE]), ITEM)).rejects.toThrow('274/BNR')
  })

  it('throws where a record does not arrive: a failure is no „unverändert"', async () => {
    fetchGegenstand.mockRejectedValue(new Error('timeout'))
    await expect(textVersionsOf(content(), ITEM)).rejects.toThrow()
  })

  // The page's own reading: a failure and a late answer are „gerade nicht abrufbar", never an empty list.
  it('tells the page that a record did not arrive, or not in time', async () => {
    fetchGegenstand.mockResolvedValue(report('unveränderten') as never)
    expect(await textVersionsWithin(content(), ITEM)).toEqual({ documents: [], unread: false })
    clearNitroCache()
    fetchGegenstand.mockRejectedValue(new Error('timeout'))
    expect(await textVersionsWithin(content(), ITEM)).toEqual({ documents: null, unread: true })
    clearNitroCache()
    vi.useFakeTimers()
    try {
      fetchGegenstand.mockReturnValue(new Promise(() => {}))
      const late = textVersionsWithin(content(), ITEM)
      await vi.advanceTimersByTimeAsync(REPORT_BUDGET_MS)
      expect(await late).toEqual({ documents: null, unread: true })
    } finally {
      vi.useRealTimers()
    }
  })

  // The budget laws' lists leave the committee's text out (67 d.B. XXVIII): the comparison asks the step's own record.
  it('asks a step\'s own record whether it changed the text, beside Parliament\'s list', async () => {
    const listed = { ...content([amendment('angenommen'), DECISION_STAGE]), statements: { documents: [] } }
    fetchGegenstand.mockResolvedValue(report('veränderten') as never)
    expect(await changedByOwnRecord(listed, ITEM, 'ausschuss')).toBe(true)
    expect(await changedByOwnRecord(listed, ITEM, 'plenum')).toBe(true)
    expect(await changedByOwnRecord({ ...content(), statements: { documents: [] } }, ITEM, 'plenum')).toBe(false)
    clearNitroCache()
    fetchGegenstand.mockRejectedValue(new Error('timeout'))
    await expect(changedByOwnRecord(listed, ITEM, 'ausschuss')).rejects.toThrow()
    // The plenary's answer stands in the item's own Verlauf.
    expect(await changedByOwnRecord(listed, ITEM, 'plenum')).toBe(true)
  })

  it('is no question of a draft\'s own record', async () => {
    expect(await textVersionsOf({ ...content(), doktyp: 'ME' }, { gp: 'XXVII', ityp: 'ME', inr: 1 })).toBeNull()
  })

  it('withVersions puts the list where the readers of the record look', () => {
    expect(withVersions<VersionsContent>({ statements: null }, [OF_REPORT]).statements?.documents).toEqual([OF_REPORT])
  })
})
