/**
 * The vote on a step of Parliament's Verlauf, by Klub — one reader for every
 * record that keeps it in the shape „Dafür: A, B, dagegen: C": the steps of
 * a Petition, a Bürgerinitiative or a Volksbegehren (`anliegen.ts`), the
 * Bundesrat's decision on a law (`findBundesratDecision`, 05.12.2026), a
 * committee's vote (`committeeVote.ts`) and the Nationalrat's on a treaty or
 * a refused motion (`plenaryDecision.ts`, both 26.12.2026).
 *
 * Two readers. `readClubVote` takes the one plain list and any name in it,
 * and still says „mehrstimmig" where it finds no list: for an Anliegen's
 * step, the Bundesrat's decision and the Nationalrat's on a treaty or a
 * report. `clubVotesOf` and `clubVoteOf` read a closed grammar, letters and
 * votes in parts included, and name no Klub where one word is left over: for
 * a vote on a law, an Antrag or an Abänderungsantrag.
 *
 * PURE MODULE — no Nuxt auto-imports, only relative imports, so vitest and
 * the scripts can execute it directly.
 */
import type { AnliegenClubVote, KlubVote, RecordedVote } from '../../../shared/types'
import { CLUB_NAMES, KLUB_NAMES } from '../../../shared/utils/clubs'

/**
 * A club as the vote line writes it, by the name the table gives its code:
 * the lines of GP XX and XXI write the Freiheitlichen „F" and the Liberales
 * Forum „L" (818 „F" and 203 „L" in the vote lines of the 1,513 cached
 * Anliegen records, 13.12.2026; every other name there is written out,
 * „F-BZÖ" included), and so do the third reading's lists of those periods
 * (`parseVote`, 26.12.2026). A written-out name is no key of the table and
 * stays as it stands; only the table's own keys count, never an inherited
 * one such as „constructor".
 */
export function clubName(token: string): string {
  return Object.hasOwn(CLUB_NAMES, token) ? CLUB_NAMES[token]! : token
}

/** A club code as the vote lines spell them: letters, a hyphen, a space — never a digit. */
const CLUB_TOKEN = /^[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß -]{0,29}$/
const CLUB_VOTE = /\bDafür:\s*(.+?),\s*dagegen:\s*(.*)$/

/**
 * The vote on a step. Only the shape „Dafür: A, B, dagegen: C" is read into
 * clubs. Anything else that records a split — „mehrstimmig ( dafür S, V; …
 * )" of GP XXV, or the first shape with a remark after it („(dafür teilweise
 * …)", „( nicht anwesend … )": 21 stages of the Petitionen and
 * Bürgerinitiativen of GP XXV–XXVIII, 12 of the Volksbegehren) — says no more
 * than that a majority carried it: a club named „dagegen" that partly voted
 * for would be our misreading. „Einstimmig" alone is neither.
 */
export function readClubVote(text: string): { vote: AnliegenClubVote | null; majorityOnly: boolean } {
  const m = CLUB_VOTE.exec(text)
  if (m?.[1] !== undefined && m[2] !== undefined) {
    const forRaw = m[1]
    const againstRaw = m[2].trim()
    const remark = /[(;)]/.test(forRaw) || /[(;)]/.test(againstRaw)
    const forClubs = forRaw.split(',').map((c) => c.trim())
    const againstClubs = againstRaw === '-' ? [] : againstRaw.split(',').map((c) => c.trim())
    if (!remark && [...forClubs, ...againstClubs].every((c) => CLUB_TOKEN.test(c))) {
      return { vote: { for: forClubs.map(clubName), against: againstClubs.map(clubName) }, majorityOnly: false }
    }
    return { vote: null, majorityOnly: true }
  }
  return { vote: null, majorityOnly: /\bmehrstimmig\b/i.test(text) }
}

// ---------------------------------------------------------------------------
// The closed grammar: every word is read, or no Klub is named
// ---------------------------------------------------------------------------

/** Klub codes as the letter lists write them. */
export const CLUB_LETTER = `[${Object.keys(CLUB_NAMES).join('')}]`
/** A list of them: „V, S, N", „-" for nobody. */
const LETTERS = `(?:${CLUB_LETTER}(?:\\s*,\\s*${CLUB_LETTER})*|-)`
/** One vote in letters: „einstimmig", or both sides. „dafür:" is missing once in 477 reports (2375 d.B. XXVII). */
const LETTER_VOTE = new RegExp(`^(?:einstimmig|(?:mit Stimmenmehrheit |mehrstimmig )?(?:dafür:\\s*)?(${LETTERS})\\s*[,;]\\s*dagegen:\\s*(${LETTERS}))$`)
/** What opens a vote in parts. */
const SPLIT_LEAD = /^(?:(?:in )?[Gg]etrennter? Abstimmung|(?:mit )?wechselnden? Mehrheiten)\b\s*/

const klubsOf = (letters: string) => (letters === '-' ? [] : letters.split(/\s*,\s*/).map((l) => CLUB_NAMES[l]!))

/** A vote as a comparable key, whatever the order of its Klubs. */
export const sidesOf = (vote: RecordedVote) => ('einstimmig' in vote ? 'einstimmig' : `${[...vote.infavor].sort().join('+')}|${[...vote.against].sort().join('+')}`)

export function addVote(votes: RecordedVote[], vote: RecordedVote): void {
  if (!votes.some((v) => sidesOf(v) === sidesOf(vote))) votes.push(vote)
}

/** Whether a vote can have been held as read: somebody voted, and no Klub stands on both sides. */
const holds = (vote: RecordedVote) =>
  'einstimmig' in vote || (vote.infavor.length + vote.against.length > 0 && !vote.infavor.some((k) => vote.against.includes(k)))

/**
 * The votes a text in letters states, in its order, each once, or null where
 * any word is left over. „Getrennte Abstimmung (mit wechselnden Mehrheiten
 * (dafür: V, G, N, dagegen: S, F bzw. einstimmig))": the outer words and the
 * brackets go, the rest falls apart at „bzw." and „teils". Which part of the
 * bill got which vote, neither the record nor the report says.
 */
export function letterVotesOf(text: string): RecordedVote[] | null {
  let rest = text.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim()
  for (let m = SPLIT_LEAD.exec(rest); m; m = SPLIT_LEAD.exec(rest)) rest = rest.slice(m[0].length)
  const votes: RecordedVote[] = []
  for (const raw of rest.split(/\s*,?\s*\bbzw\.\s*|(?:^|\s*,\s*)teils\s+/)) {
    const part = raw.trim()
    if (!part) continue
    const m = LETTER_VOTE.exec(part)
    if (!m) return null
    addVote(votes, m[1] ? { infavor: klubsOf(m[1]), against: klubsOf(m[2]!) } : { einstimmig: true })
  }
  return votes.length ? votes : null
}

/** A side of the list by names, „-" for nobody; null where a name is no Klub's. */
function namedKlubs(side: string): string[] | null {
  const klubs = side.trim() === '-' ? [] : side.split(',').map((k) => clubName(k.trim()))
  return klubs.every((k) => KLUB_NAMES.has(k)) ? klubs : null
}

/** The plain list by Klub names, „Dafür: ÖVP, SPÖ, dagegen: FPÖ"; null for any other text. */
function namedVoteOf(said: string): KlubVote | null {
  const m = /^Dafür:\s*([^:;()]+?),\s*dagegen:\s*([^:;()]+)$/.exec(said.trim())
  const infavor = m && namedKlubs(m[1]!)
  const against = m && namedKlubs(m[2]!)
  return infavor && against ? { infavor, against } : null
}

/**
 * The votes a stage states after its motion, by Klub names or in letters
 * (26.12.2026 for a committee's, 27.12.2026 for an Abänderungsantrag's and a
 * refused reading's); null where one word or name is not understood.
 */
export function clubVotesOf(said: string): RecordedVote[] | null {
  const named = namedVoteOf(said)
  const votes = named ? [named] : letterVotesOf(said)
  return votes?.every(holds) ? votes : null
}

/** The same where only one vote by Klub can stand: null for a vote in parts and for a bare „einstimmig". */
export function clubVoteOf(said: string): KlubVote | null {
  const [vote, ...more] = clubVotesOf(said) ?? []
  return vote && !more.length && !('einstimmig' in vote) ? vote : null
}
