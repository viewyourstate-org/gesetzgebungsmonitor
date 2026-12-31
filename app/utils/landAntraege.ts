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
import { GAP_LEAD_DE } from '#shared/utils/gaps'
import { LAND_ANTRAG_DE, landAntragStateDay, landAntragStateDe, lgblCitationDe } from '#shared/utils/landAntraege'
import { begutachtungStation, risLookup } from './spine'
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
 * carry (branch review, 20.12.2026). What the row says is `lgblRow`'s.
 */
const LAW_AHEAD: ReadonlySet<LandAntrag['state']> = new Set(['open', 'committee', 'decided'])

/**
 * The Landesgesetzblatt ahead of a motion. „ausstehend" until the Landtag
 * has decided. A motion it passed whose law the monitor did not tie reads
 * „nicht gefunden" (maintainer, 31.12.2026; „ausstehend" until then): the
 * law may have stood in RIS for years, and only the tie failed. So the
 * station is unknown, no longer ahead, as on the strip of a list's row
 * (`pathOfLandAntrag`). The miss is said of our search, only where it ran,
 * and the way to check stands beside it, as on a Land's draft
 * (`searchedRow` in `spine.ts`).
 */
function lgblRow(a: LandAntrag, joinsUnread: boolean): Pick<Station, 'state' | 'facts' | 'source'> {
  if (a.state !== 'decided') return { state: 'open', facts: ['ausstehend'] }
  const ris = risLookup({ land: a.land, startedAt: a.stateDate || a.date || null, deadline: null })
  if (joinsUnread) return { state: 'unknown', facts: [GAP_LEAD_DE.unavailable], source: { lead: null, ...ris } }
  return { state: 'unknown', facts: ['nicht gefunden'], source: { lead: 'unsere Suche findet nicht jedes –', ...ris } }
}

/**
 * A motion page's rail (`LandAntragPage`, 20.12.2026): the whole path, as on
 * the Bund's motion (`vorlageStations`). The Begutachtung pale: the monitor
 * does not know whether the motion was consulted, through a draft of the
 * Land before it (one it knows would have moved the page to the draft's)
 * or by the Landtag itself (maintainer, 20.12.2026). The Regierungsvorlage pale
 * with its reason: the law came in as a motion. The Landtag with the
 * motion's day, then the register's state on a line of its own with its
 * day, current while the motion can still become law. The Landesgesetzblatt
 * reached with its number (else its day) once promulgated or found, ahead
 * or unknown while the motion can still get there (`LAW_AHEAD`,
 * `lgblRow`), else not drawn.
 *
 * @param joinsUnread RIS's index did not answer, so nobody looked for the law (`LandAntragDetail.joinsUnread`).
 */
export function landAntragStations(a: LandAntrag, join: LandAntragJoin | null, joinsUnread = false): Station[] {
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
  const law = join?.law ?? (promulgated ? a.lgbl : null)
  const lawAhead = !law && LAW_AHEAD.has(a.state)
  const stations: Station[] = [
    begutachtungStation(['nicht feststellbar', 'ob der Antrag begutachtet wurde, ist hier nicht belegt'], 'unknown'),
    { id: 'rv', name: draftStationLabel('rv'), state: 'never', facts: ['keine', LAND_ANTRAG_DE.page], comparison: null, trail: 'not-walked' },
    { id: 'parlament', name: draftStationLabel('parlament', 'land'), state: lawAhead || (!law && a.state === 'unknown') ? 'current' : 'done', ...lined([arrival, ...(now ? [now] : [])]), comparison: null },
  ]
  /* A law that was found is named whatever the register says: a click shows this page for the moment before it moves to the law's. */
  if (promulgated || law) stations.push({ id: 'bgbl', name: draftStationLabel('bgbl', 'land'), state: 'done', day: law ? null : stateDay, facts: law ? [lgblCitationDe(law)] : [], comparison: null })
  else if (lawAhead) stations.push({ id: 'bgbl', name: draftStationLabel('bgbl', 'land'), ...lgblRow(a, joinsUnread), comparison: null })
  return stations
}
