/**
 * The rows „Abänderungsanträge" of „Im Ausschuss" and „Im Nationalrat": what
 * was moved to change the text there, adopted or refused, by whom and with
 * which vote (27.12.2026; the plenary's adopted ones without their vote since
 * 02.10.2026). One module of copy, so a second language replaces it; the
 * readings are `committeeAmendments.ts` and `findPlenaryAmendments` under
 * `server/utils/parliament`.
 *
 * ONE LINE PER MOTION, the adopted ones first, since they are in the text.
 * The vote is the third reading's phrase (`voteLineDe`; docs/decisions/framing.md,
 * „Club votes"); beside „Abgelehnt" each side names what it voted on
 * (`refusedVoteDe`). The movers are named by Klub where the motion's record
 * names them: the members sign a motion as a group, the Klub's act, and a
 * member is named only for an act the record gives as their own
 * (docs/decisions/legal.md, „A holder of public office is named …"). The
 * committee's stand without movers: its report names them by person.
 *
 * Pure module.
 */
import type { CommitteeAmendments, PlenaryAmendment, PlenaryAmendments, RecordedVote, TraceLink } from '#shared/types'
import { klubsDe } from '#shared/utils/clubs'
import { COMMITTEE_VOTE_DE, type RowGap, VOTED_ON_DE, refusedVoteDe, votesDe } from './committeeVote'
import type { RowPart } from './spine'

export const AMENDMENT_VOTES_DE = {
  outcome: { adopted: 'Angenommen', refused: 'Abgelehnt' },
  /** Before the motion's number. */
  motion: 'Abänderungsantrag',
  /** Where the report gives no number (`CommitteeAmendment.motion`). */
  unnumbered: 'ein Abänderungsantrag',
  movers: (klubs: string) => ` von ${klubs}`,
  /** Around the session, „27. Sitzung des Nationalrates". */
  session: ['Abgestimmt in der ', '.'],
  /** What is missing, and why. `motions` in the accusative: „AA-5 und AA-6". */
  gap: {
    plenary: (motions: string) => `wie der Nationalrat über ${motions} abgestimmt hat. Im Verlauf des Parlaments steht es nicht in einer Form, die der Monitor liest.`,
    committee: (motions: string, why: 'form' | 'contradiction') => `wie der Ausschuss über ${motions} abgestimmt hat. ${COMMITTEE_VOTE_DE.gapWhy[why]}`,
    unnumbered: { adopted: 'den angenommenen Abänderungsantrag', refused: 'den abgelehnten Abänderungsantrag' },
    /**
     * Votes the report's record gives without saying on which motion
     * (`CommitteeAmendments.untold`). Not „nicht veröffentlicht": the
     * report's text can name the motions (151 d.B. XXVIII), and one vote can
     * stand in the record twice (350 d.B. XXVIII), so nothing is said of how
     * many motions there were.
     */
    untold: (others: boolean) => `zu welchem Abänderungsantrag ${others ? 'weitere' : 'die'} Abstimmungen im Ausschuss gehören. Im Verlauf des Berichts stehen sie ohne Nummer.`,
  },
} as const

export interface AmendmentsRow {
  lines: RowPart[][]
  gaps: RowGap[]
}

interface Voted {
  adopted: boolean
  motion: TraceLink | null
  moverClubs?: readonly string[] | null
  votes: readonly RecordedVote[] | null
}

/** One motion's line: „Angenommen: Abänderungsantrag AA-19 von ÖVP, SPÖ und NEOS. ÖVP, SPÖ und NEOS dafür, FPÖ und GRÜNE dagegen." */
function lineOf({ adopted, motion, moverClubs, votes }: Voted): RowPart[] {
  const D = AMENDMENT_VOTES_DE
  const lead = `${adopted ? D.outcome.adopted : D.outcome.refused}: `
  const vote = !votes ? null : adopted ? votesDe(votes) : votes.map((v) => refusedVoteDe(v, VOTED_ON_DE.amendment)).join(' ')
  const tail = `${moverClubs?.length ? D.movers(klubsDe(moverClubs)) : ''}.${vote ? ` ${vote.charAt(0).toUpperCase()}${vote.slice(1)}` : ''}`
  return motion
    ? [{ text: `${lead}${D.motion} ` }, { text: motion.label, href: motion.url }, { text: tail }]
    : [{ text: `${lead}${D.unnumbered}${tail}` }]
}

/** The plenary's, then the session that voted on them; null where none was read. */
export function plenaryAmendmentsRow(p: PlenaryAmendments | null | undefined): AmendmentsRow | null {
  if (!p) return null
  const { session, amendments, refused } = p
  const lines = (motions: readonly PlenaryAmendment[], adopted: boolean) =>
    motions.map((m) => lineOf({ adopted, motion: m, moverClubs: m.moverClubs, votes: m.vote ? [m.vote] : null }))
  const motions = [...amendments, ...refused]
  if (!motions.length) return null
  const unread = motions.filter((m) => !m.vote).map((m) => m.label)
  const [before, after] = AMENDMENT_VOTES_DE.session
  return {
    lines: [
      ...lines(amendments, true),
      ...lines(refused, false),
      ...(session ? [[{ text: before }, { text: session.label, href: session.url }, { text: after }]] : []),
    ],
    gaps: unread.length ? [{ kind: 'unreadable', text: AMENDMENT_VOTES_DE.gap.plenary(klubsDe(unread)) }] : [],
  }
}

/** The committee's; null where its report states no vote on one. */
export function committeeAmendmentsRow(c: CommitteeAmendments | null | undefined): AmendmentsRow | null {
  if (!c) return null
  const D = AMENDMENT_VOTES_DE.gap
  const motions = [...c.motions.filter((m) => m.adopted), ...c.motions.filter((m) => !m.adopted)]
  const gaps = (['form', 'contradiction'] as const).flatMap((why): RowGap[] => {
    const unread = motions.filter((m) => m.unread === why)
      .map((m) => m.motion?.label ?? (m.adopted ? D.unnumbered.adopted : D.unnumbered.refused))
    return unread.length ? [{ kind: 'unreadable', text: D.committee(klubsDe(unread), why) }] : []
  })
  if (c.untold) gaps.push({ kind: 'unreadable', text: D.untold(motions.length > 0) })
  return { lines: motions.map(lineOf), gaps }
}
