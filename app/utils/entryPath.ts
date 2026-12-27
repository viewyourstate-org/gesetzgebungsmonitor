/**
 * The way of a list's row in miniature: the stations of the page the row
 * links to, as dots in its Stand box (`EntryPathStrip`).
 *
 * THE RAIL DECIDES, THE ROW HAS TO PROVE IT. The stations, their order and
 * their states are the page rail's (`spine.ts`, `landAntraege.ts`), and
 * `tests/entryPath.test.ts` holds the two together. A row carries less than
 * its page, so every function here answers `null` where the row's own data
 * does not settle each dot: a hollow dot says „not reached", which is a
 * claim and needs proof. No strip claims nothing.
 *
 * A SEARCH THAT FOUND NOTHING PROVES NOTHING. A Verordnung or a Land's draft
 * whose Kundmachung our search did not find gets no strip: the row says
 * „Begutachtung abgeschlossen" there on purpose (`viewOfRis`), and the page
 * has the sentence that says whose search it was.
 *
 * Nothing sorts, filters or counts by it. Pure module: no Nuxt auto-imports.
 */
import type {
  AntragRow,
  ClosedOutcome,
  DraftChain,
  DraftSummary,
  FederalLaw,
  LandAntrag,
  LandAntragJoin,
  LandCode,
  LandConsultation,
  LandLaw,
  OpenVorlage,
  RisConsultation,
  TreatyRow,
} from '#shared/types'
import { budgetExemptReason } from '#shared/utils/budgetExempt'
import { draftStationLabel } from '#shared/utils/draftStations'
import { gpHasEnded } from '#shared/utils/gp'
import { vorlageOfParliamentUrl } from '#shared/utils/secondRound'
import { itemCopyDe } from './itemKind'
import { landAntragStations } from './landAntraege'
import { landLawStations, landStations, markedStation, regulationStations, type Station, type StationId } from './spine'

/** One station of the way: what the rail of the row's page knows of it, without its facts. */
export interface EntryPathDot {
  id: StationId
  name: string
  /**
   * The rail's state, or `unknown`: the row cannot say whether the text got
   * here (`unknownAfter`). A hollow dot at the end of a dotted line, and
   * „Unbekannt" to everyone who does not see it. Never „not reached": that
   * is a claim, and this is the lack of one.
   */
  state: Station['state'] | 'unknown'
  trail?: Station['trail']
  /** The station the text is on, by the rail's rule (`markedStation`). */
  marked: boolean
}

export type EntryPath = readonly EntryPathDot[]

const dotsOf = (stations: Station[]): EntryPath => {
  const marked = markedStation(stations)
  return stations.map(({ id, name, state, trail }) => ({ id, name, state, ...(trail ? { trail } : {}), marked: id === marked }))
}

/**
 * The way as far as it is proven: the rail's stations up to `last` as the
 * rail has them, every later one unknown. For a row that carries less than
 * its page, and for a rail that itself says nothing past a station
 * (`Station.joinEnd`). The mark stays on the proven part, by the rail's rule
 * (`markedStation`): nothing unknown is where the text stands.
 */
export function unknownAfter(stations: Station[], last: StationId): EntryPath {
  const end = stations.findIndex((s) => s.id === last)
  if (end < 0) return dotsOf(stations)
  return [
    ...dotsOf(stations.slice(0, end + 1)),
    ...stations.slice(end + 1).map(({ id, name }) => ({ id, name, state: 'unknown' as const, marked: false })),
  ]
}

/* ------------------------------------------------------------------ *
 * The Bund
 * ------------------------------------------------------------------ */

type State = Station['state']

const at = (id: StationId, name: string, state: State, trail?: Station['trail']): Station =>
  ({ id, name, state, facts: [], comparison: null, ...(trail ? { trail } : {}) })

const parlament = (state: State) => at('parlament', draftStationLabel('parlament', 'bund'), state)
const bgbl = (state: State) => at('bgbl', draftStationLabel('bgbl', 'bund'), state)
const rv = (state: State) => at('rv', draftStationLabel('rv'), state)

/** The three stations after a draft's Begutachtung. */
const after = (vorlage: State, house: State, gazette: State): Station[] => [rv(vorlage), parlament(house), bgbl(gazette)]

/** A draft without a Vorlage, by its stage record: another draft's names it (its way ends there), or none came yet, or none can. */
const withoutVorlage = (gp: string, named: string | undefined): Station[] =>
  named ? [rv('done')] : gpHasEnded(gp, null) ? after('never', 'never', 'never') : after('current', 'open', 'open')

/** What the chain proves after the Begutachtung (`laterStations`), null where it leaves the house open. */
function afterByChain(draft: DraftSummary, c: DraftChain): Station[] | null {
  if (!c.rvCitation) {
    // While the Frist runs the page looks at no motion.
    if (draft.active) return after('open', 'open', 'open')
    return c.bgblNumber ? after('never', 'done', 'done') : withoutVorlage(draft.gp, c.namedInRvCitation)
  }
  if (c.bgblNumber) return after('done', 'done', 'done')
  // Without the Vorlage's row in Parliament's list nobody read what the house did (`stationFor`).
  if (c.station === 'rv') return c.rvDate ? (c.rvGpEnded ? after('done', 'never', 'never') : after('done', 'current', 'open')) : null
  if (c.bundesratObjection) {
    if (c.bundesratObjection.outcome === 'pending') return after('done', 'current', 'open')
    return c.bundesratObjection.outcome === 'lapsed' ? after('done', 'done', 'never') : null
  }
  if (c.notPromulgated) return after('done', 'done', 'never')
  // Without a Beschluss the status alone stands here: rejected, withdrawn, sent back or decided are one word in it.
  return c.decidedAt ? after('done', 'done', 'open') : null
}

/** What the homepage's outcome proves; a Vorlage alone does not say what the house did with it. */
function afterByOutcome(gp: string, o: Pick<ClosedOutcome, 'rvCitation' | 'bgblNumber' | 'namedInRvCitation'>): Station[] | null {
  if (o.bgblNumber) return after(o.rvCitation ? 'done' : 'never', 'done', 'done')
  return o.rvCitation ? null : withoutVorlage(gp, o.namedInRvCitation)
}

/** A Ministerialentwurf. Null without a chain or an outcome: whether a Regierungsvorlage exists was not read, while the Frist runs too. */
export function pathOfDraft(draft: DraftSummary, outcome?: Parameters<typeof afterByOutcome>[1] | null): EntryPath | null {
  const later = outcome ? afterByOutcome(draft.gp, outcome) : draft.chain ? afterByChain(draft, draft.chain) : null
  return later && dotsOf([
    at('entwurf', 'Entwurf', 'done'),
    at('begutachtung', draftStationLabel('begutachtung'), draft.active ? 'current' : 'done'),
    ...later,
  ])
}

/** A record of RIS: a Verordnung alone has a rail on its page, and once its Frist is over a strip only with its Kundmachung. */
export function pathOfRis(c: RisConsultation): EntryPath | null {
  if (c.kind !== 'verordnung') return null
  const outcome = c.outcome ?? null
  return c.active || (outcome?.state === 'kundgemacht' && outcome.nummer) ? dotsOf(regulationStations(c, outcome)) : null
}

/**
 * The Begutachtung of an item that came without a draft, by the class its
 * row carries (`vorlageBegutachtung`). `unknown` is the weakest state: the
 * item's page can know more, where a motion carries drafts that were in
 * Begutachtung or the committee held its own.
 */
const begutachtungOf = (kind: FederalLaw['consultation']): Station => {
  const name = draftStationLabel('begutachtung')
  return kind === 'committee'
    ? at('begutachtung', name, 'done')
    : at('begutachtung', name, 'never', kind === 'unknown' ? 'unknown' : 'not-walked')
}

/** The Regierungsvorlage of an item: itself, or none because it is a motion (`noRvReasonDe`). */
const rvOf = (isVorlage: boolean): Station =>
  isVorlage ? rv('done') : at('rv', draftStationLabel('rv'), 'never', 'not-walked')

/**
 * An open Vorlage or motion. Null where it names a draft (the row links the
 * draft's page and does not say whether its Frist still runs) and where the
 * house has acted on it: decided and sent back are one word in the row.
 */
export function pathOfVorlage(v: OpenVorlage): EntryPath | null {
  const c = v.consultation.kind
  if (c === 'draft' || v.station !== 'rv') return null
  const item = vorlageOfParliamentUrl(v.parliamentUrl)
  const exempt = c === 'unknown' && item !== null && budgetExemptReason(item.gp, [{ ityp: 'I', inr: item.inr }], [v.title]) !== null
  return dotsOf([begutachtungOf(exempt ? 'exempt' : c), rvOf(v.kind === 'regierungsvorlage'), parlament('current'), bgbl('open')])
}

/** A federal law without a draft. */
export function pathOfLaw(law: FederalLaw): EntryPath {
  return dotsOf([begutachtungOf(law.consultation), rvOf(law.item.kind === 'rv'), parlament('done'), bgbl('done')])
}

/** The house and the Gazette by a motion's state; the states missing here do not settle them (`pathOfAntrag`). */
const ANTRAG_AFTER: Partial<Record<AntragRow['state'], readonly [State, State]>> = {
  open: ['current', 'open'],
  pending: ['current', 'open'],
  'pending-unverified': ['current', 'open'],
  rejected: ['done', 'never'],
  withdrawn: ['done', 'never'],
  merged: ['done', 'never'],
  // Reached the day it was brought in (`motionEntersParliament`), so „done", not „never".
  lapsed: ['done', 'never'],
}

/**
 * An Initiativantrag or a committee's motion. Null where the state leaves
 * the end open: `decided` is also what a promulgated motion says while the
 * Bundesgesetzblatt cannot be read, `ended` what one says whose end was not
 * read. A promulgated motion without its law's class came of a draft or is
 * not classed yet, and the row does not say which.
 */
export function pathOfAntrag(a: AntragRow, law?: FederalLaw | null): EntryPath | null {
  if (law) return pathOfLaw(law)
  const later = ANTRAG_AFTER[a.state]
  return later ? dotsOf([begutachtungOf('unknown'), rvOf(false), parlament(later[0]), bgbl(later[1])]) : null
}

const TREATY_AFTER: Partial<Record<TreatyRow['state'], readonly [State, State]>> = {
  pending: ['current', 'open'],
  approved: ['done', 'open'],
  promulgated: ['done', 'done'],
  lapsed: ['never', 'never'],
}

/** A treaty's Vorlage. `unlisted` says only what our search did not find. */
export function pathOfTreaty(t: TreatyRow): EntryPath | null {
  const later = TREATY_AFTER[t.state]
  const name = itemCopyDe({ itemKind: 'staatsvertrag', treatyKind: t.treatyKind }).word
  return later ? dotsOf([begutachtungOf('unknown'), at('rv', name, 'done'), parlament(later[0]), bgbl(later[1])]) : null
}

/* ------------------------------------------------------------------ *
 * The Länder
 * ------------------------------------------------------------------ */

/** Whose own record follows a Gesetz through the Landtag: a row of theirs without a stage was read without that record. */
const RECORDS_LANDTAG: readonly LandCode[] = ['ooe', 'vbg']

/**
 * Whose page of a Gesetz may draw more of the way to the Landesgesetzblatt
 * than the row has: Burgenland's from RIS (`LandEnacted`), Salzburg's once
 * the texts decided the find, Steiermark's from the Landtag's documents.
 */
const PAGE_ADDS_WAY: readonly LandCode[] = ['bgld', 'sbg', 'stmk']

/**
 * A Land's draft. Null where the row does not know how far it came: its
 * stage unknown, a source that did not answer, a station of our own join
 * (`joined`: what follows is not found, never pending), a search that found
 * nothing, and a Gesetz whose page may know more of its way.
 */
export function pathOfLand(c: LandConsultation): EntryPath | null {
  const s = c.stage
  const gesetz = c.kind === 'gesetz'
  if (s === 'unknown' || c.lgblSearch === 'nicht-abrufbar') return null
  if (!s) {
    const followed = s === null
    return followed || (c.active && !(gesetz && RECORDS_LANDTAG.includes(c.land))) ? dotsOf(landStations(c)) : null
  }
  if (s.station !== 'bgbl') return s.joined ? null : dotsOf(landStations(c))
  // The Vorlage it came as is evidenced: the text decided by it, or the Landtag's Beschluss on it.
  if (s.certainBy === 'vorlage' || s.certainBy === 'beschluss') {
    return dotsOf(landStations(c, null, [{ date: null, label: '', url: null, station: 'rv' }]))
  }
  if (gesetz && PAGE_ADDS_WAY.includes(c.land)) return null
  // Burgenland names a Verordnung's Landesgesetzblatt and nothing before it: no Landtag stands on its way (`LandEnacted`).
  if (c.land === 'bgld' && !s.via) {
    return dotsOf(landStations(c, null, null, [], 0, null, { from: 'land', by: 'landesregierung', decidedAt: '', route: null }))
  }
  return dotsOf(landStations(c))
}

/** A Landesgesetz without a draft, by the function of its page. Null while the Landtag's documents, which decide its Begutachtung, are not read. */
export function pathOfLandLaw(law: LandLaw): EntryPath | null {
  const b = law.begutachtung
  return b.kind === 'silent' && (b.reason === 'pending' || b.reason === 'unread') ? null : dotsOf(landLawStations(law))
}

/**
 * A Landtag's motion, by the function of its page. Null once it is joined to
 * a law (the page moves to the law's or the draft's), where the Landtag
 * decided it (it may be a law the join does not have yet) and where the
 * register's state is one the reader does not know.
 */
export function pathOfLandAntrag(a: LandAntrag, join?: LandAntragJoin | null): EntryPath | null {
  return join || a.state === 'decided' || a.state === 'unknown' ? null : dotsOf(landAntragStations(a, null))
}

/* ------------------------------------------------------------------ *
 * Drawing and words
 * ------------------------------------------------------------------ */

/**
 * Whether the text got to this station. `current` at the Vorlage or the
 * Gazette is the station the text waits for („bisher keine …"); at the
 * Begutachtung or in the house it is under way there. The rail says the
 * difference in its facts, the strip in the line that leads to the dot.
 */
const isUnderWay = (d: EntryPathDot): boolean => d.state === 'current' && (d.id === 'begutachtung' || d.id === 'parlament')
const isReached = (d: EntryPathDot): boolean => d.state === 'done' || isUnderWay(d)

/** How a dot is drawn: the rail's three (`SpineRail`). */
export const dotShapeOf = (d: EntryPathDot): 'marked' | 'reached' | 'hollow' =>
  d.marked ? 'marked' : d.state === 'done' ? 'reached' : 'hollow'

/** The line from one dot to the next, as the rail's `railOf`. */
export const lineShapeOf = (d: EntryPathDot, next: EntryPathDot): 'reached' | 'pale' | 'unknown' =>
  d.trail === 'unknown' || next.state === 'unknown' ? 'unknown' : d.trail !== 'not-walked' && isReached(next) ? 'reached' : 'pale'

/** The strip in one sentence per state, for everyone who does not see it: the rail's words, the stations' names. */
export function entryPathDe(path: EntryPath): string {
  const said = (lead: string, of: (d: EntryPathDot) => boolean): string | null => {
    const names = path.filter(of).map((d) => d.name)
    return names.length ? `${lead}: ${names.join(', ')}.` : null
  }
  return [
    said('Erreicht', (d) => d.state === 'done'),
    said('Derzeit', isUnderWay),
    said('Ausstehend', (d) => d.state === 'open' || (d.state === 'current' && !isUnderWay(d))),
    said('Nicht erreicht', (d) => d.state === 'never' && d.trail !== 'unknown'),
    said('Unbekannt', (d) => d.trail === 'unknown' || d.state === 'unknown'),
  ].filter((s) => s !== null).join(' ')
}
