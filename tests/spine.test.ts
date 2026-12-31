import { describe, expect, it } from 'vitest'
import type { BgblOutcome, DraftDetail, LandChainGap, LandConsultation, LandEnacted, LandLawOfDraft, LandStage, LawStationId } from '../shared/types'
import { bgblShort, formatNumberDe } from '../shared/utils/format'
import { lineTexts } from './helpers/railLines'
import {
  houseOutcomeOf,
  type LandRailRecord,
  landStations,
  landStatusDe,
  lastParliamentStation,
  parliamentOutcome,
  parliamentStandDe,
  procedureStatusDe,
  regulationStations,
  risStations,
  stations,
  voteLineDe,
} from '../app/utils/spine'
import { railSpeech, stationFacts } from '../app/utils/rail'
import { spineMarks } from '../app/utils/railMarks'

/* Only what `stations()` reads; the rest of DraftDetail is irrelevant here. */
function draft(overrides: Partial<DraftDetail> = {}): DraftDetail {
  return {
    arrivedAt: '2021-02-22',
    deadline: '2021-04-19',
    active: false,
    gpEnded: true,
    handoff: null,
    textEvolution: [],
    statements: { total: 143, organisations: 40, privatePersons: 100, nonPublic: 3, organisationList: [] },
    enactment: {
      rvCitation: '2238 d.B.',
      rvUrl: 'https://www.parlament.gv.at/gegenstand/XXVII/I/2238',
      rvTextUrl: null,
      rvDate: '2023-10-04',
      furtherRv: [],
      bgblNumber: 'Bundesgesetzblatt I Nr. 5/2024',
      bgblRisUrl: null,
      // The three fields the Vorlage's own record fills. Null here is the
      // "could not be read" case, which is what every test that does not
      // exercise them wants: the draft's mirror answers instead.
      amendedIn: null,
      committeeReport: null,
      plenaryAmendments: null,
      houseStatus: null,
      houseStatusText: null,
      vote: null,
      filingOpen: false,
      // 2238 d.B. is a Vorlage of the draft's own period, XXVII — over.
      rvGpEnded: true,
    },
    ...overrides,
  } as unknown as DraftDetail
}

const rvRow = (d: DraftDetail, ctx?: Parameters<typeof stations>[1]) =>
  stations(d, ctx).find((s) => s.id === 'rv')!

describe('stations — the Regierungsvorlage row', () => {
  it('adds the Vorlage\'s own Stellungnahmen after its date, bare, as the row names whose count it is', () => {
    expect(rvRow(draft(), { rvStatementTotal: 10 })).toMatchObject({ day: '04.10.2023', facts: ['30 Monate nach Fristende', '10 Stellungnahmen'] })
    expect(rvRow(draft(), { rvStatementTotal: 1 }).facts).toEqual(['30 Monate nach Fristende', '1 Stellungnahme'])
  })

  it('says nothing about them while unknown or when there are none', () => {
    const date = { day: '04.10.2023', facts: ['30 Monate nach Fristende'] }
    expect(rvRow(draft())).toMatchObject(date)
    expect(rvRow(draft(), { rvStatementTotal: 0 })).toMatchObject(date)
    expect(rvRow(draft(), { rvStatementTotal: null })).toMatchObject(date)
  })

  it('formats large counts the Austrian way, on both rows', () => {
    const d = draft({ statements: { total: 41376, organisations: 0, privatePersons: 0, nonPublic: 0, organisationList: [] } } as Partial<DraftDetail>)
    const list = stations(d, { rvStatementTotal: 41376 })
    // Both rows through the one formatter, so both carry the same dot.
    const grouped = formatNumberDe(41376)
    expect(grouped).toBe('41.376')
    expect(list.find((s) => s.id === 'begutachtung')!.facts.at(-1)).toBe(`${grouped} Stellungnahmen`)
    expect(list.find((s) => s.id === 'rv')!.facts[1]).toBe(`${grouped} Stellungnahmen`)
  })

  /* The whole point of the line: 115/ME XXVIII was tabled as 525 d.B. on the
     day the draft went out, two weeks before its own Frist ended. The bar
     used to show that as two identical dates in two rows. */
  it('names the distance to the Fristende, including when the Vorlage came first', () => {
    const at = (rvDate: string) => stationFacts(rvRow(draft({
      arrivedAt: '2026-06-10',
      deadline: '2026-06-24',
      enactment: { ...draft().enactment!, rvDate },
    }))).join(' · ')
    expect(at('2026-06-11')).toBe('11.06.2026 · noch vor Fristende')
    expect(at('2026-06-24')).toBe('24.06.2026 · am Tag des Fristendes')
    expect(at('2026-06-25')).toBe('25.06.2026 · 1 Tag nach Fristende')
    expect(at('2026-07-14')).toBe('14.07.2026 · 20 Tage nach Fristende')
    expect(at('2026-12-24')).toBe('24.12.2026 · 6 Monate nach Fristende')
  })

  /* 115/ME XXVIII again, tabled on the Frist's first day, and 116/ME, whose
     Vorlage is dated the day before the draft reached Parliament: the
     Begutachtung had not begun, which says more than „vor Fristende" — and it
     never counts the day. */
  it('says the Begutachtung had not begun where the Vorlage came before the Einlangen, and names the first day', () => {
    const at = (rvDate: string) => stationFacts(rvRow(draft({
      arrivedAt: '2026-06-10',
      deadline: '2026-06-24',
      enactment: { ...draft().enactment!, rvDate },
    }))).join(' · ')
    expect(at('2026-06-10')).toBe('10.06.2026 · am Tag des Fristbeginns')
    expect(at('2026-06-09')).toBe('09.06.2026 · noch vor Beginn der Begutachtung')
  })

  it('falls back to the citation when the stage carries no date', () => {
    const d = draft({ enactment: { ...draft().enactment!, rvDate: null } })
    expect(rvRow(d)).toMatchObject({ day: null })
    expect(rvRow(d).facts[0]).toBe('2238 d.B.')
  })
})

describe('stations — how long the Frist ran', () => {
  const beg = (d: DraftDetail) => stationFacts(stations(d).find((s) => s.id === 'begutachtung')!)

  it('states the duration behind the range, in weeks where the span is a clean multiple', () => {
    expect(beg(draft({ arrivedAt: '2026-08-11', deadline: '2026-09-22', active: true })))
      .toEqual(['11.08.–22.09.2026', 'Volle Frist: 6 Wochen', '143 Stellungnahmen'])
    expect(beg(draft({ arrivedAt: '2026-06-10', deadline: '2026-06-24' })))
      .toEqual(['10.06.–24.06.2026', 'Kurze Frist: 2 Wochen', '143 Stellungnahmen'])
  })

  it('names every level: short under three weeks, under the Regelfall up to six, full from six', () => {
    expect(beg(draft({ arrivedAt: '2026-06-01', deadline: '2026-06-29' }))[1])
      .toBe('Frist 4 Wochen')
    expect(beg(draft({ arrivedAt: '2026-06-01', deadline: '2026-06-22' }))[1])
      .toBe('Frist 3 Wochen')
    expect(beg(draft({ arrivedAt: '2026-06-01', deadline: '2026-06-21' }))[1])
      .toBe('Kurze Frist: 20 Tage')
    expect(beg(draft({ arrivedAt: '2026-06-01', deadline: '2026-07-12' }))[1])
      .toBe('Frist 41 Tage')
  })

  it('stays in days for spans that are not whole weeks', () => {
    expect(beg(draft({ arrivedAt: '2026-06-10', deadline: '2026-06-20' })))
      .toEqual(['10.06.–20.06.2026', 'Kurze Frist: 10 Tage', '143 Stellungnahmen'])
  })

  /* The duration is derived; the date is upstream's. Where the subtraction
     cannot be made the row keeps exactly what it always said. */
  it('drops the duration rather than guessing it', () => {
    expect(beg(draft({ arrivedAt: null as unknown as string, deadline: '2026-06-24' })))
      .toEqual(['Frist endete am 24.06.2026', '143 Stellungnahmen'])
    expect(beg(draft({ deadline: null })))
      .toEqual(['keine Frist angegeben', '143 Stellungnahmen'])
  })

  /* Decided 28.11.2026: from the start the ministry recorded in RIS where the
     server attached it (`fristStart`), else from Einlangen. Real cases of
     GP XXVIII. */
  describe('counted from the Frist\'s start (28.11.2026)', () => {
    it('30/ME: RIS 18.06., Einlangen 20.06., Frist 30.07.2025 → 42 days, „Volle Frist"', () => {
      expect(beg(draft({ arrivedAt: '2025-06-20', fristStart: '2025-06-18', deadline: '2025-07-30' })).slice(0, 2))
        .toEqual(['18.06.–30.07.2025', 'Volle Frist: 6 Wochen'])
    })

    it('12/ME: RIS 11.04., Einlangen 29.04., Frist 12.05.2025 → 31 days, under the Regelfall', () => {
      expect(beg(draft({ arrivedAt: '2025-04-29', fristStart: '2025-04-11', deadline: '2025-05-12' })).slice(0, 2))
        .toEqual(['11.04.–12.05.2025', 'Frist 31 Tage'])
    })

    it('60/ME: no RIS record, so from Einlangen 13.10. to 10.11.2025 → 4 Wochen', () => {
      expect(beg(draft({ arrivedAt: '2025-10-13', deadline: '2025-11-10' })).slice(0, 2))
        .toEqual(['13.10.–10.11.2025', 'Frist 4 Wochen'])
    })

    it('keeps Einlangen as the Entwurf row\'s own date', () => {
      const d = draft({ arrivedAt: '2025-06-20', fristStart: '2025-06-18', deadline: '2025-07-30' })
      expect(stations(d).find((s) => s.id === 'entwurf')!.day).toBe('20.06.2025')
    })

    it('says „vor Beginn der Begutachtung" against the Frist\'s start, not Einlangen', () => {
      const at = (rvDate: string, fristStart?: string) => stationFacts(rvRow(draft({
        arrivedAt: '2026-06-10',
        ...(fristStart ? { fristStart } : {}),
        deadline: '2026-06-24',
        enactment: { ...draft().enactment!, rvDate },
      }))).join(' · ')
      // RIS's start two days before Einlangen: a Vorlage the day before
      // Einlangen came after the Begutachtung began.
      expect(at('2026-06-09', '2026-06-08')).toBe('09.06.2026 · noch vor Fristende')
      expect(at('2026-06-08', '2026-06-08')).toBe('08.06.2026 · am Tag des Fristbeginns')
      expect(at('2026-06-07', '2026-06-08')).toBe('07.06.2026 · noch vor Beginn der Begutachtung')
      // Without `fristStart` Einlangen decides, as before.
      expect(at('2026-06-09')).toBe('09.06.2026 · noch vor Beginn der Begutachtung')
    })
  })
})

describe('a draft another Vorlage names (14.11.2026)', () => {
  const named = {
    rv: { gp: 'XXVIII', inr: 298, citation: '298 d.B.', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/298', date: '2025-11-18' },
    explanationsUrl: 'https://www.parlament.gv.at/dokument/XXVIII/I/298/fnameorig_1722549.html',
    quote: 'Stärkung der Selbstbestimmung von unmündigen Mädchen an Schulen mittels Einführung eines Kopftuchverbots.',
    daysAfterFrist: 26,
    linkedDrafts: [{ gp: 'XXVIII', inr: 54, citation: '54/ME', title: 'Schulunterrichtsgesetz, Pflichtschulerhaltungs-Grundsatzgesetz u.a., Änderung' }],
  }
  const d = () => draft({ enactment: null, active: false, gpEnded: false, motionPath: null, namedInRv: named })
  it('heads the card with the Vorlage, not with „Bisher keine"', () => {
    expect(procedureStatusDe(d())).toBe('In 298 d.B. genannt')
  })
  it('ends the bar at the Regierungsvorlage, whose row names it', () => {
    const list = stations(d())
    expect(list.map((s) => s.id)).toEqual(['entwurf', 'begutachtung', 'rv'])
    expect(list.at(-1)).toMatchObject({ state: 'done', facts: ['in 298 d.B. genannt'], comparison: null })
  })
})

/* 104/ME XXVIII (31.12.2026): Parliament links 523 d.B. to 116/ME alone, and it holds 83 % of this draft's text. */
describe('a draft whose text another Vorlage holds', () => {
  const held = {
    rv: { gp: 'XXVIII', inr: 523, citation: '523 d.B.', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/523', date: '2026-06-10' },
    draftShare: 0.83,
    linkedDrafts: [{ gp: 'XXVIII', inr: 116, citation: '116/ME', title: 'Budgetbegleitgesetz 2027-2028' }],
  }
  const d = (over: Partial<DraftDetail> = {}) => draft({ enactment: null, active: false, gpEnded: false, motionPath: null, heldInRv: held, ...over })
  it('heads the card with the Vorlage, in an ended period too', () => {
    expect(procedureStatusDe(d())).toBe('In 523 d.B. enthalten')
    expect(procedureStatusDe(d({ gpEnded: true }))).toBe('In 523 d.B. enthalten')
  })
  it('ends the bar at the Regierungsvorlage, whose row names it', () => {
    const list = stations(d())
    expect(list.map((s) => s.id)).toEqual(['entwurf', 'begutachtung', 'rv'])
    expect(list.at(-1)).toMatchObject({ state: 'done', facts: ['in 523 d.B. enthalten'], comparison: null })
  })
})

describe('procedureStatusDe — the card\'s one-line answer', () => {
  it('names the end of the chain where it was reached', () => {
    expect(procedureStatusDe(draft())).toBe('Gesetz geworden')
  })

  it('separates "still in parliament" from "the period ended without a vote"', () => {
    const noBgbl = (rvGpEnded: boolean) => ({ ...draft().enactment!, bgblNumber: null, rvGpEnded })
    expect(procedureStatusDe(draft({ enactment: noBgbl(false), gpEnded: false })))
      .toBe('Im Parlament')
    expect(procedureStatusDe(draft({ enactment: noBgbl(true), gpEnded: true })))
      .toBe('Ohne Beschluss – Gesetzgebungsperiode beendet')
  })

  it('is temporal, never a verdict, while no Regierungsvorlage exists', () => {
    expect(procedureStatusDe(draft({ enactment: null, active: true, gpEnded: false })))
      .toBe('In Begutachtung')
    expect(procedureStatusDe(draft({ enactment: null, active: false, gpEnded: false })))
      .toBe('Bisher keine Regierungsvorlage')
    expect(procedureStatusDe(draft({ enactment: null, active: false, gpEnded: true })))
      .toBe('Ohne Regierungsvorlage – Gesetzgebungsperiode beendet')
  })
})

/**
 * Where parliament changed the text, read from the Vorlage that supplies the
 * BGBl number — not from the draft's mirror of one sibling's document list
 * (ME→RV is 1:n). Verified live 23.09.2026 on XXVIII/26/ME.
 */
describe('stations — what parliament did with the Vorlage', () => {
  const doc = (title: string) => ({ title, formats: [{ type: 'pdf' as const, url: `https://x/${title}.pdf` }] })
  const parlament = (d: DraftDetail) => stations(d).find((s) => s.id === 'parlament')!
  const bgbl = (d: DraftDetail) => stations(d).find((s) => s.id === 'bgbl')!

  const enacted = (
    over: Partial<NonNullable<DraftDetail['enactment']>> = {},
    textEvolution: DraftDetail['textEvolution'] = [],
  ) => draft({ textEvolution, enactment: { ...draft().enactment!, ...over } })

  /* The regression, in one case: the mirror is silent about a Vorlage the
     Ausschuss and the Plenum both changed, and the page said the opposite. */
  it('names the houses from the Vorlage even when the draft mirrors a sibling', () => {
    const d = enacted({ amendedIn: ['ausschuss', 'plenum'] })
    expect(parliamentOutcome(d)).toBe('amended')
    // Each change on the step that made it (08.12.2026): the committee's has
    // no line of its own here (no Zuweisung read), so it gets one without a day.
    expect(lineTexts(parlament(d))).toEqual([['im Ausschuss', 'Text geändert'], ['im Nationalrat geändert beschlossen']])
  })

  /* And the other direction: a mirror full of a sibling's Ausschussfassungen
     may not turn an unchanged Vorlage into an amended one. */
  it('lets the Vorlage say it changed nothing, against a mirror that shows changes', () => {
    const d = enacted({ amendedIn: [] }, [doc('Geändert im Ausschuss')])
    expect(parliamentOutcome(d)).toBe('unchanged')
    expect(stationFacts(parlament(d))).toEqual(['im Nationalrat unverändert beschlossen'])
  })

  /* The single-RV case — nearly all of them — where the mirror IS that
     Vorlage's list: both sources have to give the same answer, or this fix
     would have moved the majority case. */
  it('is identical to the mirror wherever the draft produced one Vorlage', () => {
    // Not `[[], []]` (14.11.2026): an empty mirror cannot tell a list that
    // names no change from no list at all, so it no longer stands for
    // „unverändert" — see the unknown case below.
    const cases: [LawStationId[], string[]][] = [
      [['ausschuss'], ['Geändert im Ausschuss']],
      [['plenum'], ['Geändert im Plenum']],
      [['ausschuss', 'plenum'], ['Geändert im Ausschuss', 'Geändert im Plenum']],
    ]
    for (const [amendedIn, titles] of cases) {
      const docs = titles.map(doc)
      const fromRv = enacted({ amendedIn }, docs)
      const fromMirror = enacted({ amendedIn: null }, docs)
      expect(parliamentOutcome(fromRv)).toBe(parliamentOutcome(fromMirror))
      expect(stationFacts(parlament(fromRv))).toEqual(stationFacts(parlament(fromMirror)))
      expect(lastParliamentStation(fromRv)).toBe(lastParliamentStation(fromMirror))
    }
  })

  /* `amendedIn: null` is "the Vorlage's record was unreadable", never "it
     changed nothing" — so the mirror, the best evidence left, answers. */
  it('falls back to the mirror when the Vorlage could not be read', () => {
    expect(stationFacts(parlament(enacted({ amendedIn: null }, [doc('Geändert im Plenum')]))))
      .toEqual(['im Nationalrat geändert beschlossen'])
  })

  /* No text list anywhere (14.11.2026): 306 records of GP XXVII carry none.
     770 d.B. (/bund/entwuerfe/XXVII/77) read „Text unverändert beschlossen" while
     its committee report 786 d.B. adopted the text with an
     Abänderungsantrag. Unknown is „beschlossen", never „unverändert". */
  describe('where no text list answers', () => {
    const UNCHANGED = /unverändert/
    const amendment = { amendments: [{ label: 'AA-38', url: 'https://x/AA-38', vote: null }], refused: [], session: null }

    it('says „im Nationalrat beschlossen", for a Regierungsvorlage and for an Antrag', () => {
      const d = enacted({ amendedIn: null })
      expect(parliamentOutcome(d)).toBe('decided')
      expect(stationFacts(parlament(d))).toEqual(['im Nationalrat beschlossen'])
      expect(parliamentStandDe(d, '2026-11-14', 'rv')).toBe('Der Nationalrat hat den Text beschlossen.')
      expect(parliamentStandDe(d, '2026-11-14', 'antrag')).toBe('Der Nationalrat hat den Text beschlossen.')
      for (const item of ['rv', 'antrag'] as const) expect(parliamentStandDe(d, '2026-11-14', item)).not.toMatch(UNCHANGED)
    })

    it('still says „im Nationalrat geändert" where the plenary adopted an Abänderungsantrag, and nothing about the committee', () => {
      const d = enacted({ amendedIn: null, plenaryAmendments: amendment as never })
      expect(parliamentOutcome(d)).toBe('amended')
      expect(lineTexts(parlament(d))).toEqual([['im Nationalrat geändert beschlossen']])
      for (const item of ['rv', 'antrag'] as const) {
        expect(parliamentStandDe(d, '2026-11-14', item)).toBe('Der Text wurde im Parlament weiter geändert.')
      }
    })

    // The second witness for the committee: its report recommends the „veränderten Gesetzesvorschlag" (27.12.2026).
    it('says the committee changed the text where its report does, whatever the list leaves out', () => {
      // 55 d.B. XXVII has no list; 67 d.B. XXVIII has one without the committee's text and read „unverändert".
      for (const amendedIn of [null, []]) {
        const d = enacted({ amendedIn, committeeChangedText: true })
        expect(parliamentOutcome(d)).toBe('amended')
        expect(lineTexts(parlament(d))).toEqual([['im Ausschuss', 'Text geändert'], ['im Nationalrat beschlossen']])
        expect(parliamentStandDe(d, '2026-11-14', 'rv')).toBe('Der Text wurde im Parlament weiter geändert.')
      }
      // „unveränderten" says nothing about the plenary: without a list, still no „unverändert".
      expect(parliamentOutcome(enacted({ amendedIn: null, committeeChangedText: false }))).toBe('decided')
      expect(parliamentOutcome(enacted({ amendedIn: [], committeeChangedText: false }))).toBe('unchanged')
      // Said once where both witnesses stand.
      expect(lineTexts(parlament(enacted({ amendedIn: ['ausschuss'], committeeChangedText: true })))[0]).toEqual(['im Ausschuss', 'Text geändert'])
    })

    // Its report vouches for a list that may leave the committee's text out (27.12.2026).
    it('claims no „unverändert" while the committee\'s report is unread', () => {
      const d = enacted({ amendedIn: [], textVersionsUnread: true })
      expect(parliamentOutcome(d)).toBe('decided')
      expect(stationFacts(parlament(d))).toEqual(['im Nationalrat beschlossen'])
    })

    it('keeps „Text unverändert" where the record has a list that names no change', () => {
      const d = enacted({ amendedIn: [] })
      expect(parliamentOutcome(d)).toBe('unchanged')
      expect(stationFacts(parlament(d))).toEqual(['im Nationalrat unverändert beschlossen'])
      expect(parliamentStandDe(d, '2026-11-14', 'rv')).toBe('Der Nationalrat hat den Text der Regierungsvorlage unverändert beschlossen.')
      expect(parliamentStandDe(d, '2026-11-14', 'antrag')).toBe('Der Nationalrat hat den Text des Antrags unverändert beschlossen.')
    })
  })

  /* The comparison is resolved from the draft's own document list
     (`server/utils/diff/stationDocuments.ts`), so a station that exists only
     on the sibling Vorlage has no text behind it. The fact is stated; the
     link is not offered. */
  it('offers the comparison only where the text is on this page', () => {
    expect(parlament(enacted({ amendedIn: ['plenum'] })).comparison).toBeNull()
    expect(lastParliamentStation(enacted({ amendedIn: ['plenum'] }))).toBeNull()
    expect(parlament(enacted({ amendedIn: ['plenum'] }, [doc('Geändert im Plenum')])).comparison)
      .toEqual({ id: 'parlament', question: 'Was das Parlament am Text geändert hat' })
  })

  it('keeps the Bundesgesetzblatt row on the enacted draft untouched', () => {
    const d = enacted({ amendedIn: ['ausschuss'] })
    expect(bgbl(d).state).toBe('done')
    expect(bgbl(d).facts).toEqual(['BGBl. I Nr. 5/2024'])
  })
})

/**
 * The house status, which was fetched and dropped until 23.09.2026. Seven
 * finished GP-XXVII/XXVIII Vorlagen carry no BGBl link, and the page
 * described every one of them wrongly.
 */
describe('houseOutcomeOf — reading the status record', () => {
  it('reads the four terminal facts out of upstream\'s own wording', () => {
    // XXVII/474 d.B. (out of 33/ME) and XXVII/1929 d.B. (out of 240/ME).
    expect(houseOutcomeOf('5', 'Der Gesetzentwurf wurde in dritter Lesung abgelehnt')).toBe('rejected')
    expect(houseOutcomeOf('5', 'in zweiter Lesung abgelehnt')).toBe('rejected')
    // XXVIII/87 d.B.
    expect(houseOutcomeOf('5', 'Zurückgezogen')).toBe('withdrawn')
    // XXVII/2049 d.B.
    expect(houseOutcomeOf('3', 'Zurückverwiesen an den Justizausschuss')).toBe('recommitted')
    // XXVII/1435 d.B. (out of 171/ME) and XXVIII/80 d.B. (out of 2/ME).
    expect(houseOutcomeOf('5', 'Beschlossen im Bundesrat 47/BNR, Beschlossen im Nationalrat 47/BNR')).toBe('decided')
  })

  it('asks in the order of finality, because the record keeps every step', () => {
    /* A Vorlage rejected in the third reading still carries the Beschlüsse of
       the earlier ones; reading „beschlossen" first would report it as
       decided. Same for a text sent back after a reading. */
    expect(houseOutcomeOf('5', 'Beschlossen im Nationalrat, in dritter Lesung abgelehnt')).toBe('rejected')
    expect(houseOutcomeOf('3', 'Beschlossen im Nationalrat, Zurückverwiesen an den Ausschuss')).toBe('recommitted')
  })

  it('takes the status number where the record carries no wording for it', () => {
    expect(houseOutcomeOf('3', null)).toBe('recommitted')
    expect(houseOutcomeOf('3', '')).toBe('recommitted')
  })

  it('claims nothing about a record it does not recognise', () => {
    expect(houseOutcomeOf('2', 'Zugewiesen an den Finanzausschuss')).toBeNull()
    expect(houseOutcomeOf('1', 'Einlangen im Nationalrat')).toBeNull()
    expect(houseOutcomeOf(null, null)).toBeNull()
  })

  it('reads whatever case upstream typed', () => {
    expect(houseOutcomeOf('5', 'ABGELEHNT')).toBe('rejected')
    expect(houseOutcomeOf('5', 'zurückgezogen')).toBe('withdrawn')
  })
})

describe('the four house outcomes on the page', () => {
  /* A Vorlage of the draft's own period, so `gpEnded` is both periods —
     the carry-over, where they differ, has its own block below. */
  const at = (houseStatus: string | null, houseStatusText: string | null, over: Partial<DraftDetail> = {}) =>
    draft({
      gpEnded: false,
      ...over,
      enactment: {
        ...draft().enactment!,
        bgblNumber: null,
        houseStatus,
        houseStatusText,
        rvGpEnded: over.gpEnded ?? false,
      },
    })
  const row = (d: DraftDetail, id: string) => stations(d).find((s) => s.id === id)!

  it('says what happened instead of „Im Parlament"', () => {
    expect(procedureStatusDe(at('5', 'in dritter Lesung abgelehnt'))).toBe('Im Nationalrat abgelehnt')
    expect(procedureStatusDe(at('5', 'Zurückgezogen'))).toBe('Zurückgezogen')
    expect(procedureStatusDe(at('5', 'Beschlossen im Nationalrat'))).toBe('Beschlossen – Kundmachung ausständig')
    // Sent back to committee, the text IS still in parliament — the one of
    // the four where the old headline was right.
    expect(procedureStatusDe(at('3', 'Zurückverwiesen an den Ausschuss'))).toBe('Im Parlament')
  })

  it('says it after the period ended too, where it used to read „Ohne Beschluss"', () => {
    // XXVII/1435 d.B. out of 171/ME: decided in both chambers, no BGBl link,
    // GP long over — the page called it „Ohne Beschluss".
    const d = at('5', 'Beschlossen im Bundesrat, Beschlossen im Nationalrat', { gpEnded: true })
    expect(procedureStatusDe(d)).toBe('Beschlossen – Kundmachung ausständig')
    expect(stationFacts(row(d, 'parlament'))).toEqual(['im Nationalrat beschlossen'])
  })

  // Sent back to committee and never decided before the Vorlage's period ended:
  // the headline must agree with the Parlament station, which already turns
  // `never` then. Until 02.10.2026 it kept „Im Parlament" for good.
  it('calls a recommitted Vorlage „Ohne Beschluss" once its period has ended', () => {
    const d = at('3', 'Zurückverwiesen an den Ausschuss', { gpEnded: true })
    expect(procedureStatusDe(d)).toBe('Ohne Beschluss – Gesetzgebungsperiode beendet')
    expect(stationFacts(row(d, 'parlament'))).toEqual(['an den Ausschuss zurückverwiesen'])
  })

  it('states one fact per row: „in Behandlung" beside „abgelehnt" would be two', () => {
    expect(stationFacts(row(at('5', 'abgelehnt'), 'parlament'))).toEqual(['abgelehnt'])
    expect(stationFacts(row(at('5', 'Zurückgezogen'), 'parlament'))).toEqual(['zurückgezogen'])
    expect(stationFacts(row(at('3', 'Zurückverwiesen'), 'parlament'))).toEqual(['an den Ausschuss zurückverwiesen'])
  })

  it('keeps the amendment beside a Beschluss, where the reader is still owed it', () => {
    const d = draft({
      gpEnded: false,
      enactment: {
        ...draft().enactment!,
        bgblNumber: null,
        rvGpEnded: false,
        houseStatus: '5',
        houseStatusText: 'Beschlossen im Nationalrat',
        amendedIn: ['ausschuss'],
      },
    })
    expect(lineTexts(row(d, 'parlament'))).toEqual([['im Ausschuss', 'Text geändert'], ['im Nationalrat beschlossen']])
  })

  it('leaves the Parlament station reached, not unreachable, once the house is done', () => {
    for (const text of ['abgelehnt', 'Zurückgezogen', 'Beschlossen im Nationalrat']) {
      expect(row(at('5', text, { gpEnded: true }), 'parlament').state).toBe('done')
    }
  })

  it('keeps the Kundmachung ahead of a Beschluss, and takes it off the other two', () => {
    /* A Beschluss outlives its period: the Kundmachung follows it, so the row
       stays open even after the GP ended. A rejected or withdrawn Vorlage will
       not be promulgated whatever the calendar says. */
    const decided = at('5', 'Beschlossen im Nationalrat', { gpEnded: true })
    expect(row(decided, 'bgbl').state).toBe('open')
    expect(row(decided, 'bgbl').facts).toEqual(['ausstehend'])
    for (const text of ['in dritter Lesung abgelehnt', 'Zurückgezogen']) {
      expect(row(at('5', text), 'bgbl').state).toBe('never')
      expect(row(at('5', text), 'bgbl').facts).toEqual([])
    }
  })

  it('leaves a Vorlage nobody has decided about where it was', () => {
    expect(procedureStatusDe(at('2', 'Zugewiesen an den Finanzausschuss'))).toBe('Im Parlament')
    expect(procedureStatusDe(at(null, null, { gpEnded: true })))
      .toBe('Ohne Beschluss – Gesetzgebungsperiode beendet')
    expect(stationFacts(row(at('2', 'Zugewiesen'), 'parlament'))).toEqual(['in Behandlung'])
  })

  it('never lets the status record outrank the Bundesgesetzblatt', () => {
    /* What is in the Bundesgesetzblatt was decided — the citation is the end
       of the chain, and no reading of the prose beside it may move the page
       off „Gesetz geworden". */
    const d = draft({
      // A record with a text list that names no change.
      enactment: { ...draft().enactment!, houseStatus: '5', houseStatusText: 'Beschlossen im Nationalrat', amendedIn: [] },
    })
    expect(procedureStatusDe(d)).toBe('Gesetz geworden')
    expect(parliamentOutcome(d)).toBe('unchanged')
  })
})

/**
 * The carry-over: a draft of an ended period whose Vorlage lives in the
 * running one (XXVII/352/ME → 127 d.B./XXVIII. GP). Every statement about
 * the Vorlage is judged by ITS period, the one its link names — the list row
 * says „liegt vor" by that calendar (`stationMap.ts`, `entryView.ts`), and
 * the page read „Ohne Beschluss – Gesetzgebungsperiode beendet" by the
 * draft's until 02.10.2026. Today no page is
 * affected — all 23 carry-overs in XXV–XXVII are kundgemacht — so these
 * cases are the proof.
 */
describe('the Vorlage\'s period, not the draft\'s', () => {
  const row = (d: DraftDetail, id: string) => stations(d).find((s) => s.id === id)!
  /** Draft XXVII (over), Vorlage of the given period's state, undecided. */
  const carried = (rvGpEnded: boolean, over: Partial<NonNullable<DraftDetail['enactment']>> = {}) =>
    draft({
      gpEnded: true,
      enactment: {
        ...draft().enactment!,
        rvCitation: '127 d.B.',
        rvUrl: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/127',
        bgblNumber: null,
        houseStatus: '2',
        houseStatusText: 'Zugewiesen an den Verfassungsausschuss',
        rvGpEnded,
        ...over,
      },
    })

  it('keeps a carried-over Vorlage in parliament while ITS period runs', () => {
    const d = carried(false)
    expect(procedureStatusDe(d)).toBe('Im Parlament')
    expect(parliamentOutcome(d)).toBe('pending')
    expect(row(d, 'parlament')).toMatchObject({ state: 'current' })
    expect(stationFacts(row(d, 'parlament'))).toEqual(['in Behandlung'])
    expect(row(d, 'bgbl')).toMatchObject({ state: 'open', facts: ['ausstehend'] })
  })

  it('keeps the amendment while parliament holds the text, not „GP beendet"', () => {
    const d = carried(false, { amendedIn: ['ausschuss'] })
    expect(procedureStatusDe(d)).toBe('Im Parlament')
    // The committee's step carries its change; a running procedure has no ending line.
    expect(lineTexts(row(d, 'parlament'))).toEqual([['im Ausschuss', 'Text geändert']])
  })

  it('lets it lapse once its own period is over too', () => {
    const d = carried(true)
    expect(procedureStatusDe(d)).toBe('Ohne Beschluss – Gesetzgebungsperiode beendet')
    expect(parliamentOutcome(d)).toBe('lapsed')
    expect(row(d, 'parlament')).toMatchObject({ state: 'never' })
    expect(stationFacts(row(d, 'parlament'))).toEqual(['GP beendet'])
    expect(row(d, 'bgbl')).toMatchObject({ state: 'never', facts: [] })
  })

  it('reads no period off the draft where a Vorlage exists — in either direction', () => {
    /* A draft of the running period cannot have a Vorlage in an ended one;
       the case exists to show which field decides, not because it occurs. */
    const d = draft({
      gpEnded: false,
      enactment: { ...carried(true).enactment!, rvGpEnded: true },
    })
    expect(procedureStatusDe(d)).toBe('Ohne Beschluss – Gesetzgebungsperiode beendet')
  })

  it('keeps the draft\'s period as the boundary where there is no Vorlage', () => {
    // The boundary statement is about the draft.
    const none = draft({ enactment: null, gpEnded: true })
    expect(procedureStatusDe(none)).toBe('Ohne Regierungsvorlage – Gesetzgebungsperiode beendet')
    expect(row(none, 'rv')).toMatchObject({ state: 'never', facts: ['keine – GP beendet'] })
    expect(row(none, 'parlament').state).toBe('never')
    expect(row(none, 'bgbl')).toMatchObject({ state: 'never', facts: [] })
    const running = draft({ enactment: null, gpEnded: false })
    expect(procedureStatusDe(running)).toBe('Bisher keine Regierungsvorlage')
    expect(row(running, 'rv').facts).toEqual(['bisher keine'])
    expect(row(running, 'bgbl')).toMatchObject({ state: 'open', facts: ['ausstehend'] })
  })
})

describe('the third-reading vote on the Parlament row', () => {
  const vote = (infavor: string[], against: string[], passed = true) => ({ infavor, against, passed })
  const withVote = (v: ReturnType<typeof vote> | null, over: Partial<NonNullable<DraftDetail['enactment']>> = {}) =>
    draft({ enactment: { ...draft().enactment!, vote: v, ...over } })
  const row = (d: DraftDetail) => stations(d).find((s) => s.id === 'parlament')!

  it('reads as one phrase, in the bar and in the section alike', () => {
    expect(voteLineDe(vote(['ÖVP', 'SPÖ', 'NEOS'], ['FPÖ', 'GRÜNE'])))
      .toBe('ÖVP, SPÖ und NEOS dafür, FPÖ und GRÜNE dagegen')
    expect(voteLineDe(vote(['ÖVP'], ['FPÖ']))).toBe('ÖVP dafür, FPÖ dagegen')
  })

  /* Never „einstimmig": parliament counts the show of hands per Klub, so a
     club is what we can report — a single deputy is invisible to it. */
  it('says „alle Klubs dafür" where nobody was against', () => {
    expect(voteLineDe(vote(['ÖVP', 'SPÖ', 'NEOS', 'FPÖ', 'GRÜNE'], []))).toBe('alle Klubs dafür')
    expect(voteLineDe(vote([], ['ÖVP', 'SPÖ']))).toBe('alle Klubs dagegen')
  })

  /* The record's own word, where it keeps „Einstimmig" instead of a club
     list (XXVI/I/620, `parseVote`, 05.12.2026): quoted, not derived. */
  it('says „einstimmig" where the record says „Einstimmig"', () => {
    expect(voteLineDe({ einstimmig: true })).toBe('einstimmig')
    const d = draft({ enactment: { ...draft().enactment!, vote: { einstimmig: true, passed: true }, amendedIn: [] } })
    expect(lineTexts(row(d))).toEqual([['im Nationalrat unverändert beschlossen', 'einstimmig']])
  })

  /* „OF" stands in no Nationalrat vote record of GP XXII–XXVIII (05.12.2026);
     the wording for the chamber is the maintainer's. */
  it('names the members without a Klub by the chamber’s word, beside „alle Klubs"', () => {
    expect(voteLineDe({ infavor: ['ÖVP', 'GRÜNE'], against: ['SPÖ'], withoutKlub: 'against' })).toBe('ÖVP und GRÜNE dafür, SPÖ und Abgeordnete ohne Klub dagegen')
    expect(voteLineDe({ infavor: ['ÖVP', 'SPÖ'], against: [], withoutKlub: 'infavor' }, 'Mitglieder')).toBe('alle Klubs und Mitglieder ohne Klub dafür')
    expect(voteLineDe({ infavor: ['ÖVP', 'SPÖ'], against: [], withoutKlub: 'against' }, 'Mitglieder')).toBe('ÖVP und SPÖ dafür, Mitglieder ohne Klub dagegen')
  })

  it('claims nothing where upstream kept no club list, and nothing before the vote', () => {
    expect(voteLineDe(null)).toBeNull()
    expect(voteLineDe(vote([], []))).toBeNull()
    expect(stationFacts(row(withVote(null, { amendedIn: [] })))).toEqual(['im Nationalrat unverändert beschlossen'])
  })

  it('stands on the Nationalrat’s line, after the change the committee made on its own', () => {
    const d = withVote(vote(['ÖVP', 'GRÜNE'], ['SPÖ']), {
      bgblNumber: null,
      houseStatus: '5',
      houseStatusText: 'Beschlossen im Nationalrat',
      amendedIn: ['ausschuss'],
    })
    expect(lineTexts(row(d))).toEqual([['im Ausschuss', 'Text geändert'], ['im Nationalrat beschlossen', 'ÖVP und GRÜNE dafür, SPÖ dagegen']])
  })

  it('states it on a rejected Vorlage too — who was for it is the finding there', () => {
    const d = withVote(vote(['ÖVP', 'GRÜNE'], ['SPÖ', 'FPÖ', 'NEOS'], false), {
      bgblNumber: null,
      houseStatus: '5',
      houseStatusText: 'in dritter Lesung abgelehnt',
    })
    expect(stationFacts(row(d))).toEqual(['abgelehnt', 'ÖVP und GRÜNE dafür, SPÖ, FPÖ und NEOS dagegen'])
  })

  it('says nothing at all where there is no Vorlage to vote on', () => {
    expect(row(draft({ enactment: null })).facts).toEqual([])
  })
})

describe('regulationStations — the Verordnung path', () => {
  const ended = { startedAt: '2026-01-05', deadline: '2026-02-16', active: false }
  const outcome = (o: Partial<BgblOutcome>): BgblOutcome =>
    ({ state: 'unbekannt', nummer: null, datum: null, url: null, days: null, ...o })
  const last = (o: BgblOutcome | null, r = ended) => regulationStations(r, o)[2]!

  it('draws three stations, Entwurf · Begutachtung · Kundgemacht (BGBl. II)', () => {
    const list = regulationStations(ended, null)
    expect(list.map((s) => s.name)).toEqual(['Entwurf', 'Begutachtung', 'Bundesgesetzblatt'])
    expect(stationFacts(list[0]!)).toEqual(['05.01.2026'])
    expect(stationFacts(list[1]!)).toEqual(['05.01.–16.02.2026', 'Volle Frist: 6 Wochen'])
  })

  it('marks the Begutachtung while the Frist runs, and the Kundmachung is simply ahead', () => {
    const running = { ...ended, active: true }
    const list = regulationStations(running, outcome({ state: 'begutachtung' }))
    expect(list[1]!.state).toBe('current')
    expect(stationFacts(list[1]!)).toEqual(['05.01.–16.02.2026', 'Volle Frist: 6 Wochen'])
    expect(list[2]).toMatchObject({ state: 'open', facts: ['ausstehend'] })
  })

  it('reports the Kundmachung with its date and its distance to the Fristende', () => {
    const row = last(outcome({
      state: 'kundgemacht',
      nummer: 'BGBl. II Nr. 50/2026',
      datum: '2026-03-20',
      url: 'https://www.ris.bka.gv.at/eli/bgbl/II/2026/50',
      days: 32,
    }))
    expect(row.state).toBe('done')
    expect(row).toMatchObject({ day: '20.03.2026', facts: ['BGBl. II Nr. 50/2026', '32 Tage nach Fristende'] })
    // The record is linked from „Im Bundesgesetzblatt", the section the
    // row leads to (21.10.2026) — not from the row.
    expect(row.source).toBeUndefined()
  })

  it('says it takes time inside the usual span, and claims no finding', () => {
    const row = last(outcome({ state: 'ausstehend' }))
    expect(row.state).toBe('current')
    expect(row.facts[0]).toBe('bisher keine Kundmachung')
    expect(row.source).toBeUndefined()
  })

  it('says „not found" only with the search named and the way to check beside it', () => {
    const row = last(outcome({ state: 'keine' }))
    expect(row.facts).toEqual(['keine Kundmachung gefunden'])
    expect(row.source?.lead).toMatch(/unsere Suche/)
    expect(row.source?.href).toBe('https://www.ris.bka.gv.at/Bgbl-Auth/')
  })

  it('says nothing while the outcome is undetermined — null is not „nicht kundgemacht"', () => {
    for (const o of [null, outcome({ state: 'unbekannt' })]) {
      expect(last(o)).toMatchObject({ state: 'open', facts: [] })
    }
  })
})

describe('risStations — a Gesetzesentwurf that only RIS lists (27.12.2026)', () => {
  const ended = { kind: 'gesetz', startedAt: '2026-01-05', deadline: '2026-02-16', active: false } as const

  it('has a Ministerialentwurf\'s stations while the Frist runs, all three after it ahead', () => {
    const list = risStations({ ...ended, active: true }, null)
    const me = stations(draft({ active: true, gpEnded: false, enactment: null }))
    expect(list.map((s) => [s.id, s.name, s.state])).toEqual(me.map((s) => [s.id, s.name, s.state]))
    expect(stationFacts(list[1]!)).toEqual(['05.01.–16.02.2026', 'Volle Frist: 6 Wochen'])
    // „ausstehend" once, at the next station, as on a Ministerialentwurf's bar.
    const said = (l: typeof list) => railSpeech(l).slice(2).map(({ silent, lines }) => ({ silent, lines }))
    expect(said(list)).toEqual(said(me))
    expect(said(list)[0]!.lines).toEqual([{ day: null, facts: ['ausstehend'] }])
  })

  it('says once that the way is not in the monitor when the Frist is over, and neither „ausstehend" nor „nicht erreicht"', () => {
    const list = risStations(ended, null)
    expect(list.map((s) => s.state)).toEqual(['done', 'done', 'open', 'open', 'open'])
    const speech = railSpeech(list)
    expect(speech[2]).toMatchObject({ silent: false, lines: [{ day: null, facts: ['Nicht im Monitor'] }], announce: null })
    expect(speech.slice(3)).toEqual([{ silent: true, lines: [], announce: 'unbekannt' }, { silent: true, lines: [], announce: 'unbekannt' }])
  })

  it('has the Verordnung\'s three for a Verordnung, and none for an untyped record', () => {
    expect(risStations({ ...ended, kind: 'verordnung' }, null)).toEqual(regulationStations(ended, null))
    expect(risStations({ ...ended, kind: 'unbestimmt' }, null)).toEqual([])
  })
})

describe('landStations — a Land\'s draft', () => {
  const land = (o: Partial<LandConsultation> = {}) =>
    ({ land: 'sbg', kind: 'gesetz', active: false, startedAt: '2026-01-05', deadline: '2026-02-16', ...o }) as const
  const stage = (o: Partial<LandStage>): LandStage =>
    ({ station: 'rv', label: '', detail: null, date: null, ...o })
  const names = (l: ReturnType<typeof landStations>) => l.map((s) => s.name)
  const FIVE = ['Entwurf', 'Begutachtung', 'Regierungsvorlage', 'Landtag', 'Landesgesetzblatt']
  /** The Landesgesetzblatt's row, of a Gesetz or a Verordnung. */
  const lgblRow = (o: Partial<LandConsultation>, record: LandRailRecord = {}) => landStations(land(o), record).at(-1)!

  it('draws all five stations of a Gesetz the monitor does not follow, and each it does not have says so (30.12.2026)', () => {
    const list = landStations(land())
    expect(names(list)).toEqual(FIVE)
    expect(stationFacts(list[1]!)).toEqual(['05.01.–16.02.2026', 'Frist 6 Wochen'])
    expect(list.slice(2).map((s) => [s.state, s.facts, s.source?.label])).toEqual([
      ['unknown', ['Nicht im Monitor'], 'beim Landtag nachsehen'],
      ['unknown', ['Nicht im Monitor'], undefined],
      ['unknown', ['Nicht im Monitor'], 'im RIS nachsehen'],
    ])
    expect(list[2]!.source?.href).toBe('https://www.salzburg.gv.at/pol/landtag/parlamentarische-materialien')
    expect(list[4]!.source?.href).toBe('https://www.ris.bka.gv.at/Ergebnis.wxe?Abfrage=LgblAuth&Bundesland=Salzburg')
    expect(landStatusDe(land())).toBe('Begutachtung beendet')
    // The mark stays on the last station known, and the way past it is drawn as unknown.
    expect(spineMarks(list).map((m) => [m.dot, m.segment])).toEqual([['reached', 'walked'], ['marked', 'unknown'], ['hollow', 'unknown'], ['hollow', 'unknown'], ['hollow', null]])
    expect(railSpeech(list).slice(2).map((r) => [r.lines.length, r.announce])).toEqual([[1, null], [1, null], [1, null]])
  })

  it('draws three of a Verordnung, which passes no Landtag', () => {
    const list = landStations(land({ kind: 'verordnung' }))
    expect(names(list)).toEqual(['Entwurf', 'Begutachtung', 'Landesgesetzblatt'])
    expect(list[2]).toMatchObject({ state: 'open', facts: ['Nicht im Monitor'] })
    expect(names(landStations(land({ kind: 'verordnung', stage: stage({ station: 'bgbl', via: 'suche', detail: 'LGBl. Nr. 1/2026' }) })))).toHaveLength(3)
  })

  it('shows what the search for the Landesgesetzblatt found out behind a Landtag the monitor does not read', () => {
    expect(lgblRow({ lgblSearch: 'nicht-gefunden' })).toMatchObject({ state: 'unknown', facts: ['keine Kundmachung gefunden'], source: { lead: 'unsere Suche findet nicht jede –', label: 'im RIS nachsehen' } })
    expect(railSpeech(landStations(land({ lgblSearch: 'nicht-gefunden' })))[4]).toMatchObject({ silent: false, lines: [{ facts: ['keine Kundmachung gefunden'] }] })
    expect(lgblRow({ stage: 'unknown' })).toMatchObject({ state: 'unknown', facts: ['Stand: gerade nicht abrufbar'] })
  })

  it('draws the way to a Landesgesetzblatt the monitor found: the Landtag passed it, and the Vorlage where RIS names it', () => {
    const found = stage({ station: 'bgbl', detail: 'LGBl. Nr. 92/2013', date: '2013-12-18', via: 'suche', older: true })
    const way = (enacted?: LandEnacted) => landStations(land({ stage: found, startedAt: '2013-05-06', deadline: '2013-06-14' }), { enacted }).slice(2).map((s) => [s.name, s.state, ...stationFacts(s)])
    const enacted: LandEnacted = { from: 'ris', by: 'landtag', decidedAt: '2013-11-06', route: null }
    expect(way(enacted)).toEqual([
      ['Regierungsvorlage', 'unknown', 'Nicht im Monitor'],
      ['Landtag', 'done', '06.11.2013', 'beschlossen'],
      ['Landesgesetzblatt', 'done', '18.12.2013', 'LGBl. Nr. 92/2013'],
    ])
    expect(way({ ...enacted, route: { kind: 'vorlage', number: '143', url: null } })[0]).toEqual(['Regierungsvorlage', 'done', 'Nr. 143'])
    expect(way({ ...enacted, route: { kind: 'antrag', number: '143', url: null } })[0]).toEqual(['Initiativantrag', 'done', 'Nr. 143'])
    // An authentic one whose route RIS does not name is the monitor's gap too: the Landtag's register has it.
    expect(landStations(land({ stage: { ...found, detail: 'LGBl. Nr. 30/2026', older: undefined } }), { enacted })[2]!.facts).toEqual(['Nicht im Monitor'])
    // RIS did not answer for it.
    expect(way()).toMatchObject([['Regierungsvorlage', 'unknown', 'Gerade nicht abrufbar'], ['Landtag', 'done', 'beschlossen'], ['Landesgesetzblatt', 'done', '18.12.2013', 'LGBl. Nr. 92/2013']])
  })

  it('says at the Vorlage and at the Landtag why the monitor\'s own join found none, by the lead word of its section', () => {
    const rows = (kind: LandChainGap['kind'], text: string) => landStations(land({ land: 'stmk', lgblSearch: 'nicht-gefunden' }), { chainGap: { station: 'rv', kind, text } }).slice(2, 4).map((s) => s.facts)
    expect(rows('notFound', 'Keine gefunden. Der Monitor sucht …')).toEqual([['keine gefunden'], ['ohne Regierungsvorlage nicht gesucht']])
    expect(rows('ambiguous', 'Nicht lesbar: Zu diesem Entwurf passen 2 …')).toEqual([['Nicht lesbar'], ['Nicht lesbar']])
    expect(rows('unavailable', 'Gerade nicht abrufbar: die Regierungsvorlagen …')).toEqual([['Gerade nicht abrufbar'], ['Gerade nicht abrufbar']])
    expect(rows('notSearched', 'Nicht im Monitor: die Regierungsvorlage …')).toEqual([['Nicht im Monitor'], ['Nicht im Monitor']])
  })

  it('looks for the Landesgesetzblatt in the collection of RIS it would stand in', () => {
    const at = (o: Partial<LandConsultation>) => new URL(lgblRow(o).source!.href).searchParams.get('Abfrage')
    expect([at({ startedAt: '2013-05-06', deadline: '2013-06-14' }), at({ startedAt: '2014-10-01', deadline: '2014-11-12' }), at({ land: 'stmk', startedAt: '2013-10-01', deadline: '2013-11-12' })]).toEqual(['Lgbl', 'LgblAuth', 'LgblAuth'])
    expect(lgblRow({ land: 'ooe' }).source?.href).toMatch(/Bundesland=Ober%C3%B6sterreich$/)
    // One named beside the link: the collection that holds it, whenever the draft was.
    const refuted = { lgblSearch: 'widerlegt', startedAt: '2014-05-06', deadline: '2014-06-14' } as const
    expect([at({ ...refuted, lgblRefuted: 'LGBl. Nr. 12/2015' }), at({ ...refuted, lgblRefuted: 'LGBl. Nr. 80/2014' })]).toEqual(['LgblAuth', 'Lgbl'])
  })

  it('looks for the Vorlage in the Landtag\'s register, and offers no link where the Landtag keeps none', () => {
    const at = (code: LandConsultation['land']) => landStations(land({ land: code }))[2]!.source?.href
    expect(at('stmk')).toBe('https://pallast2.stmk.gv.at/pallast-p/pub/documents')
    expect(at('ktn')).toBeUndefined()
  })

  it('says why a draft without a date is not searched, and not where the date stands elsewhere', () => {
    const lead = (o: Partial<LandConsultation>) => lgblRow({ startedAt: null, deadline: null, ...o }).source?.lead
    expect(lead({})).toBe('das Land nennt kein Datum, und unsere Suche braucht eines –')
    expect([lead({ fristUnknown: 'outOfScope' }), lead({ fristGap: 'outOfScope' }), lead({ placedAt: '2026-03-01' }), lead({ startedAt: '2026-01-05' })]).toEqual([null, null, null, null])
    for (const fristGap of ['letterUnread', 'noLetter'] as const) expect(lead({ land: 'stmk', placedAt: '2013-02-07', fristGap })).toBe('ohne Beginn und Frist sucht der Monitor es nicht –')
  })

  it('leads a miss to the Land\'s remark where the draft has one, and only a miss', () => {
    const row = (o: Partial<LandConsultation>) => lgblRow({ kind: 'verordnung', ...o }, { noteHref: '#begutachtung' })
    expect(row({ lgblSearch: 'nicht-gefunden' })).toMatchObject({ state: 'current', facts: ['keine Kundmachung gefunden'], followUp: { links: [{ href: '#begutachtung', label: 'Hinweis des Landes zum Entwurf →' }] } })
    expect(row({ lgblSearch: 'nicht-gefunden' }).source).toBeUndefined()
    expect(row({ stage: stage({ station: 'bgbl', via: 'suche', detail: 'LGBl. Nr. 1/2026' }) }).followUp).toBeUndefined()
    expect(lgblRow({ lgblSearch: 'nicht-gefunden' }).source?.label).toBe('im RIS nachsehen')
  })

  it('keeps what follows plainly ahead while the Frist runs, without a link, with the Land\'s record and without', () => {
    for (const o of [{}, { stage: null }, { kind: 'verordnung' }] as const) {
      const list = landStations(land({ active: true, ...o }))
      expect(list[1]!.state).toBe('current')
      expect(list[2]).toMatchObject({ state: 'open', facts: ['ausstehend'] })
      expect(list[2]!.source).toBeUndefined()
      expect(railSpeech(list).slice(3).every((r) => r.silent && r.announce === 'ausstehend')).toBe(true)
    }
    expect(landStatusDe(land({ active: true }))).toBe('In Begutachtung')
  })

  it('says a find the texts refuted is no find, and names it', () => {
    const row = lgblRow({ lgblSearch: 'widerlegt', lgblRefuted: 'LGBl. Nr. 30/2026' })
    expect(row).toMatchObject({ state: 'unknown', facts: ['keine Kundmachung gefunden'] })
    expect(row.source?.lead).toBe('LGBl. Nr. 30/2026 hat einen ähnlichen Titel, seine Regierungsvorlage aber einen anderen Text –')
    // From before RIS links a Vorlage, its own text was held against the draft.
    expect(lgblRow({ lgblSearch: 'widerlegt', lgblRefuted: 'LGBl. Nr. 30/2012' }).source?.lead).toBe('LGBl. Nr. 30/2012 hat einen ähnlichen Titel, aber einen anderen Text –')
    expect(landStatusDe(land({ lgblSearch: 'widerlegt' }))).toBe('Begutachtung beendet')
  })

  it('says an unreadable record is unreadable, not unfollowed', () => {
    expect(landStations(land({ stage: 'unknown' })).slice(2).map((s) => s.facts)).toEqual([['Gerade nicht abrufbar'], ['Gerade nicht abrufbar'], ['Stand: gerade nicht abrufbar']])
    expect(lgblRow({ kind: 'verordnung', stage: 'unknown' }).facts).toEqual(['Stand: gerade nicht abrufbar'])
  })

  it('leaves a lost Frist blank rather than „keine Frist angegeben"', () => {
    expect(landStations(land({ deadline: null }))[1]!.facts).toEqual([])
  })

  it('counts the published Stellungnahmen, and says nothing where none are published', () => {
    expect(landStations(land(), { statementCount: 10 })[1]!.facts.at(-1)).toBe('10 Stellungnahmen veröffentlicht')
    expect(landStations(land(), { statementCount: 1 })[1]!.facts.at(-1)).toBe('1 Stellungnahme veröffentlicht')
    expect(landStations(land(), { statementCount: 0 })[1]!.facts.at(-1)).toBe('keine Stellungnahmen veröffentlicht')
    expect(landStations(land({ active: true }), { statementCount: 0 })[1]!.facts.at(-1)).toBe('noch keine Stellungnahmen veröffentlicht')
    // The length alone: the Regelfall is the Bund's, no Land's (29.11.2026).
    expect(stationFacts(landStations(land())[1]!)).toEqual(['05.01.–16.02.2026', 'Frist 6 Wochen'])
  })

  it('draws five rows from the Landtag\'s record, and „bisher keine" where no Vorlage came', () => {
    const list = landStations(land({ land: 'ooe', stage: null }))
    expect(names(list)).toEqual(['Entwurf', 'Begutachtung', 'Regierungsvorlage', 'Landtag', 'Landesgesetzblatt'])
    expect(list[2]).toMatchObject({ state: 'current', facts: ['bisher keine'] })
    expect(list[3]!.state).toBe('open')
    expect(landStatusDe(land({ stage: null }))).toBe('Bisher keine Regierungsvorlage')
  })

  it('after a station of its own join (Kärnten), says what it did not find — never „ausständig" or „in Behandlung"', () => {
    const decided = stage({ station: 'parlament', label: 'Im Landtag beschlossen', date: '2021-11-25', joined: true })
    const list = landStations(land({ land: 'ktn', stage: decided }))
    expect(list[4]).toMatchObject({ state: 'current', facts: ['keine Kundmachung gefunden'] })
    expect(list[4]!.source).toMatchObject({ lead: 'unsere Suche findet nicht jede –', label: 'im RIS nachsehen' })
    expect(list[4]!.source?.href).toMatch(/Bundesland=K%C3%A4rnten$/)
    expect(landStatusDe(land({ stage: decided }))).toBe('Im Landtag beschlossen')
    // Begun before the first Landesgesetzblatt the monitor searches: not searched, so no miss.
    const early = landStations(land({ land: 'stmk', stage: decided, lgblSearch: 'vor-ris' }))[4]!
    expect(early).toMatchObject({ state: 'current', facts: ['Nicht im Monitor'], source: { lead: null, label: 'im RIS nachsehen' } })

    const tabled = stage({ station: 'rv', detail: 'beschlossen am 17.06.2024', date: '2024-06-17', joined: true })
    const rows = landStations(land({ land: 'ktn', stage: tabled }))
    expect(rows[3]).toMatchObject({ state: 'current', facts: ['kein Beschluss gefunden'] })
    expect(rows[4]).toMatchObject({ state: 'open', facts: [] })
    expect(landStatusDe(land({ stage: tabled }))).toBe('Regierungsvorlage beschlossen')
  })

  it('draws Vorarlberg\'s way without the days its pages do not give: the Vorlage by its number, the Beschluss as such (26.12.2026)', () => {
    const steps = [
      { date: null, label: 'Regierungsvorlage, Nr. 143/2026', documentName: { label: 'Regierungsvorlage, Nr. 143/2026', number: 'Nr. 143/2026' }, url: 'https://vorarlberg.at/rv', station: 'rv' as const },
      { date: null, label: 'Gesetzesbeschluss, Nr. 143/2026', url: 'https://vorarlberg.at/gb', station: 'parlament' as const },
    ]
    const list = landStations(land({ land: 'vbg', stage: stage({ station: 'parlament', label: 'Im Landtag beschlossen' }) }), { steps })
    expect(list[2]).toMatchObject({ state: 'done', facts: ['Nr. 143/2026'] })
    expect(list[3]).toMatchObject({ facts: ['beschlossen'] })
  })

  it('names both laws of one draft, without a day that would be the first one\'s alone', () => {
    const lgbl = (nr: string, date: string) => stage({ station: 'bgbl', label: 'Kundgemacht', detail: `LGBl. Nr. ${nr}`, date })
    const steps = [{ date: '2025-07-03', label: 'Gesetzesbeschluss, Nr. 93/2025', url: 'https://vorarlberg.at/gb', station: 'parlament' as const }]
    const furtherLaws = [{ title: 'Gesetz', url: 'https://vorarlberg.at/2', vorlage: '108/2025', stage: lgbl('73/2025', '2025-12-04') }]
    const list = landStations(land({ land: 'vbg', stage: lgbl('44/2025', '2025-09-04'), furtherLaws }), { steps })
    expect(list[4]!.facts).toEqual(['LGBl. Nr. 44/2025 und Nr. 73/2025'])
    // The Landtag's day is the first law's own row.
    expect(list[3]).toMatchObject({ day: '03.07.2025', facts: ['beschlossen'] })
  })

  /* What the row has no room beside the first law's number for stands on a
   * line of its own, where the first law stands (26.12.2026). */
  it.each<[string, Partial<LandConsultation>, Partial<LandLawOfDraft>, string, string[][]]>([
    ['nothing came of the first yet, the second is kundgemacht', { stage: null }, {}, 'rv', [['bisher keine'], ['ein weiteres Gesetz: LGBl. Nr. 73/2025']]],
    ['the first is in the Landtag, the second not kundgemacht', { stage: stage({ station: 'rv', label: 'Im Landtag', detail: 'Nr. 9/2025' }) }, { stage: null }, 'parlament', [['in Behandlung'], ['ein weiteres Gesetz aus dem Entwurf ist noch nicht kundgemacht']]],
    ['the first is kundgemacht, the second is not', {}, { stage: null }, 'bgbl', [['04.09.2025', 'LGBl. Nr. 44/2025'], ['ein weiteres Gesetz aus dem Entwurf ist noch nicht kundgemacht']]],
    ['nobody can say where the second is', {}, { stage: 'unknown' }, 'bgbl', [['04.09.2025', 'LGBl. Nr. 44/2025'], ['ein weiteres Gesetz aus dem Entwurf']]],
    ['RIS did not answer for the second', {}, { stage: stage({ station: 'parlament' }), lgblSearch: 'nicht-abrufbar' }, 'bgbl', [['04.09.2025', 'LGBl. Nr. 44/2025'], ['ein weiteres Gesetz aus dem Entwurf']]],
    ['nobody can say where the first is', { stage: 'unknown' }, {}, 'begutachtung', [['05.01.–16.02.2026', 'Frist 6 Wochen'], ['ein weiteres Gesetz: LGBl. Nr. 73/2025']]],
  ])('names a further law of the draft at the row the first stands at: %s', (_, first, second, at, lines) => {
    const lgbl = (nr: string, date: string) => stage({ station: 'bgbl', label: 'Kundgemacht', detail: `LGBl. Nr. ${nr}`, date })
    const list = landStations(land({ land: 'vbg', stage: lgbl('44/2025', '2025-09-04'), furtherLaws: [{ title: 'Gesetz', url: 'https://vorarlberg.at/2', vorlage: null, stage: lgbl('73/2025', '2025-12-04'), ...second }], ...first }))
    expect(lineTexts(list.find((s) => s.id === at)!)).toEqual(lines)
    expect(list.filter((s) => stationFacts(s).some((f) => f.startsWith('ein weiteres Gesetz')))).toHaveLength(1)
  })

  it('keeps the steps a page has where nobody can say what became of the draft, and says whose gap it is', () => {
    const rv = { date: null, label: 'Regierungsvorlage, Nr. 7/2026', documentName: { label: 'Regierungsvorlage, Nr. 7/2026', number: 'Nr. 7/2026' }, url: 'https://vorarlberg.at/rv', station: 'rv' as const }
    const beschluss = { date: null, label: 'Gesetzesbeschluss, Nr. 7/2026', url: 'https://vorarlberg.at/gb', station: 'parlament' as const }
    const list = landStations(land({ land: 'vbg', stage: 'unknown', stageGap: 'noLaw' }), { steps: [rv, beschluss] })
    expect(list.map((s) => [s.id, s.state, stationFacts(s)])).toEqual([
      ['entwurf', 'done', ['05.01.2026']],
      ['begutachtung', 'done', ['05.01.–16.02.2026', 'Frist 6 Wochen']],
      ['rv', 'done', ['Nr. 7/2026']],
      ['parlament', 'done', ['beschlossen']],
      ['bgbl', 'current', ['Stand: nicht veröffentlicht']],
    ])
    // Past the row that says it, nothing is „ausstehend".
    const vorlageAlone = landStations(land({ land: 'vbg', stage: 'unknown', stageGap: 'unreadable' }), { steps: [rv] })
    expect(vorlageAlone[3]).toMatchObject({ state: 'current', facts: ['Stand: nicht lesbar'] })
    expect(railSpeech(vorlageAlone)[4]).toEqual({ silent: true, lines: [], announce: 'unbekannt' })
    expect(landStatusDe(land({ stage: 'unknown', stageGap: 'noLaw' }))).toBe('Begutachtung beendet')
  })

  it('claims no missing Kundmachung after a Beschluss while RIS does not answer (Vorarlberg)', () => {
    const decided = land({ land: 'vbg', stage: stage({ station: 'parlament', label: 'Im Landtag beschlossen' }), lgblSearch: 'nicht-abrufbar' })
    expect(landStations(decided)[4]).toMatchObject({ state: 'current', facts: ['Stand: gerade nicht abrufbar'], source: { label: 'im RIS nachsehen' } })
    expect(landStatusDe(decided)).toBe('Im Landtag beschlossen')
    expect(landStatusDe({ ...decided, lgblSearch: undefined })).toBe('Beschlossen – Kundmachung ausständig')
  })

  it('says why the join found no Beschluss: a search that did not answer, or several, is no miss (Steiermark, 17.12.2026)', () => {
    const vorlage = stage({ station: 'rv', label: 'Regierungsvorlage', detail: 'EZ 1409/1', date: '2026-05-21', joined: true })
    const at = (chainGap: LandRailRecord['chainGap']) => landStations(land({ land: 'stmk', stage: vorlage }), { chainGap })[3]!.facts
    expect(at({ station: 'parlament', kind: 'unavailable', text: 'Gerade nicht abrufbar: …' })).toEqual(['Beschluss: gerade nicht abrufbar'])
    expect(at({ station: 'parlament', kind: 'ambiguous', text: 'Nicht lesbar: …' })).toEqual(['mehrere Beschlüsse, keiner zugeordnet'])
    expect(at({ station: 'parlament', kind: 'notFound', text: 'Keiner gefunden. …' })).toEqual(['kein Beschluss gefunden'])
    expect(at(null)).toEqual(['kein Beschluss gefunden'])
  })

  it('says the Landesgesetzblatt could not be read after a Beschluss the join found, not that none was found (Steiermark, 17.12.2026)', () => {
    const decided = stage({ station: 'parlament', label: 'Im Landtag beschlossen', date: '2026-07-07', joined: true })
    const row = landStations(land({ land: 'stmk', stage: decided, lgblSearch: 'nicht-abrufbar' }))[4]!
    expect(row).toMatchObject({ state: 'current', facts: ['Stand: gerade nicht abrufbar'], source: { lead: null, label: 'im RIS nachsehen' } })
  })

  it('announces „unbekannt" past the row where its own join stopped: not found is not „ausstehend"', () => {
    const tabled = stage({ station: 'rv', detail: 'beschlossen am 17.06.2024', date: '2024-06-17', joined: true })
    const speech = railSpeech(landStations(land({ land: 'ktn', stage: tabled })))
    // Until 17.12.2026 the Landesgesetzblatt row, empty on the screen, announced
    // „ausstehend"; until 28.12.2026 nothing, while the list's row said „Unbekannt".
    expect(speech[4]).toEqual({ silent: true, lines: [], announce: 'unbekannt' })
    expect(speech[3]!.lines).toEqual([{ day: null, facts: ['kein Beschluss gefunden'] }])
    // A procedure the Land records itself still says what is ahead.
    const ooe = railSpeech(landStations(land({ land: 'ooe', stage: stage({ station: 'rv', date: '2026-09-28' }) })))
    expect(ooe[4]!.announce).toBe('ausstehend')
  })

  it('puts the text in the Landtag once the Vorlage came, and says how it stood to the Frist', () => {
    const s = stage({ station: 'rv', detail: 'eingelangt am 28.09.2026', date: '2026-09-28' })
    const list = landStations(land({ land: 'ooe', stage: s, startedAt: '2026-06-11', deadline: '2026-07-27' }))
    expect(list[2]).toMatchObject({ state: 'done', day: '28.09.2026', facts: ['2 Monate nach Fristende'] })
    expect(list[3]).toMatchObject({ state: 'current', facts: ['in Behandlung'] })
    expect(list[4]!.state).toBe('open')
    expect(landStatusDe(land({ stage: s }))).toBe('Im Landtag')
  })

  it('ends at the Landtag that voted the Vorlage down, and what lies behind it was not reached (Burgenland)', () => {
    const refused = land({ land: 'bgld', stage: stage({ station: 'rv', label: 'Im Landtag abgelehnt', date: '2026-07-03', refused: true }) })
    const steps = [{ date: '2026-05-20', label: 'Regierungsvorlage, Zahl 2100-0100, eingebracht', documentName: { label: 'Regierungsvorlage, Zahl 2100-0100', number: 'Zahl 2100-0100' }, url: null, station: 'rv' as const }]
    const list = landStations(refused, { steps })
    expect(list[2]!.day).toBe('20.05.2026')
    expect(list[3]).toMatchObject({ state: 'current', day: '03.07.2026', facts: ['abgelehnt'] })
    // The Landtag's record proves it: not „unbekannt" (until 29.12.2026), which is the word for what was not found.
    expect(list[3]!.joinEnd).toBeUndefined()
    expect(list[4]).toMatchObject({ id: 'bgbl', state: 'never', facts: [] })
    expect(railSpeech(list)[4]).toEqual({ silent: false, lines: [], announce: 'nicht erreicht' })
    expect(spineMarks(list).slice(3).map((m) => [m.dot, m.segment])).toEqual([['marked', 'pale'], ['hollow', null]])
    expect(landStatusDe(refused)).toBe('Im Landtag abgelehnt')
    // Without the record's steps the Vorlage's day is not known; the Beschluss's is not it.
    expect(landStations(refused)[2]!.facts).toEqual([])
  })

  it('waits for the Kundmachung after the Beschluss', () => {
    const s = stage({ station: 'parlament', detail: 'einstimmig', date: '2026-07-03' })
    const list = landStations(land({ land: 'ooe', stage: s }))
    // Without the record, the rows before the furthest have no date.
    expect(list[2]).toMatchObject({ state: 'done', facts: [] })
    expect(list[3]).toMatchObject({ state: 'done', day: '03.07.2026', facts: ['einstimmig beschlossen'] })
    expect(list[4]).toMatchObject({ state: 'current', facts: ['bisher keine Kundmachung'] })
    expect(landStatusDe(land({ stage: s }))).toBe('Beschlossen – Kundmachung ausständig')
  })

  it('dates every reached row from its own step, and names a Vorlage before the Fristende', () => {
    const s = stage({ station: 'bgbl', detail: 'LGBl. Nr. 57/2026', date: '2026-07-30' })
    const steps = [
      { label: 'Einlangen Regierungsvorlage Beilage 1390/2026', documentName: { label: 'Regierungsvorlage, Beilage 1390/2026', number: 'Beilage 1390/2026', citable: true as const }, date: '2026-06-08', url: null, station: 'rv' as const },
      { label: 'Antrag angenommen - mehrstimmig', date: '2026-07-09', url: null, station: 'parlament' as const },
      { label: 'Kundmachung im Landesgesetzblatt LGBI. Nr. 57/2026', date: '2026-07-30', url: null, station: 'bgbl' as const },
    ]
    const list = landStations(land({ land: 'ooe', stage: s, startedAt: '2026-05-20', deadline: '2026-06-18' }), { steps })
    expect(list[2]).toMatchObject({ day: '08.06.2026', facts: ['noch vor Fristende'] })
    expect(list[3]).toMatchObject({ day: '09.07.2026', facts: ['beschlossen'] })
    expect(list[4]).toMatchObject({ day: '30.07.2026', facts: ['LGBl. Nr. 57/2026'] })
    // How the plenary voted, where the record's words open with it; the whole vote stands under „Im Landtag".
    const landtag = (vote: string) => landStations(land({ land: 'ooe', stage: s }), { steps, vote })[3]!.facts
    expect(landtag('mehrstimmig (ÖVP, FPÖ, SPÖ, MFG und NEOS dafür; Grüne dagegen)')).toEqual(['mehrstimmig beschlossen'])
    expect(landtag('Einstimmig angenommen')).toEqual(['einstimmig beschlossen'])
    expect(landtag('Hinsichtlich Artikel 1 mehrheitlich (mit den Stimmen von FPÖ und ÖVP)')).toEqual(['beschlossen'])
  })

  it('ends on the Landesgesetzblatt', () => {
    const s = stage({ station: 'bgbl', detail: 'LGBl. Nr. 57/2026', date: '2026-07-30' })
    const list = landStations(land({ land: 'ooe', stage: s }))
    expect(list.every((r) => r.state === 'done')).toBe(true)
    expect(list[4]).toMatchObject({ day: '30.07.2026', facts: ['LGBl. Nr. 57/2026'] })
    expect(landStatusDe(land({ stage: s }))).toBe('Gesetz geworden')
  })

  it('offers no comparison on any row the page has none for', () => {
    expect(landStations(land({ stage: null })).every((r) => r.comparison === null)).toBe(true)
  })

  it('links the rows to the comparisons the page shows: the Vorlage\'s step and the committee\'s', () => {
    const s = stage({ station: 'bgbl', detail: 'LGBl. Nr. 95/2024', date: '2024-11-14' })
    const list = landStations(land({ land: 'ooe', stage: s }), { comparisons: [['entwurf', 'rv'], ['rv', 'ausschuss'], ['entwurf', 'lgbl']] })
    expect(list[2]!.comparison).toEqual({ id: 'begutachtung', question: 'Was sich nach der Begutachtung geändert hat' })
    expect(list[3]!.comparison).toEqual({ id: 'parlament', question: 'Was der Ausschuss an der Regierungsvorlage geändert hat' })
  })

  /* Salzburg records nothing after the Begutachtung; RIS links a decided
     Kundmachung to its Vorlage, the committee's report and the Beschluss
     (`salzburgLandtag`, 23.10.2026). */
  it('draws five rows for a Kundmachung the texts decided, from what RIS links to it', () => {
    const s = stage({ station: 'bgbl', detail: 'LGBl. Nr. 11/2026', date: '2026-02-18', via: 'suche', certainBy: 'vorlage' })
    const steps = [
      { label: 'Regierungsvorlage, Nr 258 der Beilagen (4. Session der 17. GP)', documentName: { label: 'Regierungsvorlage, Nr 258 der Beilagen (4. Session der 17. GP)', number: 'Nr 258 der Beilagen', citable: true as const }, date: null, url: 'https://www.salzburg.gv.at/x/258.pdf', station: 'rv' as const },
      { label: 'Ausschussbericht, Nr 291 der Beilagen (4. Session der 17. GP)', date: '2026-02-04', url: 'https://www.salzburg.gv.at/x/291.pdf' },
      { label: 'Beschluss des Salzburger Landtages', date: '2026-02-04', url: null, station: 'parlament' as const },
      { label: 'Kundmachung, LGBl. Nr. 11/2026', date: '2026-02-18', url: null, station: 'bgbl' as const },
    ]
    const list = landStations(land({ stage: s, deadline: null, startedAt: '2025-12-04' }), { statementCount: 11, steps, comparisons: [['entwurf', 'rv'], ['rv', 'lgbl'], ['entwurf', 'lgbl']] })
    expect(names(list)).toEqual(['Entwurf', 'Begutachtung', 'Regierungsvorlage', 'Landtag', 'Landesgesetzblatt'])
    expect(list[2]).toMatchObject({ state: 'done', facts: ['Nr 258 der Beilagen'] })
    expect(list[3]).toMatchObject({ state: 'done', day: '04.02.2026', facts: ['beschlossen'] })
    expect(list[3]!.comparison).toEqual({ id: 'parlament', question: 'Was sich von der Regierungsvorlage bis zum Gesetz geändert hat' })
    expect(list[4]).toMatchObject({ state: 'done', day: '18.02.2026', facts: ['LGBl. Nr. 11/2026'] })
    // The title search's find and a Vorlage from the Landtag's register (Steiermark): the same five.
    const found = stage({ station: 'bgbl', detail: 'LGBl. Nr. 11/2026', date: '2026-02-18', via: 'suche' })
    expect(landStations(land({ land: 'stmk', stage: found }), { steps }).map((s) => s.state)).toEqual(['done', 'done', 'done', 'done', 'done'])
  })
})

/* A Gesetzesbeschluss that was not promulgated (03.10.2026): two
 * signals, two wordings. Parliament's own stage may say why and what came
 * instead; the calendar alone may only say since when. */
describe('a Gesetzesbeschluss that was not promulgated', () => {
  const TODAY = '2026-10-03'
  const decided = {
    ...draft().enactment!,
    bgblNumber: null,
    houseStatus: '5',
    houseStatusText: 'Beschlossen im Nationalrat',
    notPromulgated: null,
    successor: null,
  }
  const at = (over: Record<string, unknown>) => {
    const d = draft({ enactment: { ...decided, ...over } as DraftDetail['enactment'] })
    const list = stations(d, {}, TODAY)
    return {
      parlament: list.find((s) => s.id === 'parlament')!,
      bgbl: list.find((s) => s.id === 'bgbl')!,
      headline: procedureStatusDe(d, TODAY),
    }
  }

  /* 80 d.B. (2/ME): both chambers decided, a Formalfehler, 416/A instead,
   * and 416/A became BGBl. I Nr. 65/2025 — all of it on Parliament's record. */
  it('follows the stated successor to the Bundesgesetzblatt', () => {
    const { parlament, bgbl, headline } = at({
      decidedAt: '2025-07-10',
      bundesratDecidedAt: '2025-07-17',
      notPromulgated: { date: '2025-09-24', reason: 'formalfehler', successorAntrag: { gp: 'XXVIII', inr: 416, citation: '416/A' } },
      successor: {
        citation: '416/A',
        url: 'https://www.parlament.gv.at/gegenstand/XXVIII/A/416',
        bgblNumber: 'Bundesgesetzblatt I Nr. 65/2025',
        bgblRisUrl: 'http://www.ris.bka.gv.at/Dokument.wxe?Abfrage=BgblAuth&Dokumentnummer=BGBLA_2025_I_65',
      },
    })
    expect(parlament.state).toBe('done')
    expect(lineTexts(parlament)).toEqual([
      ['10.07.2025', 'im Nationalrat beschlossen'],
      ['17.07.2025', 'im Bundesrat: Beschluss'],
      ['nicht kundgemacht – Formalfehler', 'neu eingebracht als Initiativantrag 416/A'],
    ])
    expect(bgbl).toMatchObject({
      state: 'done',
      facts: ['BGBl. I Nr. 65/2025', 'über Initiativantrag 416/A'],
      source: { href: 'http://www.ris.bka.gv.at/Dokument.wxe?Abfrage=BgblAuth&Dokumentnummer=BGBLA_2025_I_65', label: 'Kundmachung im RIS' },
    })
    expect(headline).toBe('Gesetz geworden – als Initiativantrag')
  })

  it('without a successor in the Bundesgesetzblatt, the last station is not reached and the cause is not invented', () => {
    const { parlament, bgbl, headline } = at({
      decidedAt: '2025-07-10',
      notPromulgated: { date: '2025-09-24', reason: 'unbekannt', successorAntrag: null },
    })
    expect(lineTexts(parlament)).toEqual([['10.07.2025', 'im Nationalrat beschlossen'], ['nicht kundgemacht']])
    expect(bgbl).toMatchObject({ state: 'never', facts: [] })
    expect(headline).toBe('Beschlossen – nicht kundgemacht')
  })

  /* XXVII/1435 d.B.: decided in both chambers in June 2022, nothing after —
   * the record says nothing, so the page says only since when. */
  it('past the window without a stage: since when, and the last station stays open', () => {
    const { parlament, bgbl, headline } = at({ decidedAt: '2022-06-15', bundesratDecidedAt: '2022-06-29' })
    expect(parlament.state).toBe('done')
    expect(lineTexts(parlament)).toEqual([['15.06.2022', 'im Nationalrat beschlossen'], ['29.06.2022', 'im Bundesrat: Beschluss'], ['seit 29.06.2022 nicht kundgemacht']])
    expect(bgbl).toMatchObject({ state: 'open', facts: ['nicht kundgemacht'] })
    expect(headline).toBe('Beschlossen – nicht kundgemacht')
  })

  it('inside the window nothing changes: the Kundmachung is still on its way', () => {
    const { bgbl, headline } = at({ decidedAt: '2026-09-23' })
    expect(bgbl).toMatchObject({ state: 'open', facts: ['ausstehend'] })
    expect(headline).toBe('Beschlossen – Kundmachung ausständig')
  })
})

/* The „Stand" row of „Im Parlament", moved out of the draft page on
 * 03.10.2026. The expected sentences are the page's, branch by branch. */
describe('parliamentStandDe', () => {
  const TODAY = '2026-10-03'
  const pending = (enactment: Partial<NonNullable<DraftDetail['enactment']>>) => {
    const base = draft()
    return draft({ enactment: { ...base.enactment!, bgblNumber: null, rvGpEnded: false, ...enactment } })
  }

  it('says unchanged where the Vorlage reached the Bundesgesetzblatt as it was', () => {
    // „As it was" is a text list that names no change (14.11.2026).
    const listed = draft({ enactment: { ...draft().enactment!, amendedIn: [] } })
    expect(parliamentStandDe(listed, TODAY)).toBe('Der Nationalrat hat den Text der Regierungsvorlage unverändert beschlossen.')
  })

  it('says only „beschlossen" where no text list answers', () => {
    expect(parliamentStandDe(draft(), TODAY)).toBe('Der Nationalrat hat den Text beschlossen.')
  })

  it('says amended where parliament changed the text', () => {
    const base = draft()
    const d = draft({ enactment: { ...base.enactment!, amendedIn: ['ausschuss'] } })
    expect(parliamentStandDe(d, TODAY)).toBe('Der Text wurde im Parlament weiter geändert.')
  })

  it('names each house outcome by its step', () => {
    expect(parliamentStandDe(pending({ houseStatusText: 'abgelehnt' }), TODAY)).toBe('Die Regierungsvorlage wurde im Nationalrat abgelehnt.')
    expect(parliamentStandDe(pending({ houseStatusText: 'zurückgezogen' }), TODAY)).toBe('Die Regierungsvorlage wurde zurückgezogen.')
    expect(parliamentStandDe(pending({ houseStatus: '3' }), TODAY)).toBe('Die Regierungsvorlage wurde an den Ausschuss zurückverwiesen.')
    expect(parliamentStandDe(pending({}), TODAY)).toBe('Die Regierungsvorlage ist im Nationalrat in Behandlung.')
    expect(parliamentStandDe(pending({ rvGpEnded: true }), TODAY)).toBe('Das Verfahren endete mit der Gesetzgebungsperiode ohne Kundmachung.')
  })

  it('reads the lapsed sentence where there is no Vorlage at all', () => {
    expect(parliamentStandDe(draft({ enactment: null }), TODAY)).toBe('Das Verfahren endete mit der Gesetzgebungsperiode ohne Kundmachung.')
  })

  it('keeps the plain „beschlossen" inside the Kundmachung window', () => {
    expect(parliamentStandDe(pending({ houseStatusText: 'beschlossen', decidedAt: '2026-09-23' }), TODAY))
      .toBe('Der Nationalrat hat den Text beschlossen; die Kundmachung im Bundesgesetzblatt steht aus.')
  })

  it('names the Bundesrat while the text is there', () => {
    const d = pending({ houseStatusText: 'beschlossen', decidedAt: '2026-09-23', filingOpen: true, bundesratArrivedAt: '2026-09-25' })
    expect(parliamentStandDe(d, TODAY)).toBe('Der Nationalrat hat den Text beschlossen; der Bundesrat befasst sich seit 25.09.2026 damit.')
  })

  it('says overdue as time only, naming the Bundesrat only where its Beschluss was read', () => {
    expect(parliamentStandDe(pending({ houseStatusText: 'beschlossen', decidedAt: '2026-01-15' }), TODAY))
      .toBe('Der Nationalrat hat den Text beschlossen; kundgemacht ist er seit dem 15.01.2026 nicht.')
    expect(parliamentStandDe(pending({ houseStatusText: 'beschlossen', decidedAt: '2026-01-15', bundesratDecidedAt: '2026-01-29' }), TODAY))
      .toBe('Nationalrat und Bundesrat haben den Text beschlossen; kundgemacht ist er seit dem 29.01.2026 nicht.')
  })

  it('reads an unpromulgated Beschluss as one whatever the status prose said', () => {
    // No „beschlossen" in the status text: the explicit stage alone decides.
    const notPromulgated = { date: '2025-03-01', reason: 'formalfehler' as const, successorAntrag: null }
    expect(parliamentStandDe(pending({ notPromulgated }), TODAY))
      .toBe('Nationalrat und Bundesrat haben den Text beschlossen; kundgemacht wurde er wegen eines Formalfehlers nicht.')
    const successor = { citation: '416/A', url: 'https://example.invalid', bgblNumber: 'Bundesgesetzblatt I Nr. 65/2025', bgblRisUrl: null }
    expect(parliamentStandDe(pending({ notPromulgated: { ...notPromulgated, reason: 'unbekannt' }, successor }), TODAY))
      .toBe(`Nationalrat und Bundesrat haben den Text beschlossen; kundgemacht wurde er nicht. Neu eingebracht als Initiativantrag 416/A, ist er als ${bgblShort('Bundesgesetzblatt I Nr. 65/2025')} kundgemacht.`)
  })
})

describe('the Entwurf station of a draft that creates a law', () => {
  const entwurf = (createsNewLaw: boolean) => stations(draft(), { createsNewLaw }).find((s) => s.id === 'entwurf')!
  it('asks what the draft regulates and still points at its section', () => {
    expect(entwurf(true).comparison).toEqual({ id: 'vorschlag', question: 'Was regelt der Entwurf?' })
    expect(entwurf(true).facts).toContain('neues Gesetz')
  })
  it('asks what an amending draft changes', () => {
    expect(entwurf(false).comparison).toEqual({ id: 'vorschlag', question: 'Was ändert der Entwurf?' })
  })
})
