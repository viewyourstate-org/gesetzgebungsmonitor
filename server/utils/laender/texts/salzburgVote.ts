/**
 * A vote as Salzburg's committee reports write it, on the item and on the
 * motions to change it (`salzburgLandtag.ts`, `salzburgMotions.ts`).
 *
 * PURE MODULE.
 */

/**
 * The vote in the Beschluss's own words: „Einstimmig", or „Mehrstimmig, mit
 * den Stimmen von ÖVP und FPÖ gegen die Stimmen von SPÖ, KPÖ PLUS und
 * GRÜNEN". The report writes the second as „Der Antrag wurde mit den Stimmen
 * von … gegen die Stimmen … – sohin mehrstimmig – zum Beschluss erhoben" —
 * read over 44 reports of 2025–2026, 20 of them so (23.10.2026); until then
 * only „einstimmig" was read, and every split vote went unsaid.
 */
export function voteOf(sentence: string): string | null {
  if (/\beinstimmig\b/.test(sentence)) return 'Einstimmig'
  const split = /(mit (?:den )?Stimmen (?:von |der |des )?.{2,160}?gegen die Stimmen? (?:von |der |des )?.{2,120}?)\s*[–-]\s*sohin\s+mehrstimmig/.exec(sentence)
  if (split) {
    const said = checkedVote(split[1]!.trim())
    return said ? `Mehrstimmig, ${said}` : 'Mehrstimmig'
  }
  return /\bmehrstimmig\b/.test(sentence) ? 'Mehrstimmig' : null
}

/*
 * Every word a split vote of the reports is made of (05.12.2026, read over
 * the 22 split votes of the 54 reports in the corpus cache): the Klubs as the
 * reports spell them, and the words between them. „der Abg. ohne
 * Fraktionszugehörigkeit" is the one mention of members, followed by their
 * names.
 */
const VOTE_WORDS: ReadonlySet<string> = new Set(['mit', 'den', 'der', 'des', 'die', 'von', 'Stimmen', 'Stimme', 'gegen', 'und', 'eine', 'sowie'])
/** The Klubs since 2013 under the name the page gives them, each in the reports' spellings; a new one goes in here. */
const KLUBS: Readonly<Record<string, readonly string[]>> = {
  ÖVP: ['ÖVP'], SPÖ: ['SPÖ'], FPÖ: ['FPÖ'], FPS: ['FPS'], FWS: ['FWS'], TSS: ['TSS'], 'KPÖ PLUS': ['KPÖ', 'PLUS'], NEOS: ['NEOS'], GRÜNE: ['GRÜNE', 'GRÜNEN', 'Grüne', 'Grünen'],
}
const VOTE_KLUBS: ReadonlySet<string> = new Set(Object.values(KLUBS).flat())
/** The Klub a word of the report opens with: „FPÖP" is a typo for „FPÖ" (LGBl. Nr. 82/2025); null for any other word. */
export const klubOf = (word: string | undefined): string | null =>
  Object.keys(KLUBS).find((klub) => KLUBS[klub]!.some((spelling) => word?.startsWith(spelling))) ?? null
const UNAFFILIATED = ['Abg.', 'ohne', 'Fraktionszugehörigkeit'] as const

/*
 * A deputy's name as the reports write it after that phrase: a surname
 * („C-D"), an academic title before or after it („Mag.", „MBA"), „und"
 * between two names. A word that says a role or a function is no name
 * (`ROLE_WORD`), and a run longer than `MAX_NAME_TOKENS` is not read as
 * names either.
 */
const NAME_WORD = /^\p{Lu}[\p{L}'’]*(?:-\p{Lu}[\p{L}'’]*)*$/u
const TITLES: ReadonlySet<string> = new Set(['Mag.', 'Mag.a', 'MMag.', 'Dr.', 'Dr.in', 'DDr.', 'Ing.', 'Dipl.-Ing.', 'Prof.', 'Bakk.', 'LL.M.', 'B.A.', 'M.A.'])
const ROLE_WORD = /^(?:Abg|LAbg|Abgeordnet|Klub|Präsident|Landesr|Landeshauptm|Bürgerm|Fraktion|Mitglied|Stimm|Vorsitz|Berichterstatt)/u
const MAX_NAME_TOKENS = 12

const bare = (token: string) => token.replace(/,$/, '')
const isVoteWord = (token: string | undefined) => token !== undefined && (VOTE_WORDS.has(bare(token)) || VOTE_KLUBS.has(bare(token)))
const isNameToken = (token: string) => {
  const t = bare(token)
  return t === 'und' || TITLES.has(t) || (NAME_WORD.test(t) && !ROLE_WORD.test(t))
}

/**
 * A split vote as the report says it, with the names of the deputies
 * without a Klub (08.12.2026, `docs/decisions/legal.md`, „A holder of
 * public office is named …": a vote cast as a member without a Klub is the
 * member's own; until then the names were dropped). The reports of the 15th
 * period name them („… und der Abg. ohne Fraktionszugehörigkeit A und B MBA
 * gegen …"; 7 of 53 votes in the corpus cache, decided 2015–2018): after „der
 * Abg. ohne Fraktionszugehörigkeit" come their names, up to the next word of
 * the vote — a Klub, „gegen", or an „und" before one.
 *
 * FAIL-SAFE: the vote may hold only the words of a vote (`VOTE_WORDS`,
 * `VOTE_KLUBS`), that phrase, and after it names in the shape the reports
 * use (`isNameToken`). Anything else — a name in another form („des
 * Abgeordneten Huber", „LAbg."), a role, free text, a Klub the reports have
 * not used yet — gives null, and the vote is said as „Mehrstimmig" alone:
 * one thing less, never text the monitor cannot place.
 */
export function checkedVote(vote: string): string | null {
  const tokens = vote.trim().split(/\s+/)
  for (let i = 0; i < tokens.length;) {
    const isMark = UNAFFILIATED.every((word, k) => bare(tokens[i + k] ?? '') === word)
    if (!isMark) {
      if (!isVoteWord(tokens[i])) return null
      i++
      continue
    }
    i += UNAFFILIATED.length
    // The names: every token up to the vote's next word; an „und" between two names is theirs.
    const from = i
    while (i < tokens.length && !(isVoteWord(tokens[i]) && !(bare(tokens[i]!) === 'und' && !isVoteWord(tokens[i + 1])))) i++
    const names = tokens.slice(from, i)
    if (names.length > MAX_NAME_TOKENS || !names.every(isNameToken) || bare(names[0] ?? 'A') === 'und' || bare(names.at(-1) ?? 'A') === 'und') return null
  }
  return tokens.join(' ')
}
