/**
 * The day opens a rail's line (`RailLine.day`): on every rail, from every
 * builder, the day a line is about stands in one place, and none of its
 * facts holds a date. Held over the recorded items and the states the
 * builders tell apart, so a change that writes a day into a fact again
 * fails here, whichever family it is in.
 *
 * What a fact may still date is a named phrase that says something of its
 * own (a deadline, a wait, a state holding since or from a day) and is
 * listed below with the reason.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AnliegenKind, BgblOutcome, DraftDetail, EnactmentInfo, LandAntrag, LandAntragState, LandConsultation, LandLaw, LandProcedureStep, LandStage, MotionPath, MotionRecord } from '../shared/types'
import type { EuActHead, EuActResponse, EuConsultation, EuInitiative, EuProcedure } from '../shared/types/eu'
import type { SparqlAnswer } from '../server/utils/eu/cellar'
import { parseProposalAnswer } from '../server/utils/eu/cellarVorschlag'
import { parseEciDetails } from '../server/utils/eu/eciRegister'
import { parseInitiative } from '../server/utils/eu/haveYourSay'
import { assembleAnliegenDetail, type AnliegenContent } from '../server/utils/parliament/anliegen'
import { findBundesratArrival, findBundesratDecisions, findBundesratObjection, findCommitteeDates, findCommitteeReport, findHouseDecisionDate } from '../server/utils/parliament/detailJson'
import { assembleVorlageDetail, type VorlageContent } from '../server/utils/parliament/vorlageDetailAssembly'
import { EU_PORTAL_STAGE_DE } from '../shared/utils/euPortal'
import { anliegenRail } from '../app/utils/anliegenView'
import { euBuergerinitiativeView } from '../app/utils/euBuergerinitiative'
import { euInitiativeView } from '../app/utils/euInitiative'
import { EU_RAIL_DE, euRailView } from '../app/utils/euRail'
import { euVorschlagView } from '../app/utils/euVorschlag'
import { landAntragStations } from '../app/utils/landAntraege'
import { landLawStations, landStations, regulationStations, stations, vorlageStations } from '../app/utils/spine'
import { stationLines, type RailFacts, type RailLine } from '../app/utils/rail'

const D = String.raw`\d{2}\.\d{2}\.\d{4}`

/** The dated phrases that are facts: each says something about its date that the line's day cannot. */
const PHRASES: Record<string, RegExp> = {
  'a deadline whose beginning is not known': new RegExp(`^Frist (?:bis|endete am) ${D}$`),
  'a wait in the Ausschuss': new RegExp(`^im Ausschuss seit ${D}$`),
  'a wait in the Bundesrat': new RegExp(`^im Bundesrat seit ${D}$`),
  'a wait for the Kundmachung': new RegExp(`^seit ${D} nicht kundgemacht$`),
  'a wait for the Ministerium': new RegExp(`^seit ${D} beim Ministerium$`),
  'the deadline an EU act sets its Member States': new RegExp(`^Umsetzungsfrist ${D}$`),
  'the state an EU act is in since or from a day': new RegExp(`^(?:in Kraft|wirksam|gilt) (?:seit|ab) ${D}$`),
  'the end of a window of the Commission': new RegExp(`^(?:${[EU_RAIL_DE.portal.proposalFeedback, ...Object.values(EU_PORTAL_STAGE_DE)].join('|')}) bis ${D}$`),
  'the last step the Cellar records, on no station of its own': new RegExp(`^letzter verzeichneter Schritt ${D}$`),
  'a petition held to be withdrawn from a day on': new RegExp(`^Gilt seit ${D} als zurückgezogen \\(§ 16 Abs\\. 5 GO-BR\\)$`),
}

/** A day, or a range of two: „21.10.2026", „21.10.–10.11.2026", „28.12.2026–08.01.2027", „18.09.2024 – 18.09.2025". */
const DAY = new RegExp(`^(?:${D}|\\d{2}\\.\\d{2}\\.(?:\\d{4})?\\s?–\\s?${D})$`)

const json = <T>(path: string): T => JSON.parse(readFileSync(new URL(`./fixtures/${path}`, import.meta.url), 'utf8')) as T
const recordings = (dir: string) => readdirSync(new URL(`./fixtures/${dir}/`, import.meta.url)).filter((f) => f.endsWith('.json'))

const TODAY = '2026-11-15'

/* ---- The Bund ---- */

const VOTE = { infavor: ['ÖVP', 'SPÖ'], against: ['FPÖ'], passed: true }
const enactment = (over: Partial<EnactmentInfo> = {}): EnactmentInfo => ({
  rvCitation: '526 d.B.', rvUrl: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/526', rvTextUrl: null, rvDate: '2026-05-20', furtherRv: [],
  bgblNumber: null, bgblRisUrl: null, amendedIn: [], committeeReport: null, plenaryAmendments: null,
  houseStatus: '2', houseStatusText: null, vote: null, filingOpen: true, rvGpEnded: false, notPromulgated: null, successor: null,
  ...over,
})
const REPORT = { label: '568 d.B.', url: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/568' }

/** A Vorlage at each step of its way, and the ways it can end. */
const ASSIGNED = enactment({ committeeAssignedAt: '2026-06-11' })
const REPORTED = enactment({ ...ASSIGNED, committeeReport: REPORT, committeeReportedAt: '2026-06-30', amendedIn: ['ausschuss'] })
const DECIDED = enactment({ ...REPORTED, houseStatus: '5', houseStatusText: 'Beschlossen im Nationalrat', decidedAt: '2026-07-07', filingOpen: false, vote: VOTE, amendedIn: ['ausschuss', 'plenum'] })
const AT_BUNDESRAT = enactment({ ...DECIDED, houseStatus: '4', filingOpen: true, bundesratArrivedAt: '2026-07-09' })
const THROUGH = enactment({ ...AT_BUNDESRAT, houseStatus: '5', filingOpen: false, bundesratDecidedAt: '2026-07-15', bundesratDecisions: [{ kind: 'kein-einspruch', date: '2026-07-15', vote: { einstimmig: true } }] })
const LAW = enactment({ ...THROUGH, bgblNumber: 'Bundesgesetzblatt I Nr. 90/2026', bgblDate: '2026-07-24' })
const REJECTED = enactment({ ...REPORTED, houseStatus: '5', houseStatusText: 'in dritter Lesung abgelehnt', decidedAt: '2026-07-07', filingOpen: false, vote: { ...VOTE, passed: false } })
const OBJECTED = (['beharrung', 'new-decision', 'pending', 'lapsed'] as const).map((outcome) => enactment({
  ...THROUGH, bundesratDecisions: undefined, bundesratObjection: { date: '2026-07-15', ebr: { citation: '600 d.B.', url: REPORT.url }, outcome, decidedAt: outcome === 'beharrung' || outcome === 'new-decision' ? '2026-09-23' : null },
}))
const WAYS = [enactment(), ASSIGNED, REPORTED, DECIDED, AT_BUNDESRAT, THROUGH, LAW, REJECTED, enactment({ rvDate: null }), ...OBJECTED]

const draft = (over: Partial<DraftDetail> = {}): DraftDetail => ({
  arrivedAt: '2026-04-01', deadline: '2026-04-29', active: false, gpEnded: false, handoff: null, textEvolution: [],
  statements: { total: 143, organisations: 40, privatePersons: 100, nonPublic: 3, organisationList: [] },
  enactment: null,
  ...over,
} as unknown as DraftDetail)

const MOTION: MotionPath = {
  motion: { citation: '1065/A', inr: 1065, title: 'Schulorganisationsgesetz, Änderung', einlangen: '2020-11-20', bgblNumber: 'Bundesgesetzblatt I Nr. 19/2021' },
  draftShare: 0.81, motionShare: 0.8, duringFrist: false,
}

const drafts = (): RailFacts[][] => [
  draft({ active: true, deadline: '2026-12-01', arrivedAt: '2026-11-03' }),
  draft({ active: true, deadline: '2026-12-01', arrivedAt: null as never }),
  draft({ arrivedAt: null as never }),
  draft({ deadline: null as never }),
  draft({ gpEnded: true }),
  draft({ handoff: { date: '2026-05-04' } as never }),
  draft({ gpEnded: true, motionPath: MOTION }),
  draft({ gpEnded: true, motionPath: MOTION, motionRecord: { kind: 'initiativantrag', textEvolution: [], enactment: LAW } as MotionRecord }),
  ...WAYS.map((e) => draft({ enactment: e })),
].map((d) => stations(d, { amendedLawCount: 3, rvStatementTotal: 2 }, TODAY))

/** Each recorded item with the days its own Verlauf gives, as the server reads them (`enactmentOfItem`). */
const vorlagen = (): RailFacts[][] => ['vorlage', 'einspruch'].flatMap((dir) => recordings(dir).flatMap((file) => {
  const content = json<{ content: VorlageContent }>(`${dir}/${file}`).content
  const [gp, ityp, nr] = file.replace('.json', '').split('-') as [string, 'I' | 'A', string]
  const root = { gp, ityp, inr: Number(nr) }
  const objection = findBundesratObjection(content.phase)
  const committee = findCommitteeDates(content.phase)
  const own = enactment({
    committeeAssignedAt: committee.assignedAt, committeeReport: findCommitteeReport(content.phase), committeeReportedAt: committee.reportedAt,
    decidedAt: findHouseDecisionDate(content.phase), bundesratArrivedAt: findBundesratArrival(content.phase), bundesratDecisions: findBundesratDecisions(content.phase),
    bundesratObjection: objection ? { date: objection.date, ebr: null, outcome: 'pending', decidedAt: null } : null,
  })
  return [own, ...WAYS].flatMap((e) => [true, false].map((withoutBegutachtung) => vorlageStations(assembleVorlageDetail({ root, content, enactment: e, currentGp: 'XXVIII', withoutBegutachtung }), {}, TODAY)))
}))

const verordnungen = (): RailFacts[][] => {
  const r = { startedAt: '2026-01-05', deadline: '2026-02-16', active: false }
  const outcome = (o: Partial<BgblOutcome>): BgblOutcome => ({ state: 'unbekannt', nummer: null, datum: null, url: null, days: null, ...o })
  return [
    regulationStations({ ...r, active: true }, outcome({ state: 'begutachtung' })),
    regulationStations({ ...r, startedAt: null }, null),
    ...(['unbekannt', 'ausstehend', 'keine'] as const).map((state) => regulationStations(r, outcome({ state }))),
    regulationStations(r, outcome({ state: 'kundgemacht', nummer: 'BGBl. II Nr. 50/2026', datum: '2026-03-20', days: 32 })),
  ]
}

const ANLIEGEN_KIND: Record<string, AnliegenKind> = { BI: 'buergerinitiative', PET: 'petition', I: 'volksbegehren' }
const anliegen = (): RailFacts[][] => recordings('anliegen').flatMap((file) => {
  const content = json<{ content: AnliegenContent }>(`anliegen/${file}`).content
  const parts = file.replace('.json', '').split('-')
  const root = parts[0] === 'BR'
    ? { gp: 'BR', kind: 'petition-bundesrat' as const, inr: Number(parts[3]) }
    : { gp: parts[0]!, kind: ANLIEGEN_KIND[parts[1]!]!, inr: Number(parts[2]) }
  const detail = assembleAnliegenDetail(root, content, { statements: 3, support: 24 })
  const withdrawn = { ...detail, course: { ...detail.course, withdrawnAt: '2026-03-02', transmission: null, committeeReport: null } }
  return [{ ...detail, periodEnded: false }, { ...detail, periodEnded: true }, withdrawn].map((d) => anliegenRail(d))
})

/* ---- The Länder ---- */

const stage = (station: LandStage['station'], o: Partial<LandStage> = {}): LandStage => ({ station, label: '', detail: null, date: null, ...o })
/** The words the Länder's readers put beside a stage's day (Kärnten, Oberösterreich, Tirol): the day once more. */
const LAND_STAGES: (LandStage | 'unknown' | null | undefined)[] = [
  undefined, null, 'unknown',
  stage('rv', { label: 'Regierungsvorlage', date: '2026-04-22' }),
  stage('rv', { detail: 'beschlossen am 22.04.2026', date: '2026-04-22', joined: true }),
  stage('rv', { detail: 'eingelangt am 22.04.2026', date: '2026-04-22' }),
  stage('rv', { detail: 'eingebracht am 22.04.2026', date: '2026-04-22' }),
  stage('parlament', { label: 'Im Landtag beschlossen', date: '2026-05-07' }),
  stage('parlament', { label: 'Im Landtag beschlossen', detail: 'einstimmig', date: '2026-05-07', joined: true }),
  stage('bgbl', { label: 'Kundgemacht', detail: 'LGBl. Nr. 44/2026', date: '2026-05-22' }),
]
const LAND_STEPS: LandProcedureStep[] = [
  { date: '2026-04-22', label: 'Regierungsvorlage', documentName: { label: 'Regierungsvorlage' }, url: null, station: 'rv' },
  { date: '2026-05-07', label: 'Beschluss des Landtages', url: null, station: 'parlament' },
  { date: '2026-05-22', label: 'Kundmachung, LGBl. Nr. 44/2026', url: null, station: 'bgbl' },
]
const land = (o: Partial<LandConsultation> = {}) => ({ land: 'ooe', kind: 'gesetz', active: false, startedAt: '2026-01-05', deadline: '2026-02-16', ...o }) as const
const landDrafts = (): RailFacts[][] => LAND_STAGES.flatMap((s) => [
  landStations(land({ stage: s }), { statementCount: 10 }),
  landStations(land({ stage: s }), { steps: LAND_STEPS }),
  landStations(land({ stage: s, startedAt: null, active: true }), { steps: LAND_STEPS }),
  landStations(land({ stage: s, furtherLaws: [{ title: 'Gesetz', url: 'https://example.org/2', vorlage: null, stage: stage('bgbl', { detail: 'LGBl. Nr. 73/2026', date: '2026-12-04' }) }] }), { steps: LAND_STEPS }),
])

const landLaws = (): RailFacts[][] => (['vorlage', 'antrag', null] as const).flatMap((kind) => [LAND_STEPS, []].map((steps) => landLawStations({
  land: 'sbg', route: kind ? { kind, number: '36', url: null } as LandLaw['route'] : null, decidedAt: '2026-05-07', nr: 'LGBl. Nr. 44/2026', date: '2026-05-22', begutachtung: { kind: 'consulted', by: 'heading' }, registerCovers: true,
}, steps)))

const LAND_ANTRAG_STATES: LandAntragState[] = ['open', 'committee', 'decided', 'rejected', 'withdrawn', 'ended', 'promulgated', 'unknown']
const landAntraege = (): RailFacts[][] => LAND_ANTRAG_STATES.flatMap((state) => (['2026-03-20', null] as const).map((stateDate) => landAntragStations({
  land: 'stmk', id: '1', number: 'EZ 1', period: 'XIX. GP', title: 'Gesetz', date: '2026-03-10', clubs: ['KPÖ'], state, stateLabel: 'Zuweisung an Ausschuss', stateDate, committee: null, url: 'https://example.org/1', lgbl: null,
} as unknown as LandAntrag, null)))

/* ---- The EU ---- */

const PROCEDURE: EuProcedure = {
  reference: '2022/0117(COD)', type: 'OLP', observatoryUrl: null,
  proposals: [{ reference: 'COM(2022) 177', celex: '52022PC0177', date: '2022-04-27', eurLexUrl: 'https://example.org' }],
  events: [
    { code: 'ADP_byCOM', date: '2022-04-28' }, { code: 'ADP_R1_POS_byEP', date: '2024-02-27' }, { code: 'APR_R1_byCONSIL', date: '2024-03-19' },
    { code: 'SIGN_byEP_CONSIL', date: '2024-04-11' }, { code: 'PUB_OJ', date: '2024-04-16' },
  ],
  otherEvents: 0,
} as EuProcedure
const publication = (stageName: string, type: string, reference: string, published: string, feedbackEnd: string | null) =>
  ({ stage: stageName, type, reference, published, feedbackEnd, feedbackCount: 31, feedbackStatus: feedbackEnd && feedbackEnd < TODAY ? 'CLOSED' : 'OPEN' })
const INITIATIVE: EuInitiative = {
  id: 19000, title: 'European standardisation', titleDe: null, actType: 'PROP_REG', url: 'https://example.org/19000_de',
  publications: [
    publication('PLANNING_WORKFLOW', 'CALL_FOR_EVIDENCE', 'Ares(2025)1', '2025-05-02', '2025-05-30'),
    publication('OPC_LAUNCHED', 'OPC_LAUNCHED', 'X', '2025-06-02', '2025-08-30'),
    publication('ADOPTION_WORKFLOW', 'PROP_REG', 'COM(2026)780', '2026-10-07', '2026-12-09'),
  ],
}
const CONSULTATION: EuConsultation = { state: 'gefunden', reference: 'COM(2026)780', initiative: INITIATIVE }
const euActs = (): RailFacts[][] => {
  const act = (kind: 'richtlinie' | 'verordnung', over: Partial<EuActHead> = {}) => ({
    celex: '32024L1069', kind, label: 'Rechtsakt', eurLexUrl: 'https://example.org', path: '/eu/x', adopted: '2024-04-11', title: null,
    transposition: kind === 'richtlinie' ? { deadline: '2026-05-07', otherDates: [], applicationDates: [] } : null, ...over,
  } as EuActHead)
  const view = (over: Partial<EuActResponse>) => euRailView({
    gp: 'XXVIII', window: { from: '2024-10-24', to: null }, builtAt: '2026-11-15T20:00:00Z', act: act('richtlinie'), implementing: [], restating: [], landsWithout: [],
    oj: { form: 'act', series: 'L', act: '2024/1069', date: '2024-04-16' }, eli: null,
    rail: { adoptedBy: 'parlament-rat', procedure: PROCEDURE, inForce: '2024-05-06', effective: null, applies: null, partialApplication: [] },
    measures: null, consultation: null, memberState: null, incomplete: [], ...over,
  } as EuActResponse, TODAY).stations
  return [
    view({}),
    view({ consultation: CONSULTATION }),
    view({ act: act('verordnung'), rail: { adoptedBy: 'rat', procedure: null, inForce: '2026-12-01', effective: null, applies: '2027-08-02', partialApplication: [] } as never }),
    view({ act: act('verordnung'), rail: { adoptedBy: 'rat', procedure: null, inForce: null, effective: '2024-05-06', applies: '2024-06-01', partialApplication: [] } as never }),
    view({ rail: null as never, oj: null }),
  ]
}
const euProposals = (): RailFacts[][] => recordings('eu-vorschlag').flatMap((file) => {
  const celex = file.replace(/^vorschlag-|\.json$/g, '')
  const proposal = parseProposalAnswer(json<SparqlAnswer>(`eu-vorschlag/${file}`), celex)!
  const reference = `COM(${celex.slice(1, 5)}) ${Number(celex.slice(7))}`
  return [CONSULTATION, { state: 'nicht-gefunden' as const, reference, exhaustive: true }].map((consultation) =>
    euVorschlagView({ reference, celex, eurLexUrl: 'https://example.org', proposal, acts: [], redirect: null, consultation }, TODAY).stations)
})
/** An initiative the Commission has adopted without a window on the act: told by the publication's own day. */
const ADOPTED: EuInitiative = { ...INITIATIVE, actType: 'REG_DEL', publications: [INITIATIVE.publications[0]!, publication('ADOPTION_WORKFLOW', 'REG_DEL', 'C(2026)1', '2026-10-07', null)] }
const euInitiatives = (): RailFacts[][] => [INITIATIVE, ADOPTED, parseInitiative(json('eu-portal/initiative-13192.json'))!].map((i) => euInitiativeView(i, TODAY).stations)
const euCitizens = (): RailFacts[][] => recordings('eu-eci').filter((f) => f.startsWith('details-')).map((f) => euBuergerinitiativeView(parseEciDetails(json(`eu-eci/${f}`)), TODAY).stations)

const FAMILIES: Record<string, () => RailFacts[][]> = {
  'a Ministerialentwurf': drafts,
  'a Vorlage, motion or treaty': vorlagen,
  'a draft of the RIS': verordnungen,
  'an Anliegen': anliegen,
  'a Land\'s draft': landDrafts,
  'a Land\'s law': landLaws,
  'a Land\'s motion': landAntraege,
  'an EU act': euActs,
  'an EU proposal': euProposals,
  'an EU initiative': euInitiatives,
  'a European Citizens\' Initiative': euCitizens,
}

const linesOf = (rails: RailFacts[][]): RailLine[] => rails.flat().flatMap(stationLines)
const phraseOf = (fact: string) => Object.keys(PHRASES).find((k) => PHRASES[k]!.test(fact))
/** The facts that hold a date and are no named phrase. */
const datedFacts = (lines: RailLine[]) => [...new Set(lines.flatMap((l) => l.facts).filter((f) => new RegExp(D).test(f) && !phraseOf(f)))]

describe('the day opens a rail\'s line', () => {
  it.each(Object.entries(FAMILIES))('%s: no fact holds a date, and the lines open with days', (_, rails) => {
    const lines = linesOf(rails())
    expect(datedFacts(lines)).toEqual([])
    const days = lines.map((l) => l.day).filter((d): d is string => d !== null)
    expect(days.length).toBeGreaterThan(0)
    expect([...new Set(days.filter((d) => !DAY.test(d)))]).toEqual([])
  })

  it('needs every phrase it lets through', () => {
    const facts = Object.values(FAMILIES).flatMap((rails) => linesOf(rails())).flatMap((l) => l.facts)
    expect(Object.keys(PHRASES).filter((k) => !facts.some((f) => PHRASES[k]!.test(f)))).toEqual([])
  })

  it('catches a day written into a fact again', () => {
    expect(datedFacts([{ day: null, facts: ['am 02.12.2026', 'im Ausschuss: Bericht am 02.12.2026', '17.11.2026, 7 Tage nach Fristende', '21.10.–10.11.2026', 'Frist bis 10.11.2026'] }]))
      .toEqual(['am 02.12.2026', 'im Ausschuss: Bericht am 02.12.2026', '17.11.2026, 7 Tage nach Fristende', '21.10.–10.11.2026'])
  })
})
