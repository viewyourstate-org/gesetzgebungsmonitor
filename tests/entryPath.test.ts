/**
 * The strip of a list's row against the rail of the page the row links to:
 * the same stations, in the same order, each in the page's state or unknown
 * (27.12.2026; until then a row that could not settle every dot had no
 * strip). The row side is the row as the list delivers it, the page side the
 * detail of the same item through the page's own rail function, so a change
 * to either alone fails here. Ids, names, states, trail and the marked
 * station only: the facts are the rail's and the strip has none.
 *
 * Where the row cannot settle a station, it is held against every page that
 * can stand behind it. And the few rows that get no strip; the sentence a
 * screen reader hears; the contrast of every mark on every ground, computed
 * from the marks' table and the stylesheet, and the marks in forced colours.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type {
  AntragRow,
  DraftChain,
  DraftDetail,
  DraftSummary,
  EnactmentInfo,
  FederalLaw,
  LandAntrag,
  LandAntragJoin,
  LandConsultation,
  LandEnacted,
  LandLaw,
  LandStage,
  OpenVorlage,
  RisConsultation,
  TreatyRow,
} from '../shared/types'
import { assembleVorlageDetail, type VorlageContent } from '../server/utils/parliament/vorlageDetailAssembly'
import {
  dotShapeOf,
  type EntryPath,
  entryPathDe,
  lineShapeOf,
  pathOfAntrag,
  pathOfDraft,
  pathOfLand,
  pathOfLandAntrag,
  pathOfLandLaw,
  pathOfLaw,
  pathOfRis,
  pathOfTreaty,
  pathOfVorlage,
  unknownAfter,
} from '../app/utils/entryPath'
import { landAntragStations } from '../app/utils/landAntraege'
import { RAIL_DOT, RAIL_DOT_SMALL, RAIL_SEGMENT, RAIL_SEGMENT_SMALL } from '../app/utils/railMarks'
import { landLawStations, landStations, risStations, stations, vorlageStations } from '../app/utils/spine'
import { markedStation, type Station } from '../app/utils/rail'
import { viewOfDraft, viewOfLaw, viewOfRow } from '../app/utils/entryView'
import { hitOfEntry } from '../app/utils/siteSearch'
import { viewAdmitsOpenVorlage } from '../shared/utils/draftList/view'
import { joinLandAntraege } from '../shared/utils/landAntraege'
import { draftSummary, risConsultation } from './helpers/builders'

const isUnknown = (d: EntryPath[number]) => d.state === 'unknown' || d.trail === 'unknown'

/**
 * The strip claims nothing the rail does not: each dot is the rail's or
 * unknown, in the rail's order, none left out, and a station only the row
 * draws is one it calls unknown. The mark is the rail's unless the row does
 * not know that station, and nothing unknown has it. `null` from the row
 * fails: these rows have a way.
 *
 * `reached` names the stations at which the row says „Erreicht" where this
 * page knows the text is still there: the weaker word, allowed case by case.
 */
function expectSame(path: EntryPath | null, rail: Station[], { reached = [] }: { reached?: EntryPath[number]['id'][] } = {}) {
  if (!path) throw new Error('the row has no strip')
  const onPage = (d: EntryPath[number]) => rail.find((s) => s.id === d.id)
  expect(path.filter(onPage).map((d) => d.id)).toEqual(rail.map((s) => s.id))
  for (const d of path) {
    const s = onPage(d)
    if (isUnknown(d)) continue
    if (reached.includes(d.id)) {
      expect({ id: d.id, state: d.state, page: s?.state }).toEqual({ id: d.id, state: 'done', page: 'current' })
      continue
    }
    expect({ id: d.id, name: d.name, state: d.state, trail: d.trail ?? null }).toEqual(s && { id: s.id, name: s.name, state: s.state, trail: s.trail ?? null })
  }
  const marked = path.filter((d) => d.marked)
  expect(marked).toHaveLength(path.some((d) => d.state === 'done' || d.state === 'current') ? 1 : 0)
  expect(marked.some(isUnknown)).toBe(false)
  const there = path.find((d) => d.id === markedStation(rail))
  if (there && !isUnknown(there)) expect(there.marked).toBe(true)
}

/** A row that settles every station: the strip is the rail, unknown only what the rail itself draws so. */
function expectWhole(path: EntryPath | null, rail: Station[]) {
  expectSame(path, rail)
  expect(path!.map((d) => [d.id, isUnknown(d)])).toEqual(rail.map((s) => [s.id, s.trail === 'unknown' || s.state === 'unknown']))
}

/** The strip as one line: `X` reached, `*` marked, `o` hollow; `-` ink, ` ` pale, `?` unknown between them. */
const drawn = (path: EntryPath | null) => path && path.map((d, i) => {
  const next = path[i + 1]
  return { marked: '*', reached: 'X', hollow: 'o' }[dotShapeOf(d)] + (next ? { walked: '-', pale: ' ', unknown: '?' }[lineShapeOf(d, next)] : '')
}).join('')

const PARLIAMENT = 'https://www.parlament.gv.at/gegenstand'

/* ------------------------------------------------------------------ *
 * A Ministerialentwurf
 * ------------------------------------------------------------------ */

const enactment = (over: Partial<EnactmentInfo> = {}): EnactmentInfo => ({
  rvCitation: '594 d.B.',
  rvUrl: `${PARLIAMENT}/XXVIII/I/594`,
  rvTextUrl: null,
  rvDate: '2026-08-05',
  furtherRv: [],
  bgblNumber: null,
  bgblRisUrl: null,
  amendedIn: [],
  committeeReport: null,
  plenaryAmendments: null,
  houseStatus: '2',
  houseStatusText: 'Zugewiesen an den Finanzausschuss',
  vote: null,
  filingOpen: false,
  rvGpEnded: false,
  notPromulgated: null,
  successor: null,
  ...over,
})

/** Only what `stations()` reads. */
const page = (over: Partial<DraftDetail> = {}): Station[] => stations({
  arrivedAt: '2026-05-04',
  deadline: '2026-06-15',
  active: false,
  gpEnded: false,
  handoff: null,
  textEvolution: [],
  statements: { total: 12, organisations: 12, privatePersons: 0, nonPublic: 0, organisationList: [] },
  enactment: null,
  ...over,
} as unknown as DraftDetail)

const row = (over: Partial<DraftSummary> = {}): DraftSummary =>
  draftSummary({ gp: 'XXVIII', arrivedAt: '2026-05-04', deadline: '2026-06-15', active: false, ...over })

const chain = (over: Partial<DraftChain> = {}): DraftChain =>
  ({ station: 'rv', rvCitation: '594 d.B.', rvDate: '2026-08-05', bgblNumber: null, filingOpen: false, ...over })
const NO_VORLAGE = chain({ station: 'begutachtung', rvCitation: null, rvDate: null })
const BGBL = 'Bundesgesetzblatt I Nr. 69/2026'

describe('a Ministerialentwurf', () => {
  it('in Begutachtung: the Begutachtung marked, everything after it ahead', () => {
    const path = pathOfDraft(row({ active: true, chain: NO_VORLAGE }))
    expectWhole(path, page({ active: true }))
    expect(drawn(path)).toBe('X-* o o o')
  })

  it('in Begutachtung with its Vorlage already in the house', () => {
    const path = pathOfDraft(row({ active: true, chain: chain() }))
    expectWhole(path, page({ active: true, enactment: enactment() }))
    expect(drawn(path)).toBe('X-*-X-o o')
  })

  it('after its Frist without a Vorlage: awaited, not reached', () => {
    const path = pathOfDraft(row({ chain: NO_VORLAGE }))
    expectWhole(path, page())
    // The rail's facts say „bisher keine Regierungsvorlage"; here the pale line says it.
    expect(drawn(path)).toBe('X-X * o o')
  })

  it('without a Vorlage when its period ended', () => {
    const path = pathOfDraft(row({ gp: 'XXVII', chain: NO_VORLAGE }))
    expectWhole(path, page({ gpEnded: true }))
    expect(drawn(path)).toBe('X-* o o o')
  })

  it('named in another draft\'s Vorlage, or its text held by one: its way ends there, in an ended period too', () => {
    const other = { rv: { citation: '523 d.B.' }, linkedDrafts: [] }
    for (const [citation, detail] of [['namedInRvCitation', 'namedInRv'], ['heldInRvCitation', 'heldInRv']] as const) {
      for (const [gp, gpEnded] of [['XXVIII', false], ['XXVI', true]] as const) {
        const path = pathOfDraft(row({ gp, chain: { ...NO_VORLAGE, [citation]: '523 d.B.' } }))
        expectWhole(path, page({ gpEnded, [detail]: other } as unknown as Partial<DraftDetail>))
        expect(drawn(path)).toBe('X-X-*')
        expectWhole(pathOfDraft(row({ gp }), { rvCitation: null, bgblNumber: null, [citation]: '523 d.B.' }), page({ gpEnded, [detail]: other } as unknown as Partial<DraftDetail>))
      }
    }
  })

  it('with a Vorlage before the house, and one the period took with it', () => {
    expectWhole(pathOfDraft(row({ chain: chain() })), page({ enactment: enactment() }))
    expectWhole(pathOfDraft(row({ gp: 'XXVII', chain: chain({ rvGpEnded: true }) })), page({ gpEnded: true, enactment: enactment({ rvGpEnded: true }) }))
  })

  it('decided, and not promulgated by Parliament\'s own record', () => {
    const decided = enactment({ houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat', decidedAt: '2026-10-14' })
    expectWhole(pathOfDraft(row({ chain: chain({ station: 'parlament', decidedAt: '2026-10-14' }) })), page({ enactment: decided }))
    const notPromulgated = { date: '2025-07-10', reason: 'formfehler', successorAntrag: null } as unknown as NonNullable<EnactmentInfo['notPromulgated']>
    const path = pathOfDraft(row({ chain: chain({ station: 'parlament', decidedAt: '2025-07-10', notPromulgated } as Partial<DraftChain>) }))
    expectWhole(path, page({ enactment: enactment({ houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat', notPromulgated }) }))
    expect(drawn(path)).toBe('X-X-X-* o')
  })

  it('that became law', () => {
    const path = pathOfDraft(row({ chain: chain({ station: 'bgbl', bgblNumber: BGBL }) }))
    expectWhole(path, page({ enactment: enactment({ bgblNumber: BGBL, houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat' }) }))
    expect(drawn(path)).toBe('X-X-X-X-*')
  })

  it('that became law through a motion: no Vorlage on its way', () => {
    const motionPath = {
      motion: { citation: '1065/A', inr: 1065, title: 'Gesetz', einlangen: '2026-06-18', bgblNumber: BGBL, bgblDate: '2026-07-20' },
      draftShare: 1,
      motionShare: 1,
      duringFrist: false,
    } satisfies DraftDetail['motionPath']
    const path = pathOfDraft(row({ chain: chain({ station: 'bgbl', rvCitation: null, rvDate: null, bgblNumber: BGBL, motionCitation: '1065/A' }) }))
    const rail = page({ motionPath })
    expect(rail.map((s) => s.state)).toEqual(['done', 'done', 'never', 'done', 'done'])
    expectWhole(path, rail)
  })

  const DECIDED_IN_BUNDESRAT = { houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat' } as const
  const LAW = enactment({ ...DECIDED_IN_BUNDESRAT, bgblNumber: BGBL })
  /** The pages that can stand behind a Vorlage the row knows and nothing more. */
  const vorlagePages = [
    page({ enactment: enactment() }),
    page({ enactment: enactment({ houseStatus: '5', houseStatusText: 'Gesetzesvorschlag in zweiter Lesung abgelehnt' }) }),
    page({ enactment: enactment({ ...DECIDED_IN_BUNDESRAT, decidedAt: '2026-10-14' }) }),
    page({ enactment: LAW }),
  ]

  it('nobody looked for its Vorlage: nothing is known after the Begutachtung', () => {
    // The station map cold, a period whose drafts are not linked, a draft carried over from the last one.
    const path = pathOfDraft(row())
    for (const rail of [page(), page({ gpEnded: true }), ...vorlagePages]) expectSame(path, rail)
    expect(drawn(path)).toBe('X-*?o?o?o')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung. Unbekannt: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
  })

  it('nor while the Frist runs: a Vorlage can be in the house before it ends', () => {
    const path = pathOfDraft(row({ active: true }))
    for (const rail of [page({ active: true }), page({ active: true, enactment: enactment() })]) expectSame(path, rail)
    expect(drawn(path)).toBe('X-*?o?o?o')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf. Derzeit: Begutachtung. Unbekannt: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
  })

  it('its Vorlage named and not read: what the house did is unknown', () => {
    const path = pathOfDraft(row({ chain: chain({ rvDate: null }) }))
    for (const rail of vorlagePages) expectSame(path, rail)
    expect(drawn(path)).toBe('X-X-*?o?o')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage. Unbekannt: Parlament, Bundesgesetzblatt.')
  })

  it('past the Vorlage\'s first reading without a Beschluss: Parlament reached, and how it ended unknown', () => {
    const path = pathOfDraft(row({ chain: chain({ station: 'parlament' }) }))
    // Rejected, withdrawn, dealt with elsewhere and decided are one station in the row …
    for (const houseStatusText of ['Gesetzesvorschlag in zweiter Lesung abgelehnt', 'Zurückgezogen', 'Miterledigt mit Bericht 1637 d.B.', 'Beschlossen im Bundesrat']) {
      expectSame(path, page({ enactment: enactment({ houseStatus: '5', houseStatusText }) }))
    }
    // … and so is one sent back to the committee, which still has it.
    const recommitted = page({ enactment: enactment({ houseStatus: '3', houseStatusText: 'Rückverweisung an den Finanzausschuss' }) })
    expect(recommitted[3]).toMatchObject({ id: 'parlament', state: 'current' })
    expectSame(path, recommitted, { reached: ['parlament'] })
    expect(drawn(path)).toBe('X-X-X-*?o')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage, Parlament. Unbekannt: Bundesgesetzblatt.')
  })

  it('the same in a period that ended: the page may draw Parlament as not reached, so the row claims the Vorlage alone', () => {
    const path = pathOfDraft(row({ gp: 'XXVII', chain: chain({ station: 'parlament', rvGpEnded: true }) }))
    // 2049 d.B. (GP XXVII), back in committee when the period ended.
    const taken = page({ gpEnded: true, enactment: enactment({ houseStatus: '3', houseStatusText: 'Rückverweisung an den Finanzausschuss', rvGpEnded: true }) })
    expect(taken[3]).toMatchObject({ id: 'parlament', state: 'never' })
    expectSame(path, taken)
    expectSame(path, page({ gpEnded: true, enactment: enactment({ houseStatus: '5', houseStatusText: 'Zurückgezogen', rvGpEnded: true }) }))
    expect(drawn(path)).toBe('X-X-*?o?o')
  })

  it('after an Einspruch of the Bundesrat: ahead while undecided, over once it lapsed, else unknown', () => {
    const objected = (outcome: NonNullable<DraftChain['bundesratObjection']>['outcome'], over: Partial<EnactmentInfo> = {}) => {
      const bundesratObjection = { date: '2026-11-05', ebr: null, outcome } as NonNullable<DraftChain['bundesratObjection']>
      return [
        pathOfDraft(row({ chain: chain({ station: 'parlament', bundesratObjection }) })),
        page({ enactment: enactment({ houseStatus: '4', houseStatusText: 'Einspruch des Bundesrates', bundesratObjection, ...over }) }),
      ] as const
    }
    expectWhole(...objected('pending'))
    expectWhole(...objected('lapsed', { rvGpEnded: true }))
    for (const outcome of ['beharrung', 'new-decision', 'unknown'] as const) {
      const [path, rail] = objected(outcome)
      expectSame(path, rail)
      expect(drawn(path)).toBe('X-X-X-*?o')
    }
  })

  it('from the homepage\'s outcome: a law, and the Vorlage alone where nothing more is known', () => {
    const outcome = { rvCitation: '594 d.B.', bgblNumber: BGBL }
    expectWhole(pathOfDraft(row(), outcome), page({ enactment: LAW }))
    const path = pathOfDraft(row(), { ...outcome, bgblNumber: null })
    for (const rail of vorlagePages) expectSame(path, rail)
    expect(drawn(path)).toBe('X-X-*?o?o')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage. Unbekannt: Parlament, Bundesgesetzblatt.')
  })
})

/* ------------------------------------------------------------------ *
 * A Verordnung
 * ------------------------------------------------------------------ */

describe('a record of RIS', () => {
  const outcome = (state: 'kundgemacht' | 'ausstehend' | 'keine' | 'unbekannt'): RisConsultation['outcome'] => ({
    state, nummer: state === 'kundgemacht' ? 'BGBl. II Nr. 50/2026' : null, datum: state === 'kundgemacht' ? '2026-03-20' : null, url: null, days: null,
  })
  const ended = { kind: 'verordnung', active: false, startedAt: '2026-01-05', deadline: '2026-02-16' } as const
  const gesetz = { ...ended, kind: 'gesetz' } as const
  /** Every state our search can leave a record without a Kundmachung in, not having looked included. */
  const notFound = [outcome('ausstehend'), outcome('keine'), outcome('unbekannt'), null, undefined]

  it('draws a Verordnung\'s three stations while its Frist runs and once it is promulgated', () => {
    const running = risConsultation({ ...ended, active: true })
    expectSame(pathOfRis(running), risStations(running, outcome('unbekannt')))
    expect(drawn(pathOfRis(running))).toBe('X-* o')
    const promulgated = risConsultation({ ...ended, outcome: outcome('kundgemacht') })
    expectSame(pathOfRis(promulgated), risStations(ended, outcome('kundgemacht')))
    expect(drawn(pathOfRis(promulgated))).toBe('X-X-*')
  })

  it('leaves the Bundesgesetzblatt unknown where our search found no Kundmachung, or did not look', () => {
    for (const found of notFound) {
      const path = pathOfRis(risConsultation({ ...ended, outcome: found }))
      expect(path).toEqual(unknownAfter(risStations(ended, found ?? null), 'begutachtung'))
      expect(drawn(path)).toBe('X-*?o')
      expect(entryPathDe(path!)).toBe('Erreicht: Entwurf, Begutachtung. Unbekannt: Bundesgesetzblatt.')
    }
  })

  it('draws a Gesetz as its Ministerialentwurf would be drawn while the Frist runs', () => {
    const path = pathOfRis(risConsultation({ ...gesetz, active: true }))
    expectSame(path, risStations({ ...gesetz, active: true }, null))
    // The stations, names and states of a Ministerialentwurf's page, which the record gets where Parliament lists it.
    expect(path?.map(({ id, name, state }) => [id, name, state])).toEqual(page({ active: true }).map(({ id, name, state }) => [id, name, state]))
    expect(drawn(path)).toBe('X-* o o o')
  })

  it('knows nothing of a Gesetz after its Begutachtung, whatever the search for a Kundmachung says', () => {
    // A Kundmachung in Teil II is no law's: the search skips such a record, and the strip would not believe it either.
    for (const found of [...notFound, outcome('kundgemacht')]) {
      const path = pathOfRis(risConsultation({ ...gesetz, outcome: found }))
      expect(drawn(path)).toBe('X-*?o?o?o')
      expect(entryPathDe(path!)).toBe('Erreicht: Entwurf, Begutachtung. Unbekannt: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
    }
  })

  it('draws nothing for an untyped record, whose page has no rail', () => {
    for (const active of [true, false]) expect(pathOfRis(risConsultation({ ...ended, kind: 'unbestimmt', active }))).toBeNull()
  })
})

/* ------------------------------------------------------------------ *
 * Without a draft: Vorlagen, laws, motions, treaties
 * ------------------------------------------------------------------ */

const record = (name: string): VorlageContent =>
  JSON.parse(readFileSync(new URL(`./fixtures/vorlage/${name}.json`, import.meta.url), 'utf8')).content

/** The page of a recorded item, its outcome as given. */
const itemPage = (ityp: 'I' | 'A', inr: number, e: Partial<EnactmentInfo>, over: Partial<Parameters<typeof assembleVorlageDetail>[0]> = {}): Station[] =>
  vorlageStations(assembleVorlageDetail({
    root: { gp: 'XXVIII', ityp, inr },
    content: { ...record(`XXVIII-${ityp}-${inr}`), preconst: null },
    enactment: enactment(e),
    currentGp: 'XXVIII',
    withoutBegutachtung: false,
    ...over,
  }))

const DECIDED = { houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat', decidedAt: '2025-07-10' } as const

describe('an open Vorlage or motion', () => {
  const open = (over: Partial<OpenVorlage> = {}): OpenVorlage => ({
    kind: 'regierungsvorlage', citation: '589 d.B.', title: 'Behinderteneinstellungsgesetz, Änderung', date: '2026-08-05',
    parliamentUrl: `${PARLIAMENT}/XXVIII/I/589`, statementCount: 1, consultation: { kind: 'none' }, station: 'rv', ...over,
  })

  it('without a Begutachtung, and where nobody can tell', () => {
    expectWhole(pathOfVorlage(open()), itemPage('I', 589, {}, { withoutBegutachtung: true }))
    expect(drawn(pathOfVorlage(open()))).toBe('o X-* o')
    expectWhole(pathOfVorlage(open({ consultation: { kind: 'unknown' } })), itemPage('I', 589, {}))
    expect(drawn(pathOfVorlage(open({ consultation: { kind: 'unknown' } })))).toBe('o?X-* o')
  })

  it('a committee\'s motion enters in Parliament', () => {
    const motion = open({ kind: 'ausschussantrag', citation: '14 d.B.', parliamentUrl: `${PARLIAMENT}/XXVIII/I/14`, consultation: { kind: 'unknown' } })
    expectWhole(pathOfVorlage(motion), itemPage('I', 14, {}))
    expect(drawn(pathOfVorlage(motion))).toBe('o?o * o')
  })

  it('decided, before the Bundesrat or sent back to the committee: in the house, its Bundesgesetzblatt ahead', () => {
    const decided = { houseStatus: '4', houseStatusText: 'Beschlossen im Nationalrat', decidedAt: '2026-10-14' }
    const sentBack = { houseStatus: '3', houseStatusText: 'Rückverweisung an den Finanzausschuss' }
    // A row without the field was filed at the Vorlage until 16.11.2026; that it is in the house holds for it too.
    for (const station of ['parlament', undefined] as const) {
      const path = pathOfVorlage(open({ station }))
      expectWhole(path, itemPage('I', 589, decided, { withoutBegutachtung: true }))
      expectSame(path, itemPage('I', 589, sentBack, { withoutBegutachtung: true }), { reached: ['parlament'] })
      expect(drawn(path)).toBe('o X-* o')
      expect(entryPathDe(path!)).toBe('Erreicht: Regierungsvorlage, Parlament. Ausstehend: Bundesgesetzblatt. Nicht erreicht: Begutachtung.')
    }
  })

  it('gets no strip where it names a draft: the row leads to the draft\'s page, and no list draws it', () => {
    expect(pathOfVorlage(open({ consultation: { kind: 'draft', gp: 'XXVIII', inr: 97 } }))).toBeNull()
    for (const begutachtung of ['', 'ohne'] as const) expect(viewAdmitsOpenVorlage({ norm: '', begutachtung, weg: [] }, 'draft')).toBe(false)
  })
})

const law = (kind: FederalLaw['item']['kind'], inr: number, over: Partial<FederalLaw> = {}): FederalLaw => ({
  bgblNumber: 'BGBl. I Nr. 56/2025',
  bgblDate: '2025-07-24',
  item: { kind, gp: 'XXVIII', inr, citation: `${inr}`, parliamentUrl: `${PARLIAMENT}/XXVIII/${kind === 'antrag' ? 'A' : 'I'}/${inr}` },
  title: 'Waffengesetz 1996, Änderung',
  consultation: 'none',
  committee: null,
  decidedAt: '2025-07-10',
  ...over,
})
const PROMULGATED = { ...DECIDED, bgblNumber: 'Bundesgesetzblatt I Nr. 56/2025' } as const

describe('a law without a draft', () => {
  it('from a Vorlage and from a motion', () => {
    expectWhole(pathOfLaw(law('rv', 589)), itemPage('I', 589, PROMULGATED, { withoutBegutachtung: true }))
    expect(drawn(pathOfLaw(law('rv', 589)))).toBe('o X-X-*')
    expectWhole(pathOfLaw(law('antrag', 408)), itemPage('A', 408, PROMULGATED, { withoutBegutachtung: true }))
    expect(drawn(pathOfLaw(law('antrag', 408)))).toBe('o o X-*')
  })

  it('of the budget procedure, and of a class nobody could settle', () => {
    expectWhole(pathOfLaw(law('rv', 589, { consultation: 'exempt' })), itemPage('I', 589, PROMULGATED, { budgetProcedure: true }))
    expectWhole(pathOfLaw(law('rv', 589, { consultation: 'unknown' })), itemPage('I', 589, PROMULGATED))
  })

  it('with the committee\'s own Begutachtung (372/A)', () => {
    expectWhole(pathOfLaw(law('antrag', 372, { consultation: 'committee' })), itemPage('A', 372, PROMULGATED))
  })
})

describe('a motion of the period\'s list', () => {
  const antrag = (state: AntragRow['state'], over: Partial<AntragRow> = {}): AntragRow => ({
    kind: 'initiativantrag', gp: 'XXVIII', inr: 408, citation: '408/A', title: 'Bundesvergabegesetz, Änderung', moverClubs: null, date: '2025-07-09',
    parliamentUrl: `${PARLIAMENT}/XXVIII/A/408`, state, bgbl: null, mergedWith: null, statementCount: null, statementCountState: 'unasked', ...over,
  } as AntragRow)

  it('before the house, rejected, withdrawn, miterledigt, and lapsed with its period', () => {
    const before = itemPage('A', 408, {})
    for (const state of ['open', 'pending', 'pending-unverified'] as const) expectWhole(pathOfAntrag(antrag(state)), before)
    const ends = [
      ['rejected', 'Gesetzesvorschlag in zweiter Lesung abgelehnt'],
      ['withdrawn', 'Zurückgezogen'],
      ['merged', 'Miterledigt mit Bericht 1637 d.B.'],
    ] as const
    for (const [state, houseStatusText] of ends) expectWhole(pathOfAntrag(antrag(state)), itemPage('A', 408, { houseStatus: '5', houseStatusText }))
    expectWhole(pathOfAntrag(antrag('lapsed')), itemPage('A', 408, { rvGpEnded: true }, { currentGp: 'XXIX' }))
    // Standstill and rejection are drawn alike: no mark says how it ended.
    expect(drawn(pathOfAntrag(antrag('lapsed')))).toBe(drawn(pathOfAntrag(antrag('rejected'))))
  })

  /* The committee's own Begutachtung stands in the item's record, and the
     row of a motion before the house has not read it: the strip says
     „Unbekannt" where the page says it took place. */
  it('says „Unbekannt" where only the page has read the committee\'s Begutachtung', () => {
    const path = pathOfAntrag(antrag('pending'))
    const rail = itemPage('A', 372, {})
    expect(rail[0]).toMatchObject({ id: 'begutachtung', state: 'done' })
    expect(path[0]).toMatchObject({ id: 'begutachtung', state: 'never', trail: 'unknown' })
    expectSame(path, rail)
  })

  it('as the law it became, by the law\'s class', () => {
    expect(pathOfAntrag(antrag('promulgated'), law('antrag', 408))).toEqual(pathOfLaw(law('antrag', 408)))
  })

  it('decided, or dealt with and nobody read how: Parlament reached, the Bundesgesetzblatt unknown', () => {
    for (const state of ['decided', 'ended'] as const) {
      const path = pathOfAntrag(antrag(state))
      // `decided` is also what a promulgated motion says while the Bundesgesetzblatt cannot be read, `ended` a rejected one.
      for (const e of [DECIDED, PROMULGATED, { houseStatus: '5', houseStatusText: 'Zurückgezogen' }]) expectSame(path, itemPage('A', 408, e))
      expect(drawn(path)).toBe('o?o *?o')
      expect(entryPathDe(path)).toBe('Erreicht: Parlament. Nicht erreicht: Regierungsvorlage. Unbekannt: Begutachtung, Bundesgesetzblatt.')
    }
  })

  it('decided, and the Bundesgesetzblatt read without its Kundmachung: ahead, as on its page', () => {
    const path = pathOfAntrag({ ...antrag('decided'), bgblRead: true })
    expectSame(path, itemPage('A', 408, DECIDED))
    expect(drawn(path)).toBe('o?o * o')
    expect(entryPathDe(path)).toBe('Erreicht: Parlament. Ausstehend: Bundesgesetzblatt. Nicht erreicht: Regierungsvorlage. Unbekannt: Begutachtung.')
    // The mark is no claim on any other state: a row dealt with, and nobody read how, stays unknown.
    expect(drawn(pathOfAntrag({ ...antrag('ended'), bgblRead: true }))).toBe('o?o *?o')
  })

  it('promulgated without its law\'s class: whether a draft of it was in Begutachtung is unknown', () => {
    const path = pathOfAntrag(antrag('promulgated'))
    for (const inr of [408, 372]) expectSame(path, itemPage('A', inr, PROMULGATED))
    expectSame(path, itemPage('A', 408, PROMULGATED, { withoutBegutachtung: true }))
    expect(drawn(path)).toBe('o?o X-*')
    expect(entryPathDe(path)).toBe('Erreicht: Parlament, Bundesgesetzblatt. Nicht erreicht: Regierungsvorlage. Unbekannt: Begutachtung.')
  })
})

describe('a treaty', () => {
  const treaty = (state: TreatyRow['state']): TreatyRow => ({
    gp: 'XXVIII', inr: 119, citation: '119 d.B.', title: 'Abkommen', date: '2025-06-12', parliamentUrl: `${PARLIAMENT}/XXVIII/I/119`,
    treatyKind: 'staatsvertrag', state, bgbl: state === 'promulgated' ? { number: 'BGBl. III Nr. 66/2026', date: '2026-06-05' } : null,
  })

  it('stands where its page says', () => {
    const e = { treaty: 'staatsvertrag' } as const
    expectWhole(pathOfTreaty(treaty('pending')), itemPage('I', 119, e))
    expectWhole(pathOfTreaty(treaty('approved')), itemPage('I', 119, { ...e, ...DECIDED }))
    expectWhole(pathOfTreaty(treaty('promulgated')), itemPage('I', 119, { ...e, ...DECIDED, bgblNumber: 'BGBl. III Nr. 66/2026' }))
    expectWhole(pathOfTreaty(treaty('lapsed')), itemPage('I', 119, { ...e, rvGpEnded: true }, { currentGp: 'XXIX' }))
  })

  it('dealt with, and its Kundmachung not found by our search: unknown, not awaited', () => {
    const path = pathOfTreaty(treaty('unlisted'))
    for (const e of [DECIDED, { ...DECIDED, bgblNumber: 'BGBl. III Nr. 66/2026' }]) expectSame(path, itemPage('I', 119, { treaty: 'staatsvertrag', ...e }))
    expect(drawn(path)).toBe('o?X-*?o')
    expect(entryPathDe(path)).toBe('Erreicht: Staatsvertrag, Parlament. Unbekannt: Begutachtung, Bundesgesetzblatt.')
  })
})

/* ------------------------------------------------------------------ *
 * The Länder
 * ------------------------------------------------------------------ */

describe('a Land\'s draft', () => {
  const land = (over: Partial<LandConsultation> = {}): LandConsultation => ({
    id: 'x', land: 'ooe', kind: 'gesetz', title: 'Oö. Gesetz', url: 'https://example.invalid', active: false, startedAt: '2026-01-05', deadline: '2026-02-16', documents: [], ...over,
  } as LandConsultation)
  const stage = (over: Partial<LandStage> = {}): LandStage => ({ station: 'rv', label: '', detail: null, date: '2026-03-01', ...over })
  const STEPS = [
    { date: '2026-03-01', label: 'Regierungsvorlage', documentName: { label: 'Regierungsvorlage' }, url: null, station: 'rv' as const },
    { date: '2026-04-09', label: 'Beschluss', url: null, station: 'parlament' as const },
  ]

  it('in Begutachtung, with the Land\'s own record and without', () => {
    const followed = land({ active: true, stage: null })
    expectWhole(pathOfLand(followed), landStations(followed, { statementCount: 4 }))
    expect(drawn(pathOfLand(followed))).toBe('X-* o o o')
    const unfollowed = land({ land: 'w', active: true })
    expectWhole(pathOfLand(unfollowed), landStations(unfollowed))
    expect(drawn(pathOfLand(unfollowed))).toBe('X-* o o o')
    const three = land({ land: 'w', kind: 'verordnung', active: true })
    expectWhole(pathOfLand(three), landStations(three, { statementCount: 0 }))
    expect(drawn(pathOfLand(three))).toBe('X-* o')
  })

  it('through the Landtag, by the Land\'s record, the page with its steps', () => {
    const waiting = land({ stage: null })
    expectWhole(pathOfLand(waiting), landStations(waiting))
    const inLandtag = land({ stage: stage() })
    expectWhole(pathOfLand(inLandtag), landStations(inLandtag, { steps: STEPS.slice(0, 1) }))
    const decided = land({ stage: stage({ station: 'parlament', date: '2026-04-09' }) })
    expectWhole(pathOfLand(decided), landStations(decided, { steps: STEPS }))
    const promulgated = land({ stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 41/2026', date: '2026-05-04' }) })
    expectWhole(pathOfLand(promulgated), landStations(promulgated, { steps: STEPS }))
    expect(drawn(pathOfLand(promulgated))).toBe('X-X-X-X-*')
  })

  it('a Verordnung found in the Landesgesetzblatt, and one Burgenland names itself', () => {
    const found = land({ land: 'sbg', kind: 'verordnung', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 129/2026', via: 'suche' }) })
    expectWhole(pathOfLand(found), landStations(found))
    expect(drawn(pathOfLand(found))).toBe('X-X-*')
    const named = land({ land: 'bgld', kind: 'verordnung', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 19/2025', date: null }) })
    expectWhole(pathOfLand(named), landStations(named, { enacted: { from: 'ris', by: 'landesregierung', decidedAt: '2025-04-24', route: null } }))
  })

  it('a Gesetz whose Landesgesetzblatt was made certain by its Vorlage', () => {
    const certain = land({ land: 'sbg', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 143/2026', via: 'suche', certainBy: 'vorlage' }) })
    expectWhole(pathOfLand(certain), landStations(certain, { steps: STEPS }))
    expect(pathOfLand(certain)).toHaveLength(5)
  })

  /** The page of a Gesetz whose Landesgesetzblatt RIS leads back to the Landtag (Burgenland, `LandEnacted`). */
  const enactedPage = (c: LandConsultation, route: LandEnacted['route'], steps = STEPS) =>
    landStations(c, { steps, enacted: { from: 'ris', by: 'landtag', decidedAt: '2026-04-09', route } })
  const BGBL_STAGE = stage({ station: 'bgbl', detail: 'LGBl. Nr. 19/2025', date: '2026-05-04' })

  it('no Kundmachung found, or the search did not answer: unknown, never awaited', () => {
    for (const lgblSearch of ['nicht-gefunden', 'widerlegt', 'vor-ris', 'nicht-abrufbar', undefined] as const) {
      const c = land({ land: 'w', kind: 'verordnung', lgblSearch })
      const path = pathOfLand(c)
      expectSame(path, landStations(c))
      expect(drawn(path)).toBe('X-*?o')
      expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung. Unbekannt: Landesgesetzblatt.')
      // A Gesetz: its page has the same five, and the same mark.
      const gesetz = land({ land: 'w', lgblSearch })
      expectWhole(pathOfLand(gesetz), landStations(gesetz))
      expect(drawn(pathOfLand(gesetz))).toBe('X-*?o?o?o')
    }
  })

  it('without a Frist the draft stands in Begutachtung, as on its page', () => {
    const c = land({ land: 't', kind: 'verordnung', deadline: undefined, fristUnknown: 'notPublished', lgblSearch: 'nicht-gefunden' } as unknown as Partial<LandConsultation>)
    const path = pathOfLand(c)
    expectSame(path, landStations(c))
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf. Derzeit: Begutachtung. Unbekannt: Landesgesetzblatt.')
  })

  it('a Gesetz whose Landtag only another reading would know: the Vorlage and the Landtag unknown too', () => {
    // Oberösterreich and Vorarlberg without their own record; Burgenland and Steiermark, whose page looks the Landtag up.
    for (const c of [
      land({ stage: 'unknown' }),
      land({ land: 'vbg', stage: undefined }),
      land({ land: 'vbg', stage: undefined, active: true }),
      land({ land: 'bgld', lgblSearch: 'nicht-gefunden' }),
      land({ land: 'stmk', lgblSearch: 'nicht-abrufbar' }),
    ]) {
      const path = pathOfLand(c)
      expectSame(path, landStations(c))
      expectSame(path, landStations({ ...c, stage: null }))
      expectSame(path, landStations({ ...c, stage: stage() }, { steps: STEPS.slice(0, 1) }))
      expect(drawn(path)).toBe('X-*?o?o?o')
    }
    expect(entryPathDe(pathOfLand(land({ stage: 'unknown' })))).toBe('Erreicht: Entwurf, Begutachtung. Unbekannt: Regierungsvorlage, Landtag, Landesgesetzblatt.')
    // Their Verordnungen do not go through the Landtag.
    expect(drawn(pathOfLand(land({ land: 'bgld', kind: 'verordnung', lgblSearch: 'nicht-gefunden' })))).toBe('X-*?o')
  })

  it('after a station of our own join: not found is unknown, never pending', () => {
    const vorlage = land({ land: 'ktn', stage: stage({ joined: true }), lgblSearch: 'nicht-gefunden' })
    expectSame(pathOfLand(vorlage), landStations(vorlage, { steps: STEPS.slice(0, 1) }))
    expect(drawn(pathOfLand(vorlage))).toBe('X-X-*?o?o')
    expect(entryPathDe(pathOfLand(vorlage))).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage. Unbekannt: Landtag, Landesgesetzblatt.')
    const decided = land({ land: 'ktn', stage: stage({ station: 'parlament', date: '2026-04-09', joined: true }), lgblSearch: 'nicht-gefunden' })
    expectSame(pathOfLand(decided), landStations(decided, { steps: STEPS }))
    expect(drawn(pathOfLand(decided))).toBe('X-X-X-*?o')
    expect(entryPathDe(pathOfLand(decided))).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage, Landtag. Unbekannt: Landesgesetzblatt.')
  })

  it('decided while the search for its Kundmachung did not answer: unknown, too', () => {
    const c = land({ stage: stage({ station: 'parlament', date: '2026-04-09' }), lgblSearch: 'nicht-abrufbar' })
    expectSame(pathOfLand(c), landStations(c, { steps: STEPS }))
    expect(drawn(pathOfLand(c))).toBe('X-X-X-*?o')
  })

  it('voted down in the Landtag: there, and the Landesgesetzblatt not reached, as on the page\'s bar', () => {
    const c = land({ land: 'bgld', stage: stage({ label: 'Im Landtag abgelehnt', date: '2026-04-09', refused: true }) })
    const rail = landStations(c, { steps: STEPS.slice(0, 1) })
    expect(rail[3]).toMatchObject({ id: 'parlament', state: 'current' })
    expect(rail[4]).toMatchObject({ id: 'bgbl', state: 'never' })
    expectSame(pathOfLand(c), rail, { reached: ['parlament'] })
    // The vote is the proof: a pale line and „Nicht erreicht", not the dotted line of what nobody can tell (until 29.12.2026).
    expect(drawn(pathOfLand(c))).toBe('X-X-X-* o')
    expect(entryPathDe(pathOfLand(c))).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage, Landtag. Nicht erreicht: Landesgesetzblatt.')
  })

  it('a Gesetz in the Landesgesetzblatt: the Landtag passed it, and how it came there only the page may know', () => {
    const named = land({ land: 'bgld', stage: BGBL_STAGE })
    const path = pathOfLand(named)
    for (const route of [{ kind: 'vorlage', number: '22-1', url: null }, { kind: 'antrag', number: '22-2', url: null }, null] as const) expectSame(path, enactedPage(named, route))
    expectSame(path, landStations(named, { steps: STEPS }))
    expect(drawn(path)).toBe('X-X?o?X-*')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung, Landtag, Landesgesetzblatt. Unbekannt: Regierungsvorlage.')
    // Found by the title search; the page has the Vorlage where RIS names it, or once the texts decided the find.
    for (const code of ['bgld', 'sbg', 'stmk', 'w'] as const) {
      const found = land({ land: code, stage: { ...BGBL_STAGE, via: 'suche' } })
      expectSame(pathOfLand(found), landStations(found))
      expectSame(pathOfLand(found), landStations({ ...found, stage: { ...BGBL_STAGE, via: 'suche', certainBy: 'vorlage' } }, { steps: STEPS }))
      expect(drawn(pathOfLand(found))).toBe('X-X?o?X-*')
    }
  })
})

describe('a Land\'s law without a draft', () => {
  const landLaw = (over: Partial<LandLaw> = {}): LandLaw => ({
    land: 'sbg', nr: 'LGBl. Nr. 144/2026', year: 2026, number: 144, typ: 'Landesgesetz', title: 'Gesetz', shortTitle: null, date: '2026-12-22', decidedAt: '2026-12-09',
    url: null, route: { kind: 'vorlage', number: '12', url: null }, begutachtung: { kind: 'none' }, registerCovers: true, ...over,
  })

  it('stands as on its page', () => {
    const steps = [{ date: '2026-12-09', label: 'Beschluss des Landtags', url: null, station: 'parlament' as const }]
    for (const l of [
      landLaw(),
      landLaw({ begutachtung: { kind: 'consulted', by: 'heading' } }),
      landLaw({ route: { kind: 'antrag', number: '80', url: null } }),
      landLaw({ route: null, begutachtung: { kind: 'silent', reason: 'unsupported' } }),
    ]) expectWhole(pathOfLandLaw(l), landLawStations(l, steps, []))
    expect(drawn(pathOfLandLaw(landLaw()))).toBe('o X-X-*')
  })

  it('keeps the way to the Landtag as a station where RIS does not state it', () => {
    const law = landLaw({ land: 't', route: null, begutachtung: { kind: 'silent', reason: 'unsupported' } })
    expect(landLawStations(law).slice(1).map((s) => [s.id, s.state])).toEqual([['rv', 'unknown'], ['parlament', 'done'], ['bgbl', 'done']])
    expect(landLawStations(law)[1]).toMatchObject({ name: 'Regierungsvorlage oder Initiativantrag', facts: ['Nicht im Monitor'], source: { label: 'beim Landtag nachsehen' } })
    expect(entryPathDe(pathOfLandLaw(law))).toBe('Erreicht: Landtag, Landesgesetzblatt. Unbekannt: Begutachtung, Regierungsvorlage oder Initiativantrag.')
  })

  it('says „Unbekannt" at its Begutachtung until the documents that decide it are read', () => {
    for (const reason of ['pending', 'unread'] as const) {
      const path = pathOfLandLaw(landLaw({ begutachtung: { kind: 'silent', reason } }))
      for (const begutachtung of [{ kind: 'consulted', by: 'heading' }, { kind: 'none' }, { kind: 'silent', reason: 'unread' }] as const) {
        expectSame(path, landLawStations(landLaw({ begutachtung })))
      }
      expect(drawn(path)).toBe('o?X-X-*')
      expect(entryPathDe(path)).toBe('Erreicht: Regierungsvorlage, Landtag, Landesgesetzblatt. Unbekannt: Begutachtung.')
    }
  })
})

describe('a Landtag\'s motion', () => {
  const motion = (state: LandAntrag['state']): LandAntrag => ({
    land: 'stmk', id: '1784-1', number: 'EZ 1784/1', period: 'XIX. GP', title: 'Gesetz', date: '2026-03-10', clubs: ['KPÖ'],
    state, stateLabel: 'Zuweisung an Ausschuss', stateDate: '2026-03-12', committee: null, url: 'https://example.invalid', lgbl: null,
  } as LandAntrag)

  /** The page a joined motion moves to: the law's, as RIS has it. */
  const lawPage = (route: LandLaw['route']) => landLawStations({
    land: 'stmk', nr: 'LGBl. Nr. 57/2026', date: '2026-07-01', decidedAt: '2026-06-09', route, begutachtung: { kind: 'silent', reason: 'unsupported' }, registerCovers: null,
  })
  const OWN_ROUTE = { kind: 'antrag', number: 'EZ 1784/1', url: null } as const
  const joined = (by: LandAntragJoin['by'], draftId: string | null = null): LandAntragJoin => ({ law: { year: 2026, number: 57 }, draftId, by })

  it('stands as on its page', () => {
    for (const state of ['open', 'committee', 'rejected', 'withdrawn', 'ended', 'promulgated'] as const) {
      expectWhole(pathOfLandAntrag(motion(state)), landAntragStations(motion(state), null))
    }
  })

  it('decided: it may be a law already, so the Landesgesetzblatt is unknown', () => {
    const path = pathOfLandAntrag(motion('decided'))
    expectSame(path, landAntragStations(motion('decided'), null), { reached: ['parlament'] })
    expect(drawn(path)).toBe('o?o *?o')
    expect(entryPathDe(path!)).toBe('Erreicht: Landtag. Nicht erreicht: Regierungsvorlage. Unbekannt: Begutachtung, Landesgesetzblatt.')
  })

  it('in a state the reader does not know: it does not look like one that ended in the Landtag', () => {
    const path = pathOfLandAntrag(motion('unknown'))
    expectSame(path, landAntragStations(motion('unknown'), null), { reached: ['parlament'] })
    expect(drawn(path)).toBe('o?o *?o')
    expect(drawn(pathOfLandAntrag(motion('ended')))).toBe('o?o *')
  })

  it('joined to a law, whose page it leads to: the law\'s way', () => {
    for (const by of ['route', 'key'] as const) {
      const path = pathOfLandAntrag(motion('promulgated'), joined(by))
      expectWhole(path, lawPage(OWN_ROUTE))
      expect(drawn(path)).toBe('o?X-X-*')
      expect(entryPathDe(path!)).toBe('Erreicht: Initiativantrag, Landtag, Landesgesetzblatt. Unbekannt: Begutachtung.')
    }
    // The register's own tie: RIS may name another way for the law, or none.
    const path = pathOfLandAntrag(motion('decided'), joined('register'))
    for (const route of [OWN_ROUTE, { kind: 'vorlage', number: 'EZ 1700/1', url: null } as const, null]) expectSame(path, lawPage(route))
    expect(drawn(path)).toBe('o?o?X-*')
    expect(entryPathDe(path!)).toBe('Erreicht: Landtag, Landesgesetzblatt. Unbekannt: Begutachtung, Regierungsvorlage.')
  })

  it('gets no strip where its law came of a draft: the page is the draft\'s, and no list draws the row', () => {
    const join = joined('route', 'stmk-1')
    expect(pathOfLandAntrag(motion('promulgated'), join)).toBeNull()
    expect(joinLandAntraege([motion('promulgated')], { stmk: { '1784-1': join } }, null)).toEqual({ antragOfLaw: new Map(), own: [] })
  })
})

/* ------------------------------------------------------------------ *
 * On the row, in words, and on every ground
 * ------------------------------------------------------------------ */

describe('the row carries its strip', () => {
  it('through the view of its kind, and into a hit of the search', () => {
    const d = row({ chain: chain() })
    expect(viewOfDraft(d).path).toEqual(pathOfDraft(d))
    expect(viewOfRow({ kind: 'me', key: 'x', draft: d }).path).toEqual(pathOfDraft(d))
    expect(hitOfEntry(viewOfLaw(law('antrag', 408))).path).toEqual(pathOfLaw(law('antrag', 408)))
  })
})

describe('entryPathDe', () => {
  it('names every station once, under what is true of it', () => {
    expect(entryPathDe(pathOfDraft(row({ active: true, chain: NO_VORLAGE }))!))
      .toBe('Erreicht: Entwurf. Derzeit: Begutachtung. Ausstehend: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
    // Awaited, and said so: the rail's „bisher keine Regierungsvorlage".
    expect(entryPathDe(pathOfDraft(row({ chain: NO_VORLAGE }))!))
      .toBe('Erreicht: Entwurf, Begutachtung. Ausstehend: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
    expect(entryPathDe(pathOfDraft(row({ gp: 'XXVII', chain: NO_VORLAGE }))!))
      .toBe('Erreicht: Entwurf, Begutachtung. Nicht erreicht: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
    expect(entryPathDe(pathOfLaw(law('antrag', 408, { consultation: 'unknown' }))))
      .toBe('Erreicht: Parlament, Bundesgesetzblatt. Nicht erreicht: Regierungsvorlage. Unbekannt: Begutachtung.')
  })

  it('speaks of a Land in the Land\'s words', () => {
    const c = { land: 'ooe', kind: 'gesetz', active: false, startedAt: '2026-01-05', deadline: '2026-02-16', stage: { station: 'rv', label: '', detail: null, date: '2026-03-01' } } as LandConsultation
    expect(entryPathDe(pathOfLand(c)!)).toBe('Erreicht: Entwurf, Begutachtung, Regierungsvorlage. Derzeit: Landtag. Ausstehend: Landesgesetzblatt.')
  })
})

describe('what a row cannot prove', () => {
  it('is drawn and said as unknown past the last station it knows, and never marked', () => {
    // The page's rail awaits the Vorlage; a row that read no list for it knows the Begutachtung and nothing after.
    const path = unknownAfter(page(), 'begutachtung')
    expect(path.map((d) => d.state)).toEqual(['done', 'done', 'unknown', 'unknown', 'unknown'])
    expect(path.find((d) => d.marked)?.id).toBe('begutachtung')
    expect(drawn(path)).toBe('X-*?o?o?o')
    expect(entryPathDe(path)).toBe('Erreicht: Entwurf, Begutachtung. Unbekannt: Regierungsvorlage, Parlament, Bundesgesetzblatt.')
  })

  it('leaves a way alone whose last known station is its last', () => {
    expect(unknownAfter(page(), 'bgbl')).toEqual(pathOfDraft(row({ chain: NO_VORLAGE })))
  })
})

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

describe('the strip\'s marks', () => {
  it('are the rail\'s small ones, and the component has none of its own', () => {
    const strip = read('app/components/entry/EntryPathStrip.vue')
    expect(strip).toContain('RAIL_DOT_SMALL[dotShapeOf(dot)]')
    expect(strip).toContain('RAIL_SEGMENT_SMALL[lineShapeOf(dot, next)]')
    expect(strip).not.toMatch(/\b(?:bg|border)-(?:ink|mark|fill|baseline|hairline)/)
  })

  it('stand in forced colours in the system colours the rail\'s stand in', () => {
    /** The colour a mark's ground keeps; null for a mark that is a border, which the window draws in its own. */
    const systemOf = (marks: Record<string, string>) =>
      Object.fromEntries(Object.entries(marks).map(([shape, classes]) => [shape, /(?:^| )forced-colors:bg-\[(\w+)\]/.exec(classes)?.[1] ?? null]))
    expect(systemOf(RAIL_DOT_SMALL)).toEqual({ marked: 'Highlight', reached: 'CanvasText', hollow: null })
    expect(systemOf(RAIL_SEGMENT_SMALL)).toEqual({ walked: 'CanvasText', pale: 'GrayText', unknown: null })
    expect(systemOf(RAIL_DOT_SMALL)).toEqual(systemOf(RAIL_DOT))
    expect(systemOf(RAIL_SEGMENT_SMALL)).toEqual(systemOf(RAIL_SEGMENT))
    for (const bordered of [RAIL_DOT_SMALL.hollow, RAIL_SEGMENT_SMALL.unknown]) expect(bordered).toMatch(/^border/)
  })
})

describe('contrast of the marks (WCAG 1.4.11: 3:1)', () => {
  const theme = read('app/assets/css/theme.css')

  type Rgb = readonly [number, number, number]
  const token = (name: string): Rgb => {
    const hex = new RegExp(`--color-${name}: #([0-9a-f]{6});`).exec(theme)?.[1]
    if (!hex) throw new Error(`no hex token --color-${name}`)
    return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb
  }
  const over = (top: Rgb, alpha: number, ground: Rgb): Rgb => top.map((c, i) => c * alpha + ground[i]! * (1 - alpha)) as unknown as Rgb
  const luminance = (c: Rgb) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as unknown as Rgb
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const contrast = (a: Rgb, b: Rgb) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
    return (hi + 0.05) / (lo + 0.05)
  }

  /** Every ground the strip can lie on (`EntryPathLine`): a white row or the page, at rest and hovered. */
  const hover = Number(/--color-hover: color-mix\(in srgb, var\(--color-ink\) (\d+)%/.exec(theme)![1]) / 100
  const grounds = [token('surface'), token('page')].flatMap((g) => [g, over(token('ink'), hover, g)])
  /** The colour that sets a mark off its ground: its border, else its filling. */
  const edgeOf = (classes: string): Rgb => {
    const colours = classes.split(' ').filter((c) => /^(border|bg)-(ink|ink-muted|fill-mid|baseline|hairline|mark|surface)$/.test(c))
    return token((colours.find((c) => c.startsWith('border-')) ?? colours[0]!).replace(/^(border|bg)-/, ''))
  }
  const worst = (c: Rgb) => Math.min(...grounds.map((g) => contrast(c, g)))

  it('holds for every dot and every line on every ground of the row', () => {
    expect(grounds).toHaveLength(4)
    for (const [shape, classes] of Object.entries({ ...RAIL_DOT_SMALL, ...RAIL_SEGMENT_SMALL })) {
      expect(worst(edgeOf(classes)), shape).toBeGreaterThanOrEqual(3)
    }
  })

  it('holds for the pale line under the pointer on the page\'s ground too, its lowest', () => {
    // 2.96:1 there until 29.12.2026, with `#88877f`; the grey went a step darker for it (theme.css).
    const [white, whiteHovered, page, pageHovered] = grounds.map((g) => contrast(edgeOf(RAIL_SEGMENT_SMALL.pale), g)) as [number, number, number, number]
    expect(Math.min(white, whiteHovered, page)).toBeGreaterThan(pageHovered)
    expect(pageHovered).toBeGreaterThanOrEqual(3)
  })

  it('would fail with the rail\'s own ring, which is why the hollow dot has an ink one', () => {
    expect(Math.max(...grounds.map((g) => contrast(token('baseline'), g)))).toBeLessThan(3)
  })

  it('parts the three dots inside their rings too', () => {
    expect(contrast(token('mark'), token('ink'))).toBeGreaterThanOrEqual(3)
    expect(contrast(token('surface'), token('ink'))).toBeGreaterThanOrEqual(3)
    // Yellow and white are not told apart by colour alone: the marked ring is twice as thick.
    expect(contrast(token('mark'), token('surface'))).toBeLessThan(3)
    expect(RAIL_DOT_SMALL.marked.split(' ')).toContain('border-2')
    expect(RAIL_DOT_SMALL.hollow.split(' ')).toContain('border')
  })
})

describe('the legend of the dots (`MethodEntryPath`)', () => {
  it('stands in the Methode of every full list that draws the strip and of the decided Anträge on /bund, with that list\'s word for a row', () => {
    // The Anliegen list had no Methode, and so no legend, until 29.12.2026; the Anträge on `/bund` had theirs without it.
    const legends: Record<string, string> = {
      'app/components/method/MethodEntwurfsliste.vue': 'entwurf',
      'app/pages/bund/index.vue': 'entwurf',
      'app/pages/bund/anliegen.vue': 'anliegen',
      'app/components/method/MethodEuFenster.vue': 'vorhaben',
      'app/components/method/MethodEuEci.vue': 'initiative',
      'app/components/method/MethodEuUmsetzung.vue': 'richtlinie',
      'app/pages/eu-recht/index.vue': 'rechtsakt',
    }
    for (const [file, item] of Object.entries(legends)) expect(read(file), file).toContain(`<MethodEntryPath item="${item}" />`)
    // And no noun the legend knows is left without its list.
    const nouns = [...read('app/components/method/MethodEntryPath.vue').matchAll(/^ {2}(\w+): \{ der:/gm)].map((m) => m[1]!)
    expect(nouns.sort()).toEqual([...new Set(Object.values(legends))].sort())
  })
})
