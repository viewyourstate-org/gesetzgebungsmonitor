/**
 * How a committee of the Nationalrat voted on the Abänderungsanträge to its
 * item, from the committee's report (27.12.2026), and whether it changed the
 * item's text. The page reads both through `committeeReportService.ts`; the
 * measuring script is `scripts/harness/committeeVote.ts`.
 *
 * Each is a stage of the report's record, beside the vote on the item
 * (`committeeVote.ts`):
 *
 *   Budgetausschuss: Abänderungsantrag angenommen
 *     Dafür: ÖVP, SPÖ, NEOS, dagegen: FPÖ, GRÜNE              (100 d.B. XXVIII)
 *   Verfassungsausschuss: Abänderungsantrag der Abgeordneten … (18/AAA)
 *     abgelehnt Dafür: FPÖ, GRÜNE, dagegen: ÖVP, SPÖ, NEOS    (319 d.B. XXVIII)
 *
 * WHICH ONE IT WAS. Only since September 2025 does the stage carry the motion's
 * number and record. Without a number a vote belongs to „the" motion only
 * where the report has one with that outcome; several without a number cannot
 * be told apart, and one is at times entered twice (350 d.B. XXVIII): those
 * votes are left out and the page says so (`untold`).
 *
 * THE SENTENCE MAY VETO IT, as on the item: of a refused motion the report's
 * text states the vote again („… fand keine Mehrheit (für den Antrag: S, F,
 * dagegen: V, G)"), and one stage of the cached reports has the sides turned
 * round (112 d.B. XXVII). Of an adopted one the text states the vote on the
 * item alone, so the stage stands without a second witness.
 *
 * The stage names the movers by person. None of that is read.
 *
 * PURE MODULE — only relative imports.
 */
import type { CommitteeAmendment, CommitteeAmendments, RecordedVote, TraceLink } from '../../../shared/types'
import { parliamentPathname } from '../../../shared/utils/safeExternalUrl'
import { clubVoteOf, clubVotesOf, letterVotesOf } from './clubVote'
import { COMMITTEE, reportText, sameVotes, tidyLetters, voteStagesOf } from './committeeVote'
import type { RawStage } from './detailJson'
import { extractLinks, stripHtmlToText } from './htmlText'

const AMENDMENT = new RegExp(`^${COMMITTEE}Abänderungsantrag\\b.*?\\b(angenommen|abgelehnt)\\b\\s*(.*)$`, 's')
/** A committee's Abänderungsantrag as an item of its own. */
const AMENDMENT_RECORD = /^\/gegenstand\/[IVXLC]+\/AAA\/\d+(?:\/|$)/

/** The report's sentence on a refused one, with its two sides. */
const REFUSED_SENTENCE = /Abänderungsantr.*\b(?:keine (?:Stimmenm|M)ehrheit|nicht die (?:erforderliche )?(?:Mehrheit|Zustimmung der Ausschussmehrheit))\s*\((?:für den Antrag|dafür)\s*:\s*(.*?)\s*[,;]?\s*dagegen\s*:\s*(.*?)\s*\)/

/** The votes the report's text states on refused Abänderungsanträge; one it words otherwise is null. */
function refusedInText(paragraphs: readonly string[]): (RecordedVote[] | null)[] {
  return paragraphs.map(reportText).flatMap((p) => {
    const m = REFUSED_SENTENCE.exec(p)
    return m ? [letterVotesOf(tidyLetters(`dafür: ${m[1]}, dagegen: ${m[2]}`))] : []
  })
}

interface AmendmentStage {
  adopted: boolean
  motion: TraceLink | null
  votes: RecordedVote[] | null
}

function amendmentStagesOf(stages: readonly RawStage[] | null | undefined): AmendmentStage[] {
  return (stages ?? []).flatMap((s): AmendmentStage[] => {
    const html = s?.text ?? ''
    const m = AMENDMENT.exec(stripHtmlToText(html).trim())
    if (!m) return []
    const link = extractLinks(html).find((l) => AMENDMENT_RECORD.test(parliamentPathname(l.url) ?? ''))
    const adopted = m[1] === 'angenommen'
    // „einstimmig" beside a refusal would be the record's word for refusing it, not for the motion.
    const refusing = adopted ? null : clubVoteOf(m[2]!)
    return [{ adopted, motion: link ?? null, votes: adopted ? clubVotesOf(m[2]!) : refusing && [refusing] }]
  })
}

/**
 * The votes on Abänderungsanträge a report's record states, in its order,
 * each on a motion the page can name (header); null where it states none.
 */
export function committeeAmendmentsOf(stages: readonly RawStage[] | null | undefined, paragraphs: readonly string[]): CommitteeAmendments | null {
  const found = amendmentStagesOf(stages)
  if (!found.length) return null
  const named = found.filter((s) => s.motion || found.filter((other) => other.adopted === s.adopted).length === 1)
  // The sentences are held against the stages only where each has one: else none can be said to belong to a stage.
  const refused = found.filter((s) => !s.adopted)
  const stated = refusedInText(paragraphs)
  const vetoed = (s: AmendmentStage) => {
    if (s.adopted || !s.votes || stated.length !== refused.length) return false
    return stated.every((votes) => votes && !sameVotes(votes, s.votes!))
  }
  return {
    motions: named.map((s): CommitteeAmendment => {
      const { adopted, motion } = s
      if (!s.votes) return { adopted, motion, votes: null, unread: 'form' }
      return vetoed(s) ? { adopted, motion, votes: null, unread: 'contradiction' } : { adopted, motion, votes: s.votes }
    }),
    untold: named.length < found.length,
  }
}

/**
 * Whether the committee changed the item's text: its report recommends the
 * „veränderten" or the „unveränderten Gesetzesvorschlag". Null where it says
 * neither — a treaty, a refusing report.
 *
 * On every Vorlage and Antrag of GP XXVII and XXVIII whose record lists the
 * text's versions, „veränderten" and a listed Ausschussfassung go together,
 * but for two budget laws (67 and 68 d.B. XXVIII), whose committee's text the
 * list leaves out (27.12.2026).
 */
export function committeeChangedTextOf(stages: readonly RawStage[] | null | undefined): boolean | null {
  const words = voteStagesOf(stages).flatMap((s) => /des ((?:un)?veränderten) Gesetzesvorschlags/.exec(s.text)?.[1] ?? [])
  return words.length ? words.includes('veränderten') : null
}
