/**
 * A Landtag motion's stations on its page (`landAntragStations`). Under
 * which views a motion's row stands on the Länder lists, and the sentences
 * about it, are in `shared/utils/draftList/landAntraege.ts`.
 *
 * Pure module: no Nuxt auto-imports, so vitest imports it relatively.
 */
import type { LandAntrag, LandAntragJoin } from '#shared/types'
import { draftStationLabel } from '#shared/utils/draftStations'
import { formatDateDe } from '#shared/utils/format'
import { LAND_ANTRAG_DE, landAntragStateDay, landAntragStateDe } from '#shared/utils/landAntraege'
import { begutachtungStation } from './spine'
import { lined, type RailLine, type Station } from './rail'

// Moved to `shared/utils/draftList/` so the server reads a list as the page
// does; re-exported here so the importers stay as they are.
export { LAND_ANTRAG_JOINS_UNREAD_DE, LAND_ANTRAG_NO_KLUB_DE, landAntraegeWanted, landAntragStandsIn, landLawFacetsOf, landAntraegeShownIn, landAntragOhneGapDe } from '#shared/utils/draftList/landAntraege'

/**
 * The states in which a motion can still become a law: the rail draws the
 * Landesgesetzblatt ahead of it only then. Not where the Landtag rejected
 * it or it was withdrawn (its Landtag line says so), not where it was
 * dealt with together with another item („miterledigt", which may have
 * become law through that item), and not where the register's state is one
 * the reader does not know: the row would claim what the evidence does not
 * carry (branch review, 20.12.2026).
 */
const LAW_AHEAD: ReadonlySet<LandAntrag['state']> = new Set(['open', 'committee', 'decided'])

/**
 * A motion page's rail (`LandAntragPage`, 20.12.2026): the whole path, as on
 * the Bund's motion (`vorlageStations`). The Begutachtung pale: the monitor
 * does not know whether the motion was consulted, through a draft of the
 * Land before it (one it knows would have moved the page to the draft's)
 * or by the Landtag itself (maintainer, 20.12.2026). The Regierungsvorlage pale
 * with its reason: the law came in as a motion. The Landtag with the
 * motion's day, then the register's state on a line of its own with its
 * day, current while the motion can still become law. The Landesgesetzblatt
 * reached with its number (else its day) once promulgated, ahead while the
 * motion can still get there (`LAW_AHEAD`), „ausstehend" as on the Bund's
 * rail, else not drawn.
 */
export function landAntragStations(a: LandAntrag, join: LandAntragJoin | null): Station[] {
  const promulgated = a.state === 'promulgated'
  const { label, detail } = landAntragStateDe(a, join)
  /** The state's own day, where line 2 of the row says it („vom 12.11.2026"), never the motion's („eingebracht am …"). */
  const ownDay = landAntragStateDay(a, join)
  const stateDay = ownDay ? formatDateDe(ownDay) : null
  /* The state with its day; the register's word where the state is unknown,
     and nothing where the register gives none (line 1 already dates the
     motion). */
  const now: RailLine | null = promulgated || (a.state === 'unknown' && !a.stateLabel)
    ? null
    : { day: stateDay, facts: [a.state === 'unknown' && detail ? detail : label] }
  const arrival: RailLine = { day: a.date ? formatDateDe(a.date) : null, facts: [LAND_ANTRAG_DE.one] }
  const lawAhead = LAW_AHEAD.has(a.state)
  const stations: Station[] = [
    begutachtungStation(['nicht feststellbar', 'ob der Antrag begutachtet wurde, ist hier nicht belegt'], 'unknown'),
    { id: 'rv', name: draftStationLabel('rv'), state: 'never', facts: ['keine', LAND_ANTRAG_DE.page], comparison: null, trail: 'not-walked' },
    { id: 'parlament', name: draftStationLabel('parlament', 'land'), state: lawAhead || a.state === 'unknown' ? 'current' : 'done', ...lined([arrival, ...(now ? [now] : [])]), comparison: null },
  ]
  /* A promulgated motion's `detail` is its citation, or the day where no number is known
     (`landAntragStateDe`); without either it falls back to the motion's own day, which the Landtag's line opens with. */
  if (promulgated) stations.push({ id: 'bgbl', name: draftStationLabel('bgbl', 'land'), state: 'done', day: stateDay, facts: detail && (join?.law ?? a.lgbl) ? [detail] : [], comparison: null })
  else if (lawAhead) stations.push({ id: 'bgbl', name: draftStationLabel('bgbl', 'land'), state: 'open', facts: ['ausstehend'], comparison: null })
  return stations
}
