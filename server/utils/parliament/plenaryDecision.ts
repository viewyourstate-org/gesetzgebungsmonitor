/**
 * How the Nationalrat voted on an item whose record keeps no third reading
 * that adopted it (26.12.2026): a treaty, which it approves in one vote; a
 * motion whose committee recommends refusing it, where it votes on taking
 * note of that report; and a bill it refused in a reading (27.12.2026). Each
 * is a stage of „Plenarberatungen NR":
 *
 *   37. Sitzung des Nationalrates: Genehmigung
 *     Dafür: ÖVP, SPÖ, NEOS, GRÜNE, dagegen: FPÖ              (119 d.B. XXVIII)
 *   89. Sitzung …: Abstimmung: Antrag, den ablehnenden Ausschussbericht zur
 *     Kenntnis zu nehmen: angenommen Dafür: …, dagegen: …     (1179/A XXVII)
 *   74. Sitzung …: Gesetzesvorschlag in zweiter Lesung abgelehnt
 *     Dafür: ÖVP, FPÖ, dagegen: SPÖ, NEOS, JETZT (Gesetzentwurf findet nicht
 *     die erforderliche 2/3 Mehrheit, somit kein Gesetzesbeschluss …)
 *                                                             (110 d.B. XXVI)
 *
 * Without it the page showed the committee's vote and not the one that
 * decided. A vote on a report is given as the record words it, on the
 * report: a Klub against taking note of a refusal is not thereby recorded
 * for the motion. In a refused reading „Dafür" is for the bill.
 *
 * A PART REFUSED IS NOT THE BILL REFUSED. A reading that voted in parts has
 * a stage for each outcome, in either order (403 d.B. XXVIII, 2455 d.B.
 * XXVII, 981 d.B. XXIV): the bill failed in a reading only where that
 * reading adopted nothing and no third reading adopted it.
 *
 * WHY IT WAS REFUSED is said only in the record's own terms: a remark that
 * states the missing two-thirds majority. The remarks are a closed list; an
 * unknown one leaves the Klubs unread too, since it may bound the vote.
 *
 * PURE MODULE — only relative imports.
 */
import type { PlenaryDecision } from '../../../shared/types'
import { clubVoteOf, readClubVote } from './clubVote'
import { NR_PLENARY_PHASE, type RawPhase } from './detailJson'
import { stripHtmlToText } from './htmlText'

const SITTING = String.raw`^\d+\. Sitzung des Nationalrates\s*:\s*`
const FORMS: readonly (readonly [RegExp, Exclude<PlenaryDecision['kind'], 'ablehnung'>])[] = [
  [new RegExp(`${SITTING}Genehmigung(?=\\s|$)`), 'genehmigung'],
  [new RegExp(`${SITTING}(?:Abstimmung:\\s*)?Antrag, den ablehnenden Ausschussbericht zur Kenntnis zu nehmen\\s*[:,]\\s*angenommen\\b`), 'ablehnender-bericht'],
  [new RegExp(`${SITTING}(?:Abstimmung:\\s*)?Antrag, den Ausschussbericht zur Kenntnis zu nehmen\\s*[:,]\\s*angenommen\\b`), 'bericht'],
]

const READING = new RegExp(`${SITTING}Gesetzesvorschlag in (zweiter|dritter) Lesung (angenommen|abgelehnt)\\b\\s*(.*)$`)

/** What the record adds where a bill found no majority: there is no Gesetzesbeschluss (§ 82 GOG-NR). */
const NO_LAW = String.raw`(?:[,;] somit kein Gesetzesbeschluss des NR im Sinne(?: des)? § 82 Abs\. 2 Z\.? ?1 GOG(?:-NR)?)?`
/** The remarks after a refused reading's list, and whether each names the missing two-thirds majority. */
const REMARKS: readonly (readonly [RegExp, boolean])[] = [
  [/^$/, false],
  [new RegExp(`^\\((?:der )?Gesetzentwurf findet nicht die (?:verfassungsmäßig )?erforderliche (?:2/3[ -]|Zweidrittel)[Mm]ehrheit${NO_LAW}\\)$`), true],
  [/^\(Es liegt somit kein Gesetzesbeschluss des Nationalrates im Sinne des § 82 Abs\. 1 der Geschäftsordnung vor\.\)$/, false],
]
/** A namentliche Abstimmung: the reason stands inside its count, the Klubs nowhere (1929 d.B. XXVII). */
const ROLL_CALL = new RegExp(`^Namentliche Abstimmung \\(abgegebene Stimmen: \\d+, davon Ja-Stimmen: \\d+, Nein-Stimmen: \\d+; mangels erforderlicher 2/3-Mehrheit abgelehnt${NO_LAW}\\)$`)

/** The refusal of the bill, from the texts of the plenary's stages; null where no reading refused the whole of it. */
function refusalOf(texts: readonly string[]): PlenaryDecision | null {
  const readings = texts.flatMap((text) => {
    const m = READING.exec(text)
    return m ? [{ reading: m[1] === 'dritter' ? 'dritte' as const : 'zweite' as const, adopted: m[2] === 'angenommen', said: m[3]!.trim() }] : []
  })
  const inThird = readings.filter((r) => r.reading === 'dritte')
  const deciding = inThird.length ? inThird : readings
  const last = deciding.at(-1)
  if (!last || deciding.some((r) => r.adopted)) return null
  const refused = { kind: 'ablehnung', reading: last.reading } as const
  if (ROLL_CALL.test(last.said)) return { ...refused, twoThirdsMissed: true, vote: null }
  const [, list = '', remark = ''] = /^([^(]*)(.*)$/.exec(last.said) ?? []
  const known = REMARKS.find(([wording]) => wording.test(remark))
  return { ...refused, twoThirdsMissed: known?.[1] ?? false, vote: known ? clubVoteOf(list) : null }
}

/**
 * That decision, the last where the item came to plenary more than once;
 * null where the Verlauf states none. `vote` is null where the stage's Klubs
 * are not read: a remark beside the list („GRÜNE (G tw.)") leaves the whole
 * vote unread (`readClubVote`), and the page says so.
 */
export function findPlenaryDecision(phases: readonly RawPhase[] | null | undefined): PlenaryDecision | null {
  const texts = (phases ?? [])
    .filter((phase) => NR_PLENARY_PHASE.test((phase?.name ?? '').trim()))
    .flatMap((phase) => (phase.stages ?? []).map((stage) => stripHtmlToText(stage?.text ?? '').replace(/\s+/g, ' ').trim()))
  let decision: PlenaryDecision | null = refusalOf(texts)
  for (const text of texts) {
    const form = FORMS.find(([wording]) => wording.test(text))
    if (!form) continue
    const { vote } = readClubVote(text)
    decision = { kind: form[1], vote: vote ? { infavor: vote.for, against: vote.against } : null }
  }
  return decision
}
