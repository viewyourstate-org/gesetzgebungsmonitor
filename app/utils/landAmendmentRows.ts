/**
 * The rows „Abänderungsanträge im Ausschuss" and „Abänderungsanträge im
 * Landtag" of a Land's „Im Landtag" (27.12.2026, maintainer): one line per
 * motion, the adopted ones first, since they are in the text. Each says what
 * became of it, whose it is where the record gives a Klub, what it is about,
 * and the vote, in the words of the Bund's rows (`amendmentVotes.ts`). Until
 * then a motion's line said its outcome and its vote alone, and three on one
 * law read as the same sentence three times.
 *
 * Pure module.
 */
import type { LandAmendment } from '#shared/types'
import { listDe } from '#shared/utils/draftList/listDe'
import { LAND_AMENDMENT_OUTCOME_DE, amendedPlacesDe } from '#shared/utils/landAmendments'
import { type RowGap, VOTED_ON_DE, refusedVoteDe, votesDe } from './committeeVote'

export const LAND_AMENDMENTS_DE = {
  title: { ausschuss: 'Abänderungsanträge im Ausschuss', landtag: 'Abänderungsanträge im Landtag' },
  /** Before a motion whose outcome is not known. */
  moved: 'Eingebracht',
  motion: 'Abänderungsantrag',
  mover: (klub: string) => ` der ${klub === 'GRÜNE' ? 'GRÜNEN' : klub}`,
  places: (places: string) => ` zu ${places}`,
  /** Before a vote that was on the changed text, not on the motion alone (`LandAmendment.votedAsAmended`). */
  asAmended: 'Abgestimmt über den geänderten Text: ',
  /** What is missing, and why; the motions as the sentence names them. */
  gap: {
    body: { ausschuss: 'der Ausschuss', landtag: 'der Landtag' },
    /** A motion with neither Klub nor place, beside others of its row. */
    another: { nominative: 'ein weiterer Abänderungsantrag', accusative: 'einen weiteren Abänderungsantrag' },
    article: { nominative: 'der ', accusative: 'den ' },
    vote: (body: string, motions: string) => `wie ${body} über ${motions} abgestimmt hat. Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.`,
    places: (motions: string, several: boolean) => `was ${motions} ändern ${several ? 'sollten' : 'sollte'}. Im Bericht des Ausschusses fand der Monitor keinen Paragraphen dazu.`,
    both: (body: string, motions: string, several: boolean) =>
      `was ${motions} ändern ${several ? 'sollten' : 'sollte'} und wie ${body} darüber abgestimmt hat. Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.`,
  },
} as const

export interface LandAmendmentsRow {
  key: string
  title: string
  lines: string[]
  gaps: RowGap[]
}

/** „Abänderungsantrag der ÖVP zu § 4", each number on the line of its „§" or „Artikel". */
function motionDe({ mover, places }: LandAmendment): string {
  const D = LAND_AMENDMENTS_DE
  const about = amendedPlacesDe(places)?.replace(/(§|Artikel) (?=\S)/g, '$1\u00a0')
  return `${D.motion}${mover ? D.mover(mover) : ''}${about ? D.places(about) : ''}`
}

/** „Abgelehnt: Abänderungsantrag zu § 31 in Artikel 4 (Bautechnikgesetz). Für den Abänderungsantrag: KPÖ PLUS und GRÜNE. Gegen den Abänderungsantrag: ÖVP, FPÖ und SPÖ." */
function lineDe(m: LandAmendment): string {
  const lead = m.outcome ? LAND_AMENDMENT_OUTCOME_DE[m.outcome] : LAND_AMENDMENTS_DE.moved
  const refused = m.vote && m.outcome === 'refused' ? refusedVoteDe(m.vote, VOTED_ON_DE.amendment) : null
  const vote = refused ?? (m.vote ? votesDe([m.vote]) : m.voteText ? `${m.voteText}.` : null)
  const first = vote?.charAt(0) ?? ''
  const said = vote && (m.votedAsAmended ? `${LAND_AMENDMENTS_DE.asAmended}${m.vote ? vote : `${first.toLowerCase()}${vote.slice(1)}`}` : `${first.toUpperCase()}${vote.slice(1)}`)
  return `${lead}: ${motionDe(m)}.${said ? ` ${said}` : ''}`
}

const voteUnread = (m: LandAmendment) => m.outcome !== 'withdrawn' && !m.vote && !m.voteText
const placeUnread = (m: LandAmendment) => !m.places.length

function gapsOf(where: LandAmendment['where'], motions: readonly LandAmendment[]): RowGap[] {
  const D = LAND_AMENDMENTS_DE.gap
  // The only one of its row is named by its line; of several, each by what tells it apart.
  const named = (of: readonly LandAmendment[], kase: 'nominative' | 'accusative') => listDe(of.map((m) => {
    if (motions.length === 1) return `${D.article[kase]}${LAND_AMENDMENTS_DE.motion}`
    return !m.mover && placeUnread(m) ? D.another[kase] : `${D.article[kase]}${motionDe(m)}`
  }), 'sowie')
  const both = motions.filter((m) => voteUnread(m) && placeUnread(m))
  const votes = motions.filter((m) => voteUnread(m) && !placeUnread(m))
  const places = motions.filter((m) => !voteUnread(m) && placeUnread(m))
  return [
    ...(votes.length ? [D.vote(D.body[where], named(votes, 'accusative'))] : []),
    ...(places.length ? [D.places(named(places, 'nominative'), places.length > 1)] : []),
    ...(both.length ? [D.both(D.body[where], named(both, 'nominative'), both.length > 1)] : []),
  ].map((text) => ({ kind: 'unreadable', text }))
}

/** The adopted first, then the refused, then the rest; within each in the report's order. */
const ORDER = ['adopted', 'refused', 'withdrawn', null] as const

/** The row of the committee's or of the plenary's motions; null where the report records none there. */
export function landAmendmentsRow(amendments: readonly LandAmendment[] | undefined, where: LandAmendment['where']): LandAmendmentsRow | null {
  const motions = ORDER.flatMap((outcome) => (amendments ?? []).filter((m) => m.where === where && m.outcome === outcome))
  if (!motions.length) return null
  return { key: `abaenderungsantraege-${where}`, title: LAND_AMENDMENTS_DE.title[where], lines: motions.map(lineDe), gaps: gapsOf(where, motions) }
}
