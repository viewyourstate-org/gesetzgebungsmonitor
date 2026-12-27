/**
 * The way of a list's row in miniature: the stations of the page the row
 * links to, as dots in its Stand box (`EntryPathStrip`).
 *
 * THE RAIL DECIDES, THE ROW DRAWS WHAT IT CAN PROVE. The stations, their
 * order and their states are the page rail's (`spine.ts`,
 * `landAntraege.ts`; for an Anliegen and the EU's items the rails of their
 * own, at the end of this file), and `tests/entryPath.test.ts` and
 * `tests/entryPathOther.test.ts` hold the two together: a dot here is the
 * page's dot, or unknown. A row carries less than its
 * page, and a row whose page has a station bar has its strip all the same
 * (maintainer, 27.12.2026): what the row's own data does not settle is drawn
 * `unknown`, never left out and never drawn as not reached or as awaited,
 * which are claims and need proof. Until that day such a row had no strip
 * at all („No strip claims nothing"); but the lists then showed rows with
 * one beside rows without, and nothing said why it was missing.
 *
 * WHERE THE HOUSE WAS REACHED AND NOTHING MORE IS SAID, the station is
 * `done`: „Erreicht" is true whether the text is through, voted down or back
 * in committee, „Derzeit" would not be. The yellow mark follows the rail's
 * rule over what is proven (`markedStation`); an unknown station never has
 * it.
 *
 * A SEARCH THAT FOUND NOTHING PROVES NOTHING. The Landesgesetzblatt our
 * search did not find is unknown on a Land's row, never awaited: the page
 * has the sentence that says whose search it was, the strip has none.
 *
 * `null` is left for a row whose page has no station bar, and for a row that
 * leads to another item's page and does not say where that one stands
 * (`pathOfVorlage`, `pathOfLandAntrag`).
 *
 * Nothing sorts, filters or counts by it. Pure module: no Nuxt auto-imports.
 */
import type {
  AnliegenRow,
  AnliegenState,
  AntragRow,
  ClosedOutcome,
  DraftChain,
  DraftSummary,
  EciOpenRow,
  EuActHead,
  EuAdoptedBy,
  FederalLaw,
  LandAntrag,
  LandAntragJoin,
  LandCode,
  LandConsultation,
  LandLaw,
  OpenVorlage,
  RisConsultation,
  SearchVorlage,
  TreatyRow,
} from '#shared/types'
import { budgetExemptReason } from '#shared/utils/budgetExempt'
import { draftStationLabel } from '#shared/utils/draftStations'
import { euActAdopter } from '#shared/utils/eu'
import { gpHasEnded } from '#shared/utils/gp'
import { vorlageOfParliamentUrl } from '#shared/utils/secondRound'
import type { AnliegenStepId } from './anliegenView'
import type { EuInitiativeTrack } from './euInitiative'
import type { EuRailStationId } from './euRail'
import { itemCopyDe } from './itemKind'
import { landAntragStations } from './landAntraege'
import { landLawStations, landStations, markedStation, risStations, type Station, type StationId } from './spine'

/** One station of the way: what the rail of the row's page knows of it, without its facts. */
export interface EntryPathDot {
  /** The station's id on its rail: `SpineRail`'s, an Anliegen's (`AnliegenRail`) or the EU's (`EuRail`). */
  id: StationId | AnliegenStepId | EuRailStationId
  name: string
  /**
   * The rail's state, or `unknown`: the row cannot say whether the text got
   * here. A hollow dot at the end of a dotted line, and „Unbekannt" to
   * everyone who does not see it. Never „not reached": that is a claim, and
   * this is the lack of one.
   */
  state: Station['state'] | 'unknown'
  trail?: Station['trail']
  /** The station the text is on, by the rail's rule (`markedStation`). */
  marked: boolean
}

export type EntryPath = readonly EntryPathDot[]

/** A station as a row has it: the rail's, or one it cannot vouch for. */
type RowStation = Omit<Station, 'state'> & { state: EntryPathDot['state'] }

/** The dots of a way. The mark is the rail's rule (`markedStation`) over what is proven: nothing unknown is where the text stands. */
const dotsOf = (stations: readonly RowStation[]): EntryPath => {
  const marked = markedStation(stations.filter((s): s is Station => s.state !== 'unknown'))
  return stations.map(({ id, name, state, trail }) => ({ id, name, state, ...(trail && state !== 'unknown' ? { trail } : {}), marked: id === marked }))
}

/** The stations with those named here in another state than the rail's: unknown, or reached and no more. */
const withState = (stations: readonly RowStation[], state: 'unknown' | 'done', ids: readonly StationId[]): RowStation[] =>
  stations.map((s) => (ids.includes(s.id) ? { ...s, state } : s))

/**
 * The way as far as it is proven: the rail's stations up to `last` as the
 * rail has them, every later one unknown. For a row that carries less than
 * its page, and for a rail that itself says nothing past a station
 * (`Station.joinEnd`).
 */
export function unknownAfter(stations: readonly RowStation[], last: StationId): EntryPath {
  const end = stations.findIndex((s) => s.id === last)
  return dotsOf(end < 0 ? stations : withState(stations, 'unknown', stations.slice(end + 1).map((s) => s.id)))
}

/* ------------------------------------------------------------------ *
 * The Bund
 * ------------------------------------------------------------------ */

type State = EntryPathDot['state']

const at = (id: StationId, name: string, state: State, trail?: Station['trail']): RowStation =>
  ({ id, name, state, facts: [], comparison: null, ...(trail ? { trail } : {}) })

const parlament = (state: State) => at('parlament', draftStationLabel('parlament', 'bund'), state)
const bgbl = (state: State) => at('bgbl', draftStationLabel('bgbl', 'bund'), state)
const rv = (state: State) => at('rv', draftStationLabel('rv'), state)

/** The three stations after a draft's Begutachtung. */
const after = (vorlage: State, house: State, gazette: State): RowStation[] => [rv(vorlage), parlament(house), bgbl(gazette)]

/** A draft without a Vorlage, by its stage record: another draft's names it (its way ends there), or none came yet, or none can. */
const withoutVorlage = (gp: string, named: string | undefined): RowStation[] =>
  named ? [rv('done')] : gpHasEnded(gp, null) ? after('never', 'never', 'never') : after('current', 'open', 'open')

/** What the chain proves after the Begutachtung (`laterStations`). */
function afterByChain(draft: DraftSummary, c: DraftChain): RowStation[] {
  if (!c.rvCitation) {
    // While the Frist runs the page looks at no motion.
    if (draft.active) return after('open', 'open', 'open')
    return c.bgblNumber ? after('never', 'done', 'done') : withoutVorlage(draft.gp, c.namedInRvCitation)
  }
  if (c.bgblNumber) return after('done', 'done', 'done')
  if (c.station === 'rv') {
    // Without the Vorlage's row in Parliament's list nobody read what the house did (`stationFor`).
    if (!c.rvDate) return after('done', 'unknown', 'unknown')
    return c.rvGpEnded ? after('done', 'never', 'never') : after('done', 'current', 'open')
  }
  if (c.bundesratObjection) {
    const { outcome } = c.bundesratObjection
    if (outcome === 'pending') return after('done', 'current', 'open')
    // The Bundesrat objects to a Beschluss, so the house was reached. What followed the Einspruch, the row does not carry.
    return after('done', 'done', outcome === 'lapsed' ? 'never' : 'unknown')
  }
  if (c.notPromulgated) return after('done', 'done', 'never')
  if (c.decidedAt) return after('done', 'done', 'open')
  /* Without a Beschluss the status alone stands here: rejected, withdrawn,
     dealt with elsewhere, decided and sent back to the committee are one word
     in it. Each was in the house; how it goes on, or went, is not in the row.
     One the period took with it while back in committee stands on its page as
     not reached there (2049 d.B., GP XXVII), so of an ended period the
     Vorlage alone is proven. */
  return c.rvGpEnded ? after('done', 'unknown', 'unknown') : after('done', 'done', 'unknown')
}

/** What the homepage's outcome proves; a Vorlage alone does not say what the house did with it. */
function afterByOutcome(gp: string, o: Pick<ClosedOutcome, 'rvCitation' | 'bgblNumber' | 'namedInRvCitation'>): RowStation[] {
  if (o.bgblNumber) return after(o.rvCitation ? 'done' : 'never', 'done', 'done')
  return o.rvCitation ? after('done', 'unknown', 'unknown') : withoutVorlage(gp, o.namedInRvCitation)
}

/**
 * A Ministerialentwurf. Without a chain and without an outcome (the station
 * map not read in time, a period whose drafts are not linked, a draft carried
 * over from the last one) nobody looked for a Regierungsvorlage, and nothing
 * after the Begutachtung is known. While the Frist runs too: a Vorlage can
 * be in the house before it ends.
 */
export function pathOfDraft(draft: DraftSummary, outcome?: Parameters<typeof afterByOutcome>[1] | null): EntryPath {
  return dotsOf([
    at('entwurf', 'Entwurf', 'done'),
    at('begutachtung', draftStationLabel('begutachtung'), draft.active ? 'current' : 'done'),
    ...(outcome ? afterByOutcome(draft.gp, outcome) : draft.chain ? afterByChain(draft, draft.chain) : after('unknown', 'unknown', 'unknown')),
  ])
}

/**
 * A record of RIS, by the function of its page. Null for an untyped one,
 * whose page draws no way either.
 *
 * Once the Frist is over, only a Kundmachung that was found settles what
 * lies past the Begutachtung; without one the way is unknown from there
 * (27.12.2026; until then such a row had no strip). A law's page stops there
 * too (`risLawStations`). A Verordnung's page marks the Bundesgesetzblatt
 * and says in a sentence how far our search reaches, `ausstehend` as well as
 * `keine`; the strip has one word for it, „Ausstehend", which would say in
 * every such row what the column leaves to the page on purpose
 * (`viewOfRis`). So its mark stays on the Begutachtung.
 */
export function pathOfRis(c: RisConsultation): EntryPath | null {
  const rail = risStations(c, c.outcome)
  if (!rail.length) return null
  // A Verordnung's only: the search reads Teil II, where no law is promulgated (`getBgblOutcomesForGp`).
  const promulgated = c.kind === 'verordnung' && c.outcome?.state === 'kundgemacht' && c.outcome.nummer !== null
  return c.active || promulgated ? dotsOf(rail) : unknownAfter(rail, 'begutachtung')
}

/**
 * The Begutachtung of an item that came without a draft, by the class its
 * row carries (`vorlageBegutachtung`). `unknown` is the weakest state: the
 * item's page can know more, where a motion carries drafts that were in
 * Begutachtung or the committee held its own.
 */
const begutachtungOf = (kind: FederalLaw['consultation']): RowStation => {
  const name = draftStationLabel('begutachtung')
  return kind === 'committee'
    ? at('begutachtung', name, 'done')
    : at('begutachtung', name, 'never', kind === 'unknown' ? 'unknown' : 'not-walked')
}

/** The Regierungsvorlage of an item: itself, or none because it is a motion (`noRvReasonDe`). */
const rvOf = (isVorlage: boolean): RowStation =>
  isVorlage ? rv('done') : at('rv', draftStationLabel('rv'), 'never', 'not-walked')

/**
 * An open Vorlage or motion. Decided, before the Bundesrat and sent back to
 * the committee are one word in the row (`OpenVorlage.station`): each was in
 * the house, so Parlament is reached. The Bundesgesetzblatt is ahead in all
 * three, because the list holds only items still in their procedure.
 *
 * Null where it names a draft: the row leads to the draft's page and does not
 * say whether that one's Frist still runs, which is where the text would
 * stand. No list draws such a row: the draft's own stands for it
 * (`viewAdmitsOpenVorlage`).
 */
export function pathOfVorlage(v: OpenVorlage): EntryPath | null {
  const c = v.consultation.kind
  if (c === 'draft') return null
  const item = vorlageOfParliamentUrl(v.parliamentUrl)
  const exempt = c === 'unknown' && item !== null && budgetExemptReason(item.gp, [{ ityp: 'I', inr: item.inr }], [v.title]) !== null
  return dotsOf([begutachtungOf(exempt ? 'exempt' : c), rvOf(v.kind === 'regierungsvorlage'), parlament(v.station === 'rv' ? 'current' : 'done'), bgbl('open')])
}

/** A federal law without a draft. */
export function pathOfLaw(law: FederalLaw): EntryPath {
  return dotsOf([begutachtungOf(law.consultation), rvOf(law.item.kind === 'rv'), parlament('done'), bgbl('done')])
}

/** The house and the Gazette by a motion's state. */
const ANTRAG_AFTER: Record<AntragRow['state'], readonly [State, State]> = {
  open: ['current', 'open'],
  pending: ['current', 'open'],
  'pending-unverified': ['current', 'open'],
  rejected: ['done', 'never'],
  withdrawn: ['done', 'never'],
  merged: ['done', 'never'],
  // Reached the day it was brought in (`motionEntersParliament`), so „done", not „never".
  lapsed: ['done', 'never'],
  // Also what a promulgated motion says while the Bundesgesetzblatt cannot be read; ahead where it was read (`pathOfAntrag`).
  decided: ['done', 'unknown'],
  // Dealt with, and how was not read: through, or never to be promulgated.
  ended: ['done', 'unknown'],
  promulgated: ['done', 'done'],
}

/**
 * An Initiativantrag or a committee's motion, its Begutachtung by the class
 * of the law it became. A promulgated motion without that class came of a
 * draft or is not classed yet, and the row does not say which.
 */
export function pathOfAntrag(a: AntragRow, law?: FederalLaw | null): EntryPath {
  if (law) return pathOfLaw(law)
  const [house, gazette] = ANTRAG_AFTER[a.state]
  // Decided, and the Gazette read without a Kundmachung of it (`AntragRow.bgblRead`): ahead, as its page says („ausstehend").
  const ahead = a.state === 'decided' && a.bgblRead === true
  return dotsOf([begutachtungOf('unknown'), rvOf(false), parlament(house), bgbl(ahead ? 'open' : gazette)])
}

const TREATY_AFTER: Record<TreatyRow['state'], readonly [State, State]> = {
  pending: ['current', 'open'],
  approved: ['done', 'open'],
  promulgated: ['done', 'done'],
  lapsed: ['never', 'never'],
  // Dealt with in a period that is over; its Kundmachung is what our search did not find.
  unlisted: ['done', 'unknown'],
}

/** A treaty's Vorlage. */
export function pathOfTreaty(t: TreatyRow): EntryPath {
  const [house, gazette] = TREATY_AFTER[t.state]
  const name = itemCopyDe({ itemKind: 'staatsvertrag', treatyKind: t.treatyKind }).word
  return dotsOf([begutachtungOf('unknown'), at('rv', name, 'done'), parlament(house), bgbl(gazette)])
}

/* ------------------------------------------------------------------ *
 * The Länder
 * ------------------------------------------------------------------ */

/** Whose own record follows a Gesetz through the Landtag: a row of theirs without a stage was read without that record. */
const RECORDS_LANDTAG: readonly LandCode[] = ['ooe', 'vbg']

/** Whose page of a Gesetz looks up the Landtag itself, which the list does not (`LandReader.chain`). */
const PAGE_READS_LANDTAG: readonly LandCode[] = ['bgld', 'stmk']

/**
 * Whose page of a Gesetz may draw more of the way to the Landesgesetzblatt
 * than the row has: Burgenland's from RIS (`LandEnacted`), Steiermark's from
 * the Landtag's documents, Salzburg's once the texts decided the find.
 */
const PAGE_ADDS_WAY: readonly LandCode[] = [...PAGE_READS_LANDTAG, 'sbg']

/**
 * A Land's draft. Unknown are: everything after the Begutachtung where the
 * row has no stage, or one the reader did not know (a record that was not
 * read, a search that did not answer or found nothing); everything after a
 * station of our own join (`joined`) and after a Landtag that voted the
 * Vorlage down, where the page's rail says no more either (`joinEnd`); and
 * the two stations before a Landesgesetzblatt that the page may add.
 */
export function pathOfLand(c: LandConsultation): EntryPath {
  const s = c.stage
  const gesetz = c.kind === 'gesetz'
  if (!s || s === 'unknown') {
    const recorded = gesetz && RECORDS_LANDTAG.includes(c.land)
    // Read in the Land's own record, where nothing came yet; or its Frist runs, and the Landesgesetzblatt is ahead.
    if (s === null || (s === undefined && c.active && !recorded)) return dotsOf(landStations(c))
    // The Vorlage and the Landtag are drawn where the page may have them (`stage: null` is the rail with all five).
    const five = recorded || (gesetz && PAGE_READS_LANDTAG.includes(c.land))
    return unknownAfter(landStations(five ? { ...c, stage: null } : c), 'begutachtung')
  }
  if (s.station !== 'bgbl') {
    const rail = landStations(c)
    // Voted on, so the Landtag was reached; the page's bar ends there (`joinEnd`).
    if (s.refused) return unknownAfter(withState(rail, 'done', ['parlament']), 'parlament')
    return s.joined || c.lgblSearch === 'nicht-abrufbar' ? unknownAfter(rail, s.station) : dotsOf(rail)
  }
  // The Vorlage it came as is evidenced: the text decided by it, or the Landtag's Beschluss on it.
  if (s.certainBy === 'vorlage' || s.certainBy === 'beschluss') {
    return dotsOf(landStations(c, null, [{ date: null, label: '', url: null, station: 'rv' }]))
  }
  if (gesetz && PAGE_ADDS_WAY.includes(c.land)) {
    return dotsOf(withState(landStations({ ...c, stage: { ...s, via: undefined } }), 'unknown', ['rv', 'parlament']))
  }
  // Burgenland names a Verordnung's Landesgesetzblatt and nothing before it: no Landtag stands on its way (`LandEnacted`).
  if (c.land === 'bgld' && !s.via) {
    return dotsOf(landStations(c, null, null, [], 0, null, { from: 'land', by: 'landesregierung', decidedAt: '', route: null }))
  }
  return dotsOf(landStations(c))
}

/** A Landesgesetz without a draft, by the function of its page: its Begutachtung is unknown there too until the Landtag's documents are read. */
export function pathOfLandLaw(law: LandLaw): EntryPath {
  return dotsOf(landLawStations(law))
}

/**
 * A Landtag's motion, by the function of its page: the motion's own, or the
 * law's once the two are joined and the page has moved there.
 *
 * Decided, and in a state the reader does not know, it was in the Landtag
 * and nothing after that is known: a decided one may be a law the join does
 * not have yet. The motion's page draws no Landesgesetzblatt for a state
 * nobody knows; here it stands as unknown, because leaving it out is how the
 * strip says that a motion ended in the Landtag.
 *
 * Null for a motion that belongs to a draft of the register: its page is the
 * draft's, whose way the row does not have. No list draws such a row: the
 * draft's own stands for it (`joinLandAntraege`).
 */
export function pathOfLandAntrag(a: LandAntrag, join?: LandAntragJoin | null): EntryPath | null {
  if (join?.draftId) return null
  if (join) {
    // The law's Begutachtung is its page's to say, not read here (`pending`). Where the register alone made the tie, RIS did not name the motion as the law's way.
    const byRoute = join.by !== 'register'
    const rail = landLawStations({
      land: a.land, route: { kind: byRoute ? 'antrag' : 'vorlage', number: null, url: null }, decidedAt: null, nr: '', date: '',
      begutachtung: { kind: 'silent', reason: 'pending' }, registerCovers: null,
    })
    return dotsOf(byRoute ? rail : withState(rail, 'unknown', ['rv']))
  }
  return a.state === 'decided' || a.state === 'unknown'
    ? unknownAfter(withState(landAntragStations({ ...a, state: 'decided' }, null), 'done', ['parlament']), 'parlament')
    : dotsOf(landAntragStations(a, null))
}

/* ------------------------------------------------------------------ *
 * Drawing and words
 * ------------------------------------------------------------------ */

/**
 * Whether the text got to this station. `current` at the Vorlage or the
 * Gazette is the station the text waits for („bisher keine …"); at every
 * other it is under way there: at the Begutachtung, in the house, and at
 * the station an EU item stands at (`markedOnLast`). The rail says the
 * difference in its facts, the strip in the line that leads to the dot.
 */
const isUnderWay = (d: EntryPathDot): boolean => d.state === 'current' && d.id !== 'rv' && d.id !== 'bgbl'
const isReached = (d: EntryPathDot): boolean => d.state === 'done' || isUnderWay(d)

/** How a dot is drawn: the rail's three (`SpineRail`). */
export const dotShapeOf = (d: EntryPathDot): 'marked' | 'reached' | 'hollow' =>
  d.marked ? 'marked' : d.state === 'done' ? 'reached' : 'hollow'

/** The line from one dot to the next, as the rail's `railOf`: unknown from and to a station nobody can vouch for. */
export const lineShapeOf = (d: EntryPathDot, next: EntryPathDot): 'reached' | 'pale' | 'unknown' =>
  d.trail === 'unknown' || d.state === 'unknown' || next.state === 'unknown' ? 'unknown' : d.trail !== 'not-walked' && isReached(next) ? 'reached' : 'pale'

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

/* ------------------------------------------------------------------ *
 * The two other rails: an Anliegen's and the EU's (27.12.2026)
 * ------------------------------------------------------------------ */

/**
 * Neither rail is built of `Station`s, so these ways are written dot by dot,
 * by one rule: the page's dot where the row proves it, else unknown. A
 * station the page draws only on some items (a Fachausschuss, an Erste
 * Lesung) stands here as unknown while the row cannot rule it out, and is
 * left out once it can. The names are the rails' own, as literals: their
 * modules carry a page's whole copy, and every list would load it for five
 * words (`tests/entryPathOther.test.ts` holds the two together).
 */
type OtherDot = Omit<EntryPathDot, 'marked'>

const reachedDot = (id: OtherDot['id'], name: string): OtherDot => ({ id, name, state: 'done' })
/** Dotted on both sides, so that a proven station behind it does not vouch for the way there. */
const unknownDot = (id: OtherDot['id'], name: string): OtherDot => ({ id, name, state: 'unknown', trail: 'unknown' })
const dotWhere = (known: boolean, id: OtherDot['id'], name: string): OtherDot => known ? reachedDot(id, name) : unknownDot(id, name)

/**
 * The mark on the last station reached, both rails' rule.
 *
 * An Anliegen's stays `done`: its state says that it got there, not whether
 * it is still there („Erreicht" is true of one the committee has finished
 * with, „Derzeit" would not be). An EU item STANDS AT its station, as its
 * page marks it (`EuRailStation.current`): `current`, heard as „Derzeit:
 * Umsetzung". „Erreicht: … Umsetzung" could be taken for a transposition
 * that happened, which the monitor never says of a directive.
 */
const markedOnLast = (dots: OtherDot[], standsThere = false): EntryPath => {
  const last = dots.reduce((at, d, i) => (d.state === 'done' ? i : at), -1)
  return dots.map((d, i) => ({ ...d, ...(standsThere && i === last ? { state: 'current' as const } : {}), marked: i === last }))
}

/**
 * What an Anliegen's state proves of the committee and of the house (the
 * Nationalrat, or the Bundesrat): reached, not reached, or neither. `null`:
 * the page draws no such station (`bundesratSteps`).
 *
 * `in-behandlung` proves the house untouched and nothing of the committee.
 * That the item's last step is younger than its arrival proves neither: a
 * new Petition carries „Vorgesehen für den Ausschuss …" up to four months
 * before the Zuweisung (6 of 24 records read, 27.12.2026). An ending in the
 * committee says nothing of the plenary's step on its Sammelbericht, which
 * the page then marks.
 */
const ANLIEGEN_AFTER: Record<AnliegenState['kind'] | 'unread', readonly [committee: 'reached' | 'unknown', house: 'reached' | 'never' | 'unknown' | null]> = {
  unread: ['unknown', 'unknown'],
  'in-behandlung': ['unknown', 'never'],
  'ohne-erledigung-periode-beendet': ['unknown', 'never'],
  uebernommen: ['unknown', 'unknown'],
  'kenntnisnahme-ausschuss': ['reached', 'unknown'],
  weitergeleitet: ['reached', 'unknown'],
  'weitergeleitet-bericht': ['reached', 'unknown'],
  volksanwaltschaft: ['reached', 'unknown'],
  // Only where no plenary step follows it (`anliegenStateOf`).
  abstandnahme: ['reached', 'never'],
  'bericht-zur-kenntnis': ['reached', 'reached'],
  'volksbegehren-kenntnisnahme': ['reached', 'reached'],
  'bundesrat-bericht-zur-kenntnis': ['reached', 'reached'],
  uebermittelt: ['reached', null],
  zurueckgezogen: ['reached', null],
}

/**
 * An Anliegen, against `anliegenRail`. A forwarded one is in its
 * Fachausschuss, as the row says in words beside the strip („Im
 * Fachausschuss"); the page marks that station on all 46 forwarded items
 * read (27.12.2026). The committees are called what the row's own state
 * calls them (`anliegenRowStateWordsDe`), „Ausschuss" and „Fachausschuss":
 * which one it is, only the page knows for a Volksbegehren and a Petition an
 * den Bundesrat, and a full name fills three lines of the box.
 */
export function pathOfAnliegen({ root, state }: Pick<AnliegenRow, 'root' | 'state'>): EntryPath {
  const kind = state?.kind ?? 'unread'
  const [committee, plenary] = ANLIEGEN_AFTER[kind]
  // Agreed only where the plenary voted on the Übermittlung (`anliegenStateOf`).
  const agreed = state?.kind === 'volksanwaltschaft' && state.agreed
  const [house, houseName] = root.kind === 'petition-bundesrat' ? ['bundesrat', 'Bundesrat'] as const : ['nationalrat', 'Nationalrat'] as const
  const forwarded = kind === 'weitergeleitet' || kind === 'weitergeleitet-bericht'
  const mayBeForwarded = forwarded || ((kind === 'unread' || kind === 'uebernommen') && (root.kind === 'petition' || root.kind === 'buergerinitiative'))
  const vb = root.kind === 'volksbegehren'
  return markedOnLast([
    // Every Volksbegehren that arrived had its Eintragung (`registrationStep`).
    ...(vb ? [reachedDot('eintragung', 'Eintragung')] : []),
    reachedDot('eingebracht', vb ? 'Eingelangt' : 'Eingebracht'),
    ...(vb ? [unknownDot('erste-lesung', 'Erste Lesung')] : []),
    dotWhere(committee === 'reached', 'ausschuss', 'Ausschuss'),
    ...(plenary === null ? [] : [plenary === 'never' ? { id: house, name: houseName, state: plenary } : dotWhere(agreed || plenary === 'reached', house, houseName)]),
    ...(mayBeForwarded ? [dotWhere(forwarded, 'fachausschuss', 'Fachausschuss')] : []),
  ])
}

const DECIDED_BY: Record<Exclude<EuAdoptedBy, 'kommission'>, string> = { 'parlament-rat': 'Parlament und Rat', rat: 'Rat', unbekannt: 'Verfahren' }

/**
 * An EU act, against `euRailView`. An adopted act was proposed, decided and
 * published, so all but the Konsultation is reached; whether there was one,
 * the page asks the Commission's portal. Who decided is read from the title
 * (`euActAdopter`) or the act's form: an act of the Commission has neither
 * proposal nor procedure on its rail. Where neither tells, what lies before
 * the Amtsblatt is unknown.
 */
export function pathOfEuAct(a: Pick<EuActHead, 'kind' | 'title'> & { commission?: boolean }): EntryPath {
  const by = a.commission ? 'kommission' : euActAdopter(a.title)
  const published = [
    reachedDot('amtsblatt', 'Amtsblatt'),
    reachedDot('wirkung', a.kind === 'richtlinie' || a.kind === 'rahmenbeschluss' ? 'Umsetzung' : 'Geltung'),
  ]
  if (by === 'kommission') return markedOnLast(published, true)
  const known = by !== 'unbekannt'
  return markedOnLast([
    unknownDot('konsultation', 'Konsultation'),
    dotWhere(known, 'vorschlag', 'Vorschlag'),
    dotWhere(known, 'beschluss', DECIDED_BY[by]),
    ...published,
  ], true)
}

const OWN_STATION: Record<EuInitiativeTrack, string> = { gesetz: 'Vorschlag', kommission: 'Rechtsakt der Kommission', sonstiges: 'Annahme durch die Kommission' }

/**
 * An initiative of the Commission with an open window, against
 * `euInitiativeView`. A row holds its open windows and nothing else of the
 * portal: a window proves its own station. Not the station before it (the
 * page may have found no consultation), nor that the Commission has not
 * proposed yet while one runs. After the Commission the page itself says
 * „Nicht im Monitor".
 */
export function pathOfEuInitiative(i: { track: EuInitiativeTrack; directive: boolean; consulting: boolean; proposed: boolean }): EntryPath {
  return markedOnLast([
    dotWhere(i.consulting, 'konsultation', 'Konsultation'),
    dotWhere(i.proposed, 'vorschlag', OWN_STATION[i.track]),
    ...(i.track === 'gesetz' ? [unknownDot('beschluss', DECIDED_BY['parlament-rat'])] : []),
    ...(i.track === 'sonstiges' ? [] : [unknownDot('amtsblatt', 'Amtsblatt'), unknownDot('wirkung', i.directive ? 'Umsetzung' : 'Geltung')]),
  ], true)
}

/**
 * A European Citizens' Initiative of the list, against
 * `euBuergerinitiativeView`: the register's list holds what is in collection
 * (`ONGOING`), and that settles the whole way. Null for any other status.
 */
export function pathOfEci(r: Pick<EciOpenRow, 'status'>): EntryPath | null {
  if (r.status !== 'ONGOING') return null
  const ahead = (id: EuRailStationId, name: string): OtherDot => ({ id, name, state: 'open' })
  return markedOnLast([
    reachedDot('registrierung', 'Registrierung'),
    reachedDot('sammlung', 'Sammlung'),
    ahead('pruefung', 'Prüfung'),
    ahead('einreichung', 'Einreichung'),
    ahead('antwort', 'Antwort der Kommission'),
  ], true)
}

/* ------------------------------------------------------------------ *
 * A hit of the full text (27.12.2026)
 * ------------------------------------------------------------------ */

/**
 * A Regierungsvorlage or a treaty's Vorlage that no other row of the list
 * stands for (`viewOfSearchVorlage`), against its page's `vorlageStations`.
 * The search asked for no Begutachtung, so that station is unknown. What
 * follows is the page's only while the Vorlage waits in a period that still
 * runs. List 101's status says no more than that the house has acted: a
 * Vorlage passed, rejected, withdrawn or sent back to the committee has one
 * word in the row (`stationFor`), and so has one of an older period.
 */
export function pathOfSearchVorlage(v: SearchVorlage): EntryPath {
  const waiting = v.station === 'rv' && !gpHasEnded(v.gp, null)
  const stations = [
    at('begutachtung', draftStationLabel('begutachtung'), 'never', 'unknown'),
    at('rv', itemCopyDe({ itemKind: v.itemKind }).word, 'done'),
    parlament('current'),
    bgbl('open'),
  ]
  return waiting ? dotsOf(stations) : unknownAfter(stations, 'rv')
}
