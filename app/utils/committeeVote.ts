/**
 * How the committee voted, as the row „Abstimmung" of „Im Ausschuss" says it
 * (26.12.2026): on a draft, a Vorlage and a motion alike
 * (`ParliamentStationSection`); and how the Nationalrat voted on a treaty, on
 * a motion its committee refused or on a bill it refused itself (27.12.2026),
 * the row under „Im Nationalrat" where no third reading adopted the text.
 * One module of copy, so a second language replaces it;
 * the readings are `server/utils/parliament/committeeVote.ts` and
 * `plenaryDecision.ts`.
 *
 * The phrase is the third reading's (`voteLineDe`; docs/decisions/framing.md,
 * „Club votes"). The two votes stand in their own rows and are never
 * compared in words: they often differ, and why a Klub voted otherwise in
 * plenary is not in the data.
 *
 * „DAFÜR" NAMES WHAT IT IS FOR wherever something was refused: an item by its
 * report, a bill in a reading, an Abänderungsantrag (`amendmentVotes.ts`).
 * Beside „Abgelehnt" a bare „dafür" reads as either, and the record of a
 * refusing report indeed counts the votes for refusing.
 *
 * Pure module.
 */
import type { CommitteeVote, PlenaryDecision, RecordedVote } from '#shared/types'
import { klubsDe } from '#shared/utils/clubs'
import type { GapKind } from '#shared/utils/gaps'
import { type ParliamentItem, voteLineDe } from './spine'

/** What a row cannot say, and why (`GapNote`). */
export interface RowGap { kind: GapKind; text: string }

/** A row's sentence, the gap it holds, or both: what is known, then what is not. */
export type VoteRow = { text: string; gap?: RowGap } | { gap: RowGap }

/** What a refusing vote was on, as „Für …" and „Gegen …" call it: the page's item, or an Abänderungsantrag. */
export const VOTED_ON_DE = {
  rv: 'die Regierungsvorlage',
  antrag: 'den Antrag',
  ausschussantrag: 'den Antrag',
  bundesratsantrag: 'den Antrag',
  amendment: 'den Abänderungsantrag',
} as const satisfies Record<ParliamentItem | 'amendment', string>

export const COMMITTEE_VOTE_DE = {
  /** The committee recommended refusing the item; the vote is the one on the item. */
  refused: 'Abgelehnt.',
  pro: (what: string, klubs: string) => `Für ${what}: ${klubs}.`,
  contra: (what: string, klubs: string) => `Gegen ${what}: ${klubs}.`,
  allKlubs: 'alle Klubs',
  /** The committee voted on the item in parts: each result once, and what the record leaves open. Never „teils ÖVP dafür", which reads as a part of the ÖVP. */
  split: (results: string) => `Über Teile getrennt abgestimmt, mit diesen Ergebnissen: ${results}. Welches Ergebnis zu welchem Teil gehört, nennt das Parlament nicht.`,
  /** What is missing, and why (docs/decisions/ui.md, „Gaps that stand together …"). */
  gapObject: 'wie der Ausschuss abgestimmt hat.',
  gapWhy: {
    form: 'Im Bericht des Ausschusses steht es nicht in einer Form, die der Monitor liest.',
    contradiction: 'Das Parlament nennt auf der Seite des Berichts ein anderes Ergebnis als im Text des Berichts.',
    unavailable: 'Der Monitor liest das aus dem Bericht des Ausschusses.',
  },
  gapWhyOwnMotion: 'Im Verlauf des Parlaments steht es nicht in einer Form, die der Monitor liest.',
} as const

export const PLENARY_DECISION_DE = {
  refused: 'Abgelehnt.',
  /** Where the record names the reason (`PlenaryDecision.twoThirdsMissed`). */
  twoThirdsMissed: 'Abgelehnt, weil die erforderliche Zweidrittelmehrheit fehlte.',
  /** What the Nationalrat did, before its vote; a treaty's row says it in its title. */
  act: {
    genehmigung: null,
    'ablehnender-bericht': 'Den ablehnenden Bericht des Ausschusses zur Kenntnis genommen',
    bericht: 'Den Bericht des Ausschusses zur Kenntnis genommen',
  },
  gap: 'wie der Nationalrat abgestimmt hat. Im Verlauf des Parlaments steht es nicht in einer Form, die der Monitor liest.',
  /** Beside „Abgelehnt", where only the Klubs are missing. */
  klubsGap: 'wie die Klubs abgestimmt haben. Im Verlauf des Parlaments steht es nicht in einer Form, die der Monitor liest.',
} as const satisfies { act: Record<Exclude<PlenaryDecision['kind'], 'ablehnung'>, string | null> } & Record<string, unknown>

/** The lead word of each reason: a check refused the reading, or Parliament did not answer. */
const GAP_KIND: Readonly<Record<Extract<CommitteeVote, { votes: null }>['unread'], GapKind>> = {
  form: 'unreadable',
  contradiction: 'unreadable',
  unavailable: 'unavailable',
}

/** A vote on something refused, each side with what it voted on: „Für den Antrag: SPÖ und FPÖ. Gegen den Antrag: ÖVP, GRÜNE und NEOS." */
export function refusedVoteDe(vote: RecordedVote, what: string): string | null {
  if ('einstimmig' in vote) return null
  const { infavor, against } = vote
  const side = (klubs: string[], others: string[]) => (others.length ? klubsDe(klubs) : COMMITTEE_VOTE_DE.allKlubs)
  return [
    ...(infavor.length ? [COMMITTEE_VOTE_DE.pro(what, side(infavor, against))] : []),
    ...(against.length ? [COMMITTEE_VOTE_DE.contra(what, side(against, infavor))] : []),
  ].join(' ')
}

/** The votes on something adopted: „ÖVP und GRÜNE dafür, SPÖ dagegen.", or each result where it was voted on in parts. */
export function votesDe(votes: readonly RecordedVote[]): string {
  const results = votes.map((v) => voteLineDe(v)).join('; ')
  return votes.length > 1 ? COMMITTEE_VOTE_DE.split(results) : `${results}.`
}

/** The row's sentence, or its gap; null where there is no vote to tell of. A committee's own motion says where its vote was looked for (`ownMotionVoteOf`). */
export function committeeVoteRow(vote: CommitteeVote | null | undefined, item: ParliamentItem = 'rv'): VoteRow | null {
  if (!vote) return null
  if (!vote.votes) {
    const why = item === 'ausschussantrag' ? COMMITTEE_VOTE_DE.gapWhyOwnMotion : COMMITTEE_VOTE_DE.gapWhy[vote.unread]
    return { gap: { kind: GAP_KIND[vote.unread], text: `${COMMITTEE_VOTE_DE.gapObject} ${why}` } }
  }
  if (vote.refused) return { text: [COMMITTEE_VOTE_DE.refused, ...vote.votes.map((v) => refusedVoteDe(v, VOTED_ON_DE.antrag))].join(' ') }
  return { text: votesDe(vote.votes) }
}

/** The Nationalrat's row where no third reading adopted the text; null where the record states no such decision. */
export function plenaryDecisionRow(decision: PlenaryDecision | null | undefined, item: ParliamentItem = 'rv'): VoteRow | null {
  if (!decision) return null
  if (decision.kind === 'ablehnung') {
    const text = decision.twoThirdsMissed ? PLENARY_DECISION_DE.twoThirdsMissed : PLENARY_DECISION_DE.refused
    return decision.vote
      ? { text: `${text} ${refusedVoteDe(decision.vote, VOTED_ON_DE[item])}` }
      : { text, gap: { kind: 'unreadable', text: PLENARY_DECISION_DE.klubsGap } }
  }
  const vote = voteLineDe(decision.vote)
  if (!vote) return { gap: { kind: 'unreadable', text: PLENARY_DECISION_DE.gap } }
  const act = PLENARY_DECISION_DE.act[decision.kind]
  return { text: act ? `${act}: ${vote}.` : `${vote}.` }
}
