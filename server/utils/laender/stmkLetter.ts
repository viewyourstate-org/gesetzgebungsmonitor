/**
 * The two days of a Begutachtung in the two oldest archives of Steiermark's
 * PALLAST (29.12.2026; „THE TWO OLDEST ARCHIVES" in the head of
 * `steiermark.ts`): the interface names neither there, the Land's cover
 * letter to the bodies it asks names both.
 *
 * THE START is the letter's own day, „Graz, am 28. Juli 2011", or, where the
 * Land filed the mail it sent, its „Datum: Montag, 06. September 2010".
 * THE FRIST is the day its request names: „zur Stellungnahme bis spätestens
 * Freitag, den 15. April 2011".
 *
 * PRECISION BEFORE COVERAGE: a day is taken only where the letter names one
 * and no other in that place, the two only where they fit each other
 * (`fits`), and none from a letter without a Frist: that is no letter asking
 * for Stellungnahmen. And none from a letter that names neither the draft's
 * Geschäftszahl nor a word of its law (`isLetterOf`): the Land filed the
 * Sozialhilfegesetz's under the Jagdgesetz of 2014, a week's Frist that was
 * not the Jagdgesetz's. A letter dated later than the draft was filed in PALLAST carries
 * a typing error (Patientenentschädigung, „12. Dezember 2012" with a Frist of
 * 20. Jänner 2012): its Frist stands, its day does not. What is not taken is
 * a gap on the page, never a guess.
 *
 * Pure: no Nitro, so the tests and scripts run it.
 */
import { landDate } from './draftKind'
import { stmkTitleWords } from './stmkLandtag'

export interface StmkLetterDays {
  startedAt: string | null
  deadline: string | null
}

/** What a letter is held against: the draft's Geschäftszahl and title, and the day it was filed in PALLAST (`tsApproval`), never before the letter's. */
export interface StmkLetterDraft {
  gz: string | null
  title: string
  filedAt: string | null
}

// „15. April. 2014", „16 . Dezember 2013" and „31.07.09" among them.
const DATE = String.raw`(\d{1,2}\s*\.\s*(?:\d{1,2}\.\s*|\p{L}+\.?\s+)\d{4}|\d{1,2}\.\d{1,2}\.\d{2}(?!\d))`
const WEEKDAY = String.raw`(?:(?:Montag|Dienstag|Mittwoch|Donnerstag|Freitag|Samstag|Sonntag),?\s*)?`
const LETTER_DAY_RE = new RegExp(String.raw`\bGraz,?\s*(?:(?:am|den)\s*)?${DATE}`, 'gu')
const MAIL_DAY_RE = new RegExp(String.raw`^\s*(?:Datum|Gesendet):\s*${WEEKDAY}${DATE}`, 'gmu')
// „Beilagen" stands in the letter's margin and comes between the lines of the text.
const FRIST_RE = new RegExp(String.raw`\bbis\s+(?:(?:spätestens|längstens|einschließlich|zum|zu|Beilagen)\s+)*${WEEKDAY}(?:(?:den|dem)\s+)?${DATE}`, 'giu')

/** The one day `re` finds; null for none and for two. */
function oneDay(text: string, re: RegExp): string | null {
  const days = new Set([...text.matchAll(re)].map((m) => landDate(m[1]!.replace(/^(\d+)\s+/, '$1').replace(/(\p{L})\./u, '$1').replace(/\.(\d{2})$/, '.20$1'))))
  return days.size === 1 ? [...days][0]! : null
}

const DAY = 24 * 60 * 60 * 1000
/** A Frist ends after its letter, and none of the Land's ran longer than half a year. */
const fits = (start: string, frist: string): boolean => frist > start && Date.parse(frist) - Date.parse(start) <= 183 * DAY

const squash = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** Whether the letter is the draft's: it names its Geschäftszahl, or a distinctive word of its title. */
function isLetterOf(text: string, { gz, title }: StmkLetterDraft): boolean {
  const letter = squash(text)
  return (!!gz && letter.includes(squash(gz))) || [...stmkTitleWords(title)].some((w) => letter.includes(squash(w)))
}

/** The days the cover letter of `draft` names, from the letter's text. */
export function stmkLetterDays(text: string, draft: StmkLetterDraft): StmkLetterDays {
  if (!isLetterOf(text, draft)) return { startedAt: null, deadline: null }
  const day = oneDay(text, LETTER_DAY_RE) ?? oneDay(text, MAIL_DAY_RE)
  const startedAt = day && draft.filedAt && day > draft.filedAt ? null : day
  const deadline = oneDay(text, FRIST_RE)
  if (!deadline || (startedAt && !fits(startedAt, deadline))) return { startedAt: null, deadline: null }
  return { startedAt, deadline }
}
