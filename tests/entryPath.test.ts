/**
 * The strip of a list's row against the rail of the page the row links to:
 * the same stations, in the same order, in the same state. The row side is
 * the row as the list delivers it, the page side the detail of the same item
 * through the page's own rail function, so a change to either alone fails
 * here. Ids, states, trail and the marked station only: the facts are the
 * rail's and the strip has none.
 *
 * And the row kinds that get no strip, because their data leaves a station
 * open; the sentence a screen reader hears; the contrast of every mark on
 * every ground, read from the component and the stylesheet.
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
  LandConsultation,
  LandLaw,
  LandStage,
  OpenVorlage,
  RisConsultation,
  TreatyRow,
} from '../shared/types'
import { assembleVorlageDetail, type VorlageContent } from '../server/utils/parliament/vorlageDetailAssembly'
import { deadlineGroundClass } from '../app/utils/deadlines'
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
import { landLawStations, landStations, markedStation, regulationStations, type Station, stations, vorlageStations } from '../app/utils/spine'
import { viewOfDraft, viewOfLaw, viewOfRow } from '../app/utils/entryView'
import { hitOfEntry } from '../app/utils/siteSearch'
import { draftSummary, risConsultation } from './helpers/builders'

/** The strip says what the rail says. `null` from the row fails: these rows have a way. */
function expectSame(path: EntryPath | null, rail: Station[]) {
  const marked = markedStation(rail)
  expect(path?.map(({ id, state, trail, marked: on }) => ({ id, state, trail: trail ?? null, marked: on })))
    .toEqual(rail.map((s) => ({ id: s.id, state: s.state, trail: s.trail ?? null, marked: s.id === marked })))
}

/** The strip as one line: `X` reached, `*` marked, `o` hollow; `-` ink, ` ` pale, `?` unknown between them. */
const drawn = (path: EntryPath | null) => path && path.map((d, i) => {
  const next = path[i + 1]
  return { marked: '*', reached: 'X', hollow: 'o' }[dotShapeOf(d)] + (next ? { reached: '-', pale: ' ', unknown: '?' }[lineShapeOf(d, next)] : '')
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
    expectSame(path, page({ active: true }))
    expect(drawn(path)).toBe('X-* o o o')
  })

  it('in Begutachtung with its Vorlage already in the house', () => {
    const path = pathOfDraft(row({ active: true, chain: chain() }))
    expectSame(path, page({ active: true, enactment: enactment() }))
    expect(drawn(path)).toBe('X-*-X-o o')
  })

  it('after its Frist without a Vorlage: awaited, not reached', () => {
    const path = pathOfDraft(row({ chain: NO_VORLAGE }))
    expectSame(path, page())
    // The rail's facts say „bisher keine Regierungsvorlage"; here the pale line says it.
    expect(drawn(path)).toBe('X-X * o o')
  })

  it('without a Vorlage when its period ended', () => {
    const path = pathOfDraft(row({ gp: 'XXVII', chain: NO_VORLAGE }))
    expectSame(path, page({ gpEnded: true }))
    expect(drawn(path)).toBe('X-* o o o')
  })

  it('with a Vorlage before the house, and one the period took with it', () => {
    expectSame(pathOfDraft(row({ chain: chain() })), page({ enactment: enactment() }))
    expectSame(pathOfDraft(row({ gp: 'XXVII', chain: chain({ rvGpEnded: true }) })), page({ gpEnded: true, enactment: enactment({ rvGpEnded: true }) }))
  })

  it('decided, and not promulgated by Parliament\'s own record', () => {
    const decided = enactment({ houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat', decidedAt: '2026-10-14' })
    expectSame(pathOfDraft(row({ chain: chain({ station: 'parlament', decidedAt: '2026-10-14' }) })), page({ enactment: decided }))
    const notPromulgated = { date: '2025-07-10', reason: 'formfehler', successorAntrag: null } as unknown as NonNullable<EnactmentInfo['notPromulgated']>
    const path = pathOfDraft(row({ chain: chain({ station: 'parlament', decidedAt: '2025-07-10', notPromulgated } as Partial<DraftChain>) }))
    expectSame(path, page({ enactment: enactment({ houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat', notPromulgated }) }))
    expect(drawn(path)).toBe('X-X-X-* o')
  })

  it('that became law', () => {
    const path = pathOfDraft(row({ chain: chain({ station: 'bgbl', bgblNumber: BGBL }) }))
    expectSame(path, page({ enactment: enactment({ bgblNumber: BGBL, houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat' }) }))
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
    expectSame(path, rail)
  })

  it('gets no strip where no list looked for its Vorlage, or the row does not say what the house did', () => {
    expect(pathOfDraft(row())).toBeNull()
    expect(pathOfDraft(row({ active: true }))).toBeNull()
    // Rejected, withdrawn, sent back and decided are one station in the row.
    expect(pathOfDraft(row({ chain: chain({ station: 'parlament' }) }))).toBeNull()
    // The Vorlage's row was not read: the house's part is unknown.
    expect(pathOfDraft(row({ chain: chain({ rvDate: null }) }))).toBeNull()
  })

  it('from the homepage\'s outcome: a law, and nothing where only the Vorlage is known', () => {
    const outcome = { rvCitation: '594 d.B.', bgblNumber: BGBL }
    expectSame(pathOfDraft(row(), outcome), page({ enactment: enactment({ bgblNumber: BGBL, houseStatus: '5', houseStatusText: 'Beschlossen im Bundesrat' }) }))
    expect(pathOfDraft(row(), { ...outcome, bgblNumber: null })).toBeNull()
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

  it('draws a Verordnung\'s three stations while its Frist runs and once it is promulgated', () => {
    const running = risConsultation({ ...ended, active: true })
    expectSame(pathOfRis(running), regulationStations(running, outcome('unbekannt')))
    expect(drawn(pathOfRis(running))).toBe('X-* o')
    const promulgated = risConsultation({ ...ended, outcome: outcome('kundgemacht') })
    expectSame(pathOfRis(promulgated), regulationStations(ended, outcome('kundgemacht')))
    expect(drawn(pathOfRis(promulgated))).toBe('X-X-*')
  })

  it('draws nothing where our search found no Kundmachung, or did not look', () => {
    for (const state of ['ausstehend', 'keine', 'unbekannt'] as const) expect(pathOfRis(risConsultation({ ...ended, outcome: outcome(state) }))).toBeNull()
    expect(pathOfRis(risConsultation({ ...ended }))).toBeNull()
  })

  it('draws nothing for a record whose page has no rail', () => {
    expect(pathOfRis(risConsultation({ kind: 'gesetz', active: true }))).toBeNull()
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
    expectSame(pathOfVorlage(open()), itemPage('I', 589, {}, { withoutBegutachtung: true }))
    expect(drawn(pathOfVorlage(open()))).toBe('o X-* o')
    expectSame(pathOfVorlage(open({ consultation: { kind: 'unknown' } })), itemPage('I', 589, {}))
    expect(drawn(pathOfVorlage(open({ consultation: { kind: 'unknown' } })))).toBe('o?X-* o')
  })

  it('a committee\'s motion enters in Parliament', () => {
    const motion = open({ kind: 'ausschussantrag', citation: '14 d.B.', parliamentUrl: `${PARLIAMENT}/XXVIII/I/14`, consultation: { kind: 'unknown' } })
    expectSame(pathOfVorlage(motion), itemPage('I', 14, {}))
    expect(drawn(pathOfVorlage(motion))).toBe('o?o * o')
  })

  it('gets no strip where it names a draft or the house has acted on it', () => {
    expect(pathOfVorlage(open({ consultation: { kind: 'draft', citation: '97/ME', path: '/bund/entwuerfe/XXVIII/97' } as unknown as OpenVorlage['consultation'] }))).toBeNull()
    expect(pathOfVorlage(open({ station: 'parlament' }))).toBeNull()
    expect(pathOfVorlage(open({ station: undefined }))).toBeNull()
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
    expectSame(pathOfLaw(law('rv', 589)), itemPage('I', 589, PROMULGATED, { withoutBegutachtung: true }))
    expect(drawn(pathOfLaw(law('rv', 589)))).toBe('o X-X-*')
    expectSame(pathOfLaw(law('antrag', 408)), itemPage('A', 408, PROMULGATED, { withoutBegutachtung: true }))
    expect(drawn(pathOfLaw(law('antrag', 408)))).toBe('o o X-*')
  })

  it('of the budget procedure, and of a class nobody could settle', () => {
    expectSame(pathOfLaw(law('rv', 589, { consultation: 'exempt' })), itemPage('I', 589, PROMULGATED, { budgetProcedure: true }))
    expectSame(pathOfLaw(law('rv', 589, { consultation: 'unknown' })), itemPage('I', 589, PROMULGATED))
  })

  it('with the committee\'s own Begutachtung (372/A)', () => {
    expectSame(pathOfLaw(law('antrag', 372, { consultation: 'committee' })), itemPage('A', 372, PROMULGATED))
  })
})

describe('a motion of the period\'s list', () => {
  const antrag = (state: AntragRow['state'], over: Partial<AntragRow> = {}): AntragRow => ({
    kind: 'initiativantrag', gp: 'XXVIII', inr: 408, citation: '408/A', title: 'Bundesvergabegesetz, Änderung', moverClubs: null, date: '2025-07-09',
    parliamentUrl: `${PARLIAMENT}/XXVIII/A/408`, state, bgbl: null, mergedWith: null, statementCount: null, statementCountState: 'unasked', ...over,
  } as AntragRow)

  it('before the house, rejected, withdrawn, miterledigt, and lapsed with its period', () => {
    const before = itemPage('A', 408, {})
    for (const state of ['open', 'pending', 'pending-unverified'] as const) expectSame(pathOfAntrag(antrag(state)), before)
    const ends = [
      ['rejected', 'Gesetzesvorschlag in zweiter Lesung abgelehnt'],
      ['withdrawn', 'Zurückgezogen'],
      ['merged', 'Miterledigt mit Bericht 1637 d.B.'],
    ] as const
    for (const [state, houseStatusText] of ends) expectSame(pathOfAntrag(antrag(state)), itemPage('A', 408, { houseStatus: '5', houseStatusText }))
    expectSame(pathOfAntrag(antrag('lapsed')), itemPage('A', 408, { rvGpEnded: true }, { currentGp: 'XXIX' }))
    // Standstill and rejection are drawn alike: no mark says how it ended.
    expect(drawn(pathOfAntrag(antrag('lapsed')))).toBe(drawn(pathOfAntrag(antrag('rejected'))))
  })

  /* THE KNOWN DIFFERENCE. The committee's own Begutachtung stands in the
     item's record, and the row of a motion before the house has not read
     it: the strip then says „unbekannt" where the page says it took place.
     The weaker word at that one station, never a claim the page denies. */
  it('says „unbekannt" where only the page has read the committee\'s Begutachtung', () => {
    const path = pathOfAntrag(antrag('pending'))!
    const rail = itemPage('A', 372, {})
    expect(rail[0]).toMatchObject({ id: 'begutachtung', state: 'done' })
    expect(path[0]).toMatchObject({ id: 'begutachtung', state: 'never', trail: 'unknown' })
    expect(path.slice(1).map((d) => d.state)).toEqual(rail.slice(1).map((s) => s.state))
  })

  it('as the law it became, by the law\'s class', () => {
    expect(pathOfAntrag(antrag('promulgated'), law('antrag', 408))).toEqual(pathOfLaw(law('antrag', 408)))
  })

  it('gets no strip where its end was not read', () => {
    for (const state of ['decided', 'ended', 'promulgated'] as const) expect(pathOfAntrag(antrag(state))).toBeNull()
  })
})

describe('a treaty', () => {
  const treaty = (state: TreatyRow['state']): TreatyRow => ({
    gp: 'XXVIII', inr: 119, citation: '119 d.B.', title: 'Abkommen', date: '2025-06-12', parliamentUrl: `${PARLIAMENT}/XXVIII/I/119`,
    treatyKind: 'staatsvertrag', state, bgbl: state === 'promulgated' ? { number: 'BGBl. III Nr. 66/2026', date: '2026-06-05' } : null,
  })

  it('stands where its page says', () => {
    const e = { treaty: 'staatsvertrag' } as const
    expectSame(pathOfTreaty(treaty('pending')), itemPage('I', 119, e))
    expectSame(pathOfTreaty(treaty('approved')), itemPage('I', 119, { ...e, ...DECIDED }))
    expectSame(pathOfTreaty(treaty('promulgated')), itemPage('I', 119, { ...e, ...DECIDED, bgblNumber: 'BGBl. III Nr. 66/2026' }))
    expectSame(pathOfTreaty(treaty('lapsed')), itemPage('I', 119, { ...e, rvGpEnded: true }, { currentGp: 'XXIX' }))
  })

  it('gets no strip for what only our search did not find', () => {
    expect(pathOfTreaty(treaty('unlisted'))).toBeNull()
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
    { date: '2026-03-01', label: 'Regierungsvorlage', url: null, station: 'rv' as const },
    { date: '2026-04-09', label: 'Beschluss', url: null, station: 'parlament' as const },
  ]

  it('in Begutachtung, with the Land\'s own record and without', () => {
    const followed = land({ active: true, stage: null })
    expectSame(pathOfLand(followed), landStations(followed, 4))
    expect(drawn(pathOfLand(followed))).toBe('X-* o o o')
    const three = land({ land: 'w', active: true })
    expectSame(pathOfLand(three), landStations(three, 0))
    expect(drawn(pathOfLand(three))).toBe('X-* o')
  })

  it('through the Landtag, by the Land\'s record, the page with its steps', () => {
    const waiting = land({ stage: null })
    expectSame(pathOfLand(waiting), landStations(waiting, null, []))
    const inLandtag = land({ stage: stage() })
    expectSame(pathOfLand(inLandtag), landStations(inLandtag, null, STEPS.slice(0, 1)))
    const decided = land({ stage: stage({ station: 'parlament', date: '2026-04-09' }) })
    expectSame(pathOfLand(decided), landStations(decided, null, STEPS))
    const promulgated = land({ stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 41/2026', date: '2026-05-04' }) })
    expectSame(pathOfLand(promulgated), landStations(promulgated, null, STEPS))
    expect(drawn(pathOfLand(promulgated))).toBe('X-X-X-X-*')
  })

  it('a Verordnung found in the Landesgesetzblatt, and one Burgenland names itself', () => {
    const found = land({ land: 'sbg', kind: 'verordnung', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 129/2026', via: 'suche' }) })
    expectSame(pathOfLand(found), landStations(found))
    expect(drawn(pathOfLand(found))).toBe('X-X-*')
    const named = land({ land: 'bgld', kind: 'verordnung', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 19/2025', date: null }) })
    expectSame(pathOfLand(named), landStations(named, null, null, [], 0, null, { from: 'ris', by: 'landesregierung', decidedAt: '2025-04-24', route: null }))
  })

  it('a Gesetz whose Landesgesetzblatt was made certain by its Vorlage', () => {
    const certain = land({ land: 'sbg', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 143/2026', via: 'suche', certainBy: 'vorlage' }) })
    expectSame(pathOfLand(certain), landStations(certain, null, STEPS))
    expect(pathOfLand(certain)).toHaveLength(5)
  })

  it('gets no strip where the row does not know the way', () => {
    // Its stage unknown, or the search did not answer.
    expect(pathOfLand(land({ stage: 'unknown' }))).toBeNull()
    expect(pathOfLand(land({ land: 'w', lgblSearch: 'nicht-abrufbar' }))).toBeNull()
    // Found by nobody is not „ausstehend".
    expect(pathOfLand(land({ land: 'w', lgblSearch: 'nicht-gefunden' }))).toBeNull()
    // A station our own join found: what follows is not found, never pending.
    expect(pathOfLand(land({ land: 'ktn', stage: stage({ joined: true } as Partial<LandStage>) }))).toBeNull()
    // The page may add the Vorlage and the Landtag, which the row does not have.
    expect(pathOfLand(land({ land: 'bgld', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 19/2025' }) }))).toBeNull()
    expect(pathOfLand(land({ land: 'sbg', stage: stage({ station: 'bgbl', detail: 'LGBl. Nr. 143/2026', via: 'suche' }) }))).toBeNull()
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
    ]) expectSame(pathOfLandLaw(l), landLawStations(l, steps, []))
    expect(drawn(pathOfLandLaw(landLaw()))).toBe('o X-X-*')
  })

  it('gets no strip until the documents that decide its Begutachtung are read', () => {
    for (const reason of ['pending', 'unread'] as const) expect(pathOfLandLaw(landLaw({ begutachtung: { kind: 'silent', reason } }))).toBeNull()
  })
})

describe('a Landtag\'s motion', () => {
  const motion = (state: LandAntrag['state']): LandAntrag => ({
    land: 'stmk', id: '1784-1', number: 'EZ 1784/1', period: 'XIX. GP', title: 'Gesetz', date: '2026-03-10', clubs: ['KPÖ'],
    state, stateLabel: 'Zuweisung an Ausschuss', stateDate: '2026-03-12', committee: null, url: 'https://example.invalid', lgbl: null,
  } as LandAntrag)

  it('stands as on its page, and gets no strip once it is joined, decided or unknown', () => {
    for (const state of ['open', 'committee', 'rejected', 'withdrawn', 'ended', 'promulgated'] as const) {
      expectSame(pathOfLandAntrag(motion(state)), landAntragStations(motion(state), null))
    }
    for (const state of ['decided', 'unknown'] as const) expect(pathOfLandAntrag(motion(state))).toBeNull()
    expect(pathOfLandAntrag(motion('promulgated'), { law: { year: 2026, number: 57 }, draftId: null, by: 'route' })).toBeNull()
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

describe('contrast of the marks (WCAG 1.4.11: 3:1)', () => {
  const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const theme = read('app/assets/css/theme.css')
  const strip = read('app/components/entry/EntryPathStrip.vue')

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

  /** Every ground the strip can lie on: each wash of the box, over a white row, the page, and either one hovered. */
  const hover = Number(/--color-hover: color-mix\(in srgb, var\(--color-ink\) (\d+)%/.exec(theme)![1]) / 100
  const under = [token('surface'), token('page')].flatMap((g) => [g, over(token('ink'), hover, g)])
  const grounds = Object.values(deadlineGroundClass).flatMap((cls) => {
    const [, name, alpha] = /^bg-([a-z0-9-]+?)(?:\/(\d+))?$/.exec(cls)!
    return under.map((g) => over(token(name!), alpha ? Number(alpha) / 100 : 1, g))
  })
  /** The classes of one mark, as the component has them. */
  const classesOf = (map: 'DOT' | 'LINE', key: string) =>
    new RegExp(`const ${map} = \\{[^}]*?${key}: '([^']+)'`).exec(strip)![1]!.split(' ')
  /** The colour that sets a mark off its ground: its border, else its filling. */
  const edgeOf = (classes: string[]): Rgb => {
    const colours = classes.filter((c) => /^(border|bg)-(ink|ink-muted|baseline|hairline|mark|surface)$/.test(c))
    return token((colours.find((c) => c.startsWith('border-')) ?? colours[0]!).replace(/^(border|bg)-/, ''))
  }
  const worst = (c: Rgb) => Math.min(...grounds.map((g) => contrast(c, g)))

  it('holds for every dot, the reached line and the unknown line on every ground of the box', () => {
    expect(grounds).toHaveLength(16)
    for (const [map, key] of [['DOT', 'marked'], ['DOT', 'reached'], ['DOT', 'hollow'], ['LINE', 'reached'], ['LINE', 'unknown']] as const) {
      expect(worst(edgeOf(classesOf(map, key))), `${map}.${key}`).toBeGreaterThanOrEqual(3)
    }
  })

  it('would fail with the rail\'s own ring, which is why the hollow dot has an ink one', () => {
    expect(Math.max(...grounds.map((g) => contrast(token('baseline'), g)))).toBeLessThan(3)
  })

  it('parts the three dots inside their rings too', () => {
    expect(contrast(token('mark'), token('ink'))).toBeGreaterThanOrEqual(3)
    expect(contrast(token('surface'), token('ink'))).toBeGreaterThanOrEqual(3)
    // Yellow and white are not told apart by colour alone: the marked ring is twice as thick.
    expect(contrast(token('mark'), token('surface'))).toBeLessThan(3)
    expect(classesOf('DOT', 'marked')).toContain('border-2')
    expect(classesOf('DOT', 'hollow')).toContain('border')
  })
})
