/**
 * The Kundmachung of a Land's draft, found by the monitor itself in the
 * Landesgesetzblatt (22.10.2026) — for the Länder whose own pages stop at
 * the Begutachtung (Salzburg, Wien, Oberösterreich's Verordnungen).
 *
 * BY TITLE, and measured before it was built:
 * on the 83 Oberösterreich Gesetze whose Landtag record names the LGBl, 77
 * right, 2 wrong, 4 not found; on Salzburg's closed drafts since 2015,
 * 91,5 % found. Held against the texts (a law's Regierungsvorlage, which RIS
 * links, and a Verordnung's own Landesgesetzblatt), the title search is right
 * on 262 of 267 Salzburg laws and 355 of 357 Verordnungen (22.10.2026). The
 * rule that carried it:
 *
 * - Candidates: the Land's LGBl of the matching type (a Gesetz is a
 *   Landes(verfassungs)gesetz, a Verordnung a Verordnung or Kundmachung),
 *   kundgemacht 0–730 days after the draft's start (or Fristende).
 * - Similarity on the DISTINCTIVE words only — law names, places, the
 *   subject. The template („Gesetz, mit dem das Salzburger … geändert
 *   wird") is stop words: whole-string similarity made the
 *   Wettunternehmergesetz look like the Landwirtschaftskammergesetz.
 * - Accepted when at least 80 % of the draft's words stand in the LGBl's
 *   title; the best by F1, and among equals the earliest.
 * - A law the Landtag passed on or before the draft's Frist is not its
 *   outcome (04.12.2026, `lawDecidedAt`): laws only, and only where the
 *   draft has a Frist. Asked of the rest it removes right finds: Burgenland
 *   issues Verordnungen before its own Frist ends, and Salzburg's register
 *   dates some drafts after their law's Beschluss.
 * - A draft „für das Jahr 2017" is carried out by the Landesgesetzblatt of
 *   that year, never by the next one's (30.12.2026, `draftYear`): the same
 *   Verordnung comes every year, and years are no distinctive words.
 * - A Landesgesetzblatt the Land itself names at a draft is no other
 *   draft's (30.12.2026). Burgenland writes the number at both drafts of a
 *   second round (four numbers), so one it names at a later draft alone
 *   says the earlier one did not become it: the Verordnung on the
 *   Photovoltaikabgabe of 2024 took its amendment's of 2025.
 * - Where the Land says so little that a wrong find cannot be told
 *   (Oberösterreich's Verordnungen, 26.12.2026), one Landesgesetzblatt
 *   carries out one draft (`ONE_DRAFT_PER_LGBL`).
 * - Of two Salzburg Verordnungsentwürfe months apart, the later one's
 *   Landesgesetzblatt is not the earlier's too (30.12.2026,
 *   `LATER_ROUND_HOLDS`).
 *
 * Two guards were built and taken out again the same day, each refuted by
 * the oracle:
 * - An F1 floor against omnibus laws: all seven oracle finds below F1 0,4
 *   are RIGHT — a short-named law („Oö. Deregulierungsgesetz 2025") is
 *   kundgemacht under a title that lists every law it amends.
 * - One LGBl, one draft, for every Land: the oracle holds two
 *   Begutachtungen of the Feuerwehrgesetz (2023, 2024) and one
 *   Kundmachung. A second round shares the first one's LGBl. (The twelve
 *   Salzburg „drafts" claiming one LGBl were one draft filed as twelve
 *   annexes — `salzburgDrafts`.)
 *
 * It searches both of RIS's collections (`fetchDraftLgblIndex`); the older
 * one, up to 2013 or 2014, holds short titles, and a miss there says as
 * little as elsewhere. Where a Land's finds are decided by text, the texts
 * under those short titles are asked too (`shortTitled`): of Salzburg's 329
 * drafts from before 2015 without a find, 155 got theirs (30.12.2026).
 *
 * What it cannot see: the same law amended twice inside the window takes
 * the earlier Kundmachung (both oracle errors). Hence the asymmetry the
 * page keeps, as for the Bund's Verordnungen: a find stands with
 * its link, to be checked; a miss is „keine Kundmachung gefunden", never
 * „nicht kundgemacht".
 */
import type { LandCode, LandConsultation, LandStage } from '#shared/types'
import type { LgblLawMeta } from './landLaws'
import { landDate } from './draftKind'

export interface LgblEntry {
  /** „LGBl. Nr. 57/2026" */
  nr: string
  /** RIS's type: Landesgesetz, Landesverfassungsgesetz, Verordnung, Kundmachung, Sonstiges. */
  typ: string
  titel: string
  /** ISO date of the Kundmachung. */
  datum: string
  /** The ELI link RIS gives; an older one's document page. */
  url: string | null
  /** From RIS's collection of the not authentic ones (`fetchDraftLgblIndex`): number, day, short title and text, and no draft is compared with it. */
  older?: true
  /** A law's further fields — route, Beschluss, materials (`lawMetaOf`, 10.11.2026); absent on Verordnungen. */
  meta?: LgblLawMeta
}

/** Per draft: the find, or why there is none. */
export type LgblResult =
  | { state: 'gefunden'; stage: LandStage }
  | { state: 'nicht-gefunden' }
  /** Begun before the first Landesgesetzblatt searched: a miss proves nothing. */
  | { state: 'vor-ris' }

const WINDOW_DAYS = 730
const MIN_CONTAINMENT = 0.8

const TYPES: Record<LandConsultation['kind'], ReadonlySet<string>> = {
  gesetz: new Set(['Landesgesetz', 'Landesverfassungsgesetz']),
  verordnung: new Set(['Verordnung', 'Kundmachung']),
}

/**
 * Whether a Landesgesetzblatt can carry out a draft of this kind, by RIS's
 * type. Under „Sonstiges" it files agreements, Beschlüsse of the Landtag and
 * twelve of the Verlautbarungen on the Kostenbeiträge that Salzburg puts
 * out as a draft every year (30.12.2026).
 */
const isOfKind = (kind: LandConsultation['kind'], e: Pick<LgblEntry, 'typ' | 'titel'>): boolean =>
  TYPES[kind].has(e.typ) || (kind === 'verordnung' && e.typ === 'Sonstiges' && /^Verlautbarung\b/.test(e.titel))
/** Whether RIS files an entry as a law, in either collection: what the draft of a Gesetz can become. Whether it has a page as one, `isLawEntry` says (`landLaws.ts`). */
export const filedAsLaw = (e: Pick<LgblEntry, 'typ'>): boolean => TYPES.gesetz.has(e.typ)

/** The months as Austrian law writes them, for a day in a title. */
export const MONTHS = 'jänner|januar|februar|märz|april|mai|juni|juli|august|september|oktober|november|dezember'
const STOP = new Set(`gesetz gesetzes landesgesetz verordnung kundmachung landesverfassungsgesetz mit dem der die das des den wird werden
geändert geaendert änderung aenderung erlassen erlassung und sowie über ueber zur zum von vom für fuer ein eine einer eines im in an auf
salzburger salzburg oö oberösterreichische oberösterreich wiener wien tiroler tirol kärntner kärnten
burgenländische burgenländischen burgenländisches burgenland bgld nö niederösterreichische niederösterreichischen niederösterreich
steiermärkische steiermärkischen steiermärkisches steiermark stmk vorarlberger vorarlberg landesregierung landeshauptmannes landeshauptfrau landeshauptmann land landes
inkl textgegenüberstellung tgü erläuterungen novelle betreffend durch`.split(/\s+/))

const TITLE_DATE_RE = new RegExp(`\\bvom \\d{1,2}\\. (?:${MONTHS}) \\d{4}`, 'giu')

/** The title reduced to what can match: no date, no years, no punctuation. */
export function lgblNorm(title: string): string {
  return title.toLowerCase()
    .replace(TITLE_DATE_RE, ' ')
    .replace(/\b(?:der|des) (?:oö\. |salzburger |wiener |tiroler |kärntner |burgenländischen |nö |steiermärkischen |vorarlberger )?landesregierung\b/gu, ' ')
    .replace(/\b(?:entwurf|begutachtung)\b/gu, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    // Years wander between draft and Kundmachung („Novelle 2024" → „2025").
    .replace(/\b(?:19|20)\d\d\b/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** The distinctive words: the title without its template. */
export function lgblWords(title: string): Set<string> {
  return new Set(lgblNorm(title).split(' ').filter((w) => w.length > 1 && !STOP.has(w)))
}

/**
 * The words of a title whose names are read through their hyphens:
 * „Naturschutzgebiets-Verordnung" and „Naturschutzgebietsverordnung" are one.
 * „Kinderbildungs- und …" ends in one and stays, and so does the
 * Landes-Verfassungsgesetz, which joined would be the type of a law (`STOP`).
 */
const compoundWords = (title: string): Set<string> =>
  lgblWords(title.replace(/(?<!\bLandes)-(?=\p{L})/gu, '').replace(/(?<!\bLandes)- (?=\p{Lu})/gu, ''))

/** The years a title names, its own date's left out. */
const titleYears = (title: string): string[] => title.replace(TITLE_DATE_RE, ' ').match(/\b(?:19|20)\d\d\b/g) ?? []

/**
 * The year a draft is for, where its title says „Jahr 2017": Salzburg and
 * Burgenland set the same contributions and rates anew each year, under one
 * title. A year without the word is a law's name („Gemeindewahlordnung
 * 1998") or wanders („Novelle 2024" → „2025") and tells nothing: held
 * against all 3,526 drafts of Salzburg, Steiermark and Burgenland, any year
 * changed thirteen finds, two of them for the worse.
 */
const draftYear = (title: string): string | null => /\bJahr(?:e|es)? ((?:19|20)\d\d)\b/u.exec(title)?.[1] ?? null

/** What a Landesgesetzblatt's years say to a draft „für das Jahr 2017" (`draftYear`): of that year, or of another; neither where the draft names none so. */
function yearRule(draftTitle: string): { isSame: (years: readonly string[]) => boolean; isOther: (years: readonly string[]) => boolean } {
  const year = draftYear(draftTitle)
  const named = titleYears(draftTitle)
  const isSame = (years: readonly string[]) => year !== null && years.includes(year)
  return { isSame, isOther: (years) => year !== null && !isSame(years) && years.some((y) => !named.includes(y)) }
}

/** Passed before its Begutachtung ended, a law is not this draft's (see above). */
const passedTooEarly = (draft: Pick<LandConsultation, 'deadline'>, decidedAt: string | null): boolean =>
  decidedAt !== null && draft.deadline !== null && decidedAt <= draft.deadline

/** Whether a Landesgesetzblatt is about the draft's matter: at least half of the draft's distinctive words stand in its title. */
export function sameMatter(draftTitle: string, lgblTitle: string): boolean {
  const words = lgblWords(draftTitle)
  const other = lgblWords(lgblTitle)
  return words.size > 0 && [...words].filter((w) => other.has(w)).length / words.size >= 0.5
}

/** A title as one run of letters and digits: „Tierkörper-Beseitigungsverordnung" and „Tierkörperbeseitigungs-Verordnung" are one name. */
const titleRun = (title: string): string => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** Whether a Landesgesetzblatt's title names another year than the draft's: „Pensionsverordnung 2014" to a draft of the „Pensionsverordnung 2013". Never to a draft that names none. */
export function namesOtherYear(draftTitle: string, lgblTitle: string): boolean {
  const own = titleYears(draftTitle)
  return own.length > 0 && titleYears(lgblTitle).some((y) => !own.includes(y))
}

/** Fewer letters say too little to look for in a draft's title. */
const MIN_SHORT_TITLE = 8

/**
 * The Landesgesetzblätter of RIS's older collection whose short title the
 * draft's title holds, word for word (30.12.2026). That collection files
 * „Maiswurzelbohrer-Verordnung" for what the draft calls „Verordnung … zur
 * Bekämpfung des Maiswurzelbohrers (Maiswurzelbohrer-Verordnung)", and
 * `matchLgbl` asks the other way round, for the draft's words in the
 * Landesgesetzblatt's title.
 *
 * CANDIDATES, NEVER FINDS: a draft that changes five laws holds the title of
 * every amendment of one of them. `resolveByWording` lets the texts decide.
 * RIS's type is not asked: it files the Landeskliniken-Gebühren-Verordnung
 * 2012 (LGBl. Nr. 28/2012) as a Landesgesetz, and its draft took the next
 * year's.
 */
export function shortTitled(draft: Pick<LandConsultation, 'kind' | 'title' | 'startedAt' | 'deadline' | 'placedAt' | 'fristGap'>, lgbl: readonly LgblEntry[]): LgblEntry[] {
  const ref = filedAt(draft) ?? draft.deadline
  if (!ref) return []
  const from = Date.parse(ref)
  const run = titleRun(draft.title)
  const year = yearRule(draft.title)
  return lgbl.filter((e) => {
    if (!e.older) return false
    const at = Date.parse(e.datum)
    if (at < from || at > from + WINDOW_DAYS * DAY_MS || year.isOther(titleYears(e.titel)) || passedTooEarly(draft, lawDecidedAt(e))) return false
    const words = [...lgblWords(e.titel)]
    return words.join('').length >= MIN_SHORT_TITLE && words.every((w) => run.includes(w))
  })
}

const LAW_DATE_RE = new RegExp(`^\\s*(?:Landes)?(?:verfassungs)?gesetz\\s+vom\\s+(\\d{1,2})\\.\\s*(${MONTHS})\\s+(\\d{4})`, 'iu')

/**
 * „Gesetz vom 30. September 2026, mit dem …" — the Landtag's Beschluss, as
 * the title of a law carries it in Burgenland, Kärnten, Salzburg, the
 * Steiermark and Tirol; the day Steiermark, Tirol and Kärnten give in no
 * field. A law's title only: a Verordnung's date is the government's, and
 * not always right (Burgenland's LGBl. Nr. 10/2024 is dated a year early).
 * A date that does not exist is none (`landDate`).
 */
export function titleDecisionDate(title: string): string | null {
  const m = LAW_DATE_RE.exec(title)
  return m ? landDate(`${m[1]}. ${m[2]} ${m[3]}`) : null
}

const DAY_IN_TEXT_RE = new RegExp(`Gesetz\\s+vom\\s+(\\d{1,2})\\.\\s*(${MONTHS})\\s+(\\d{4})`, 'iu')

/**
 * The day of the Beschluss off a Landesgesetzblatt's text, which opens with
 * the law's full title, for one whose RIS record names none in a field or in
 * its short title (30.12.2026: the older collection's, 53 of 54 texts read).
 * The first day named, and only one in the year before the Kundmachung: a
 * law that amends another names that one's day too.
 */
export function textDecisionDate(text: string, promulgated: string): string | null {
  const m = DAY_IN_TEXT_RE.exec(text)
  const day = m ? landDate(`${m[1]}. ${m[2]} ${m[3]}`) : null
  return day && day <= promulgated && Date.parse(promulgated) - Date.parse(day) <= 366 * DAY_MS ? day : null
}

/**
 * The day the Landtag passed a law: RIS's field where it has one, else the
 * title's — the two agree on 850 of the 851 laws that carry both, once a
 * day apart. Null for anything but a law: a Verordnung has no Beschluss.
 */
export function lawDecidedAt(e: LgblEntry): string | null {
  return filedAsLaw(e) ? e.meta?.beschluss ?? titleDecisionDate(e.titel) : null
}

const DAY_MS = 86_400_000

/**
 * The Länder where one Landesgesetzblatt carries out one Verordnungsentwurf
 * of this search. Oberösterreich's (26.12.2026): of 134 closed ones two
 * claimed another draft's, and nothing on the Land's pages contradicts a
 * wrong find. A second round of the same Verordnung then keeps the
 * Landesgesetzblatt for one of its two drafts, and the other says „keine
 * Kundmachung gefunden", the weaker claim.
 */
const ONE_DRAFT_PER_LGBL: readonly LandCode[] = ['ooe']

/** Whether a draft's Landesgesetzblatt is no other draft's (`ONE_DRAFT_PER_LGBL`), so that a search without all of its kind can give it another's. */
export const oneDraftPerLgbl = (d: Pick<LandConsultation, 'land' | 'kind'>): boolean => d.kind === 'verordnung' && ONE_DRAFT_PER_LGBL.includes(d.land)

/**
 * The Länder whose Verordnungen come again every year or so under one title,
 * with no word of the Land's on what became of a draft: one of them that was
 * never kundgemacht, or under a title RIS words otherwise, took the next
 * one's (30.12.2026: sbg-22825 of September 2020 the Kehrtarif of November
 * 2021, for which sbg-25030 was sent out in October 2021). Burgenland, which
 * names the numbers itself, has six such pairs: the later draft's is right in
 * all six, the earlier's in one, a second round; that one then says „keine
 * Kundmachung gefunden", the weaker claim. Not for a Gesetz: a second round
 * is as frequent there, and the Regierungsvorlage tells.
 */
const LATER_ROUND_HOLDS: readonly LandCode[] = ['sbg']

/** Two drafts filed no further apart are one, filed twice: Salzburg's pairs lie 0 to 43 days apart, or 90 and more. */
const ONE_ROUND_DAYS = 60

interface Claim { entry: LgblEntry; f1: number; candidates: number }

/** A draft in the search: its reference day, its claim, the Landesgesetzblätter another draft holds (`settleDoubleClaims`), and its own where that is certain already. */
interface Searched { draft: LandConsultation; ref: string; claim: Claim | null; taken: Set<string>; certain: string | null }

/** A search's best candidate, and whether one the words matched was set aside: passed too early, or another draft's. */
interface Search { best: Claim | null; setAside: boolean }

/**
 * A law's abbreviation behind its name: „Wettunternehmergesetz – S.WuG",
 * „Kinderbildungs- und -betreuungsgesetz 2019 – S. KBBG", „… – LDHG 2019".
 * Two capitals and no run of four small letters: „– EU-Anpassung" is a word
 * of the title and stays.
 */
const DASHED_ABBREVIATION_RE = /\s[–—-]\s(?:(?:S|Bgld|Stmk|Oö|NÖ)\.\s?)?(?![^\s,;]*\p{Ll}{4})[\p{L}.-]*\p{Lu}[\p{L}.-]*\p{Lu}[\p{L}.-]*(?:\s(?:19|20)\d\d)?(?=[\s,;]|$)/gu

/** The best candidate for one draft. */
function bestFor(draft: LandConsultation, index: readonly IndexedEntry[], ref: string, taken: ReadonlySet<string>): Claim | null {
  const full = bestForWords(lgblWords(draft.title), draft, index, ref, taken, 'words')
  if (full.best) return full.best
  // The whole title was found, in a law passed before the Frist ended or in
  // another draft's: a looser search would only find another law, a later
  // amendment of the same one.
  if (full.setAside) return null
  // A draft that explains itself in brackets the Kundmachung leaves out
  // („… Fischereiverordnung geändert wird (Managementmaßnahme Signalkrebs
  // Pacifastacus leniusculus)", „(NG-VO)"), or gives the law's abbreviation
  // behind a dash (`DASHED_ABBREVIATION_RE`): once more without them, where
  // what remains still says what law it is — two distinctive words, or one
  // that is a law's name.
  const core = lgblWords(draft.title.replace(/\([^)]*\)/g, ' ').replace(DASHED_ABBREVIATION_RE, ' '))
  const named = core.size === 1 && /^.{8,}(?:gesetz|verordnung|ordnung|statut)$/.test([...core][0]!)
  const short: Search = core.size >= 2 || named ? bestForWords(core, draft, index, ref, taken, 'words') : { best: null, setAside: false }
  if (short.best || short.setAside) return short.best
  // The whole title once more, where the Kundmachung sets a hyphen elsewhere.
  return bestForWords(compoundWords(draft.title), draft, index, ref, taken, 'compounds').best
}

function bestForWords(words: Set<string>, draft: LandConsultation, index: readonly IndexedEntry[], ref: string, taken: ReadonlySet<string>, by: 'words' | 'compounds'): Search {
  if (!words.size) return { best: null, setAside: false }
  const from = Date.parse(ref)
  const to = from + WINDOW_DAYS * DAY_MS
  let best: Claim | null = null
  let candidates = 0
  let setAside = false
  const year = yearRule(draft.title)
  for (const e of index) {
    if (!isOfKind(draft.kind, e.entry)) continue
    const at = Date.parse(e.entry.datum)
    if (at < from || at > to) continue
    if (year.isOther(e.years)) continue
    const ofYear = year.isSame(e.years)
    let shared = 0
    // The older collection writes the year without the word („… davon - 2014").
    for (const w of words) if (e[by].has(w) || (ofYear && w === 'jahr')) shared++
    if (shared / words.size < MIN_CONTAINMENT - 1e-9) continue
    if (passedTooEarly(draft, e.decidedAt)) {
      setAside = true
      continue
    }
    const f1 = (2 * shared) / (words.size + e[by].size)
    candidates++
    // Another draft's, but still a candidate by its title: what is left is not the single one.
    if (taken.has(e.entry.nr)) {
      setAside = true
      continue
    }
    if (!best || f1 > best.f1 + 1e-4 || (Math.abs(f1 - best.f1) <= 1e-4 && e.entry.datum < best.entry.datum)) {
      best = { entry: e.entry, f1, candidates: 0 }
    }
  }
  if (best) best.candidates = candidates
  return { best, setAside }
}

/** Between two drafts for one Landesgesetzblatt: the better fit of the title, at a tie the nearer Frist; 0 where neither says. */
function heldBetter(a: Searched, b: Searched): number {
  const f1 = b.claim!.f1 - a.claim!.f1
  return Math.abs(f1) > 1e-4 ? f1 : b.ref.localeCompare(a.ref)
}

/** One Landesgesetzblatt, one draft (`ONE_DRAFT_PER_LGBL`): the better holder keeps it, and where nothing tells two apart, neither. */
function oneHolder(claimants: readonly Searched[]): readonly Searched[] {
  const [best, second] = [...claimants].sort(heldBetter)
  return second && heldBetter(best!, second) === 0 ? [] : [best!]
}

/** The draft whose own it certainly is keeps it, else the latest, with those filed in the same weeks (`LATER_ROUND_HOLDS`). */
function laterRound(claimants: readonly Searched[]): readonly Searched[] {
  const day = (s: Searched) => Date.parse(s.ref)
  const certain = claimants.filter((s) => s.certain)
  const last = Math.max(...(certain.length ? certain : claimants).map(day))
  return claimants.filter((s) => s.certain || Math.abs(last - day(s)) <= ONE_ROUND_DAYS * DAY_MS)
}

/**
 * Of the drafts that claim one Landesgesetzblatt, those `holders` names keep
 * it and the others search on without it, until none has to. Ends, since
 * each round takes a candidate from a draft for good.
 */
function settleDoubleClaims(searched: readonly Searched[], index: readonly IndexedEntry[], holders: (claimants: readonly Searched[]) => readonly Searched[]): void {
  for (;;) {
    const claims = new Map<string, Searched[]>()
    for (const s of searched) {
      const nr = s.certain ?? s.claim?.entry.nr
      if (nr) claims.set(nr, [...(claims.get(nr) ?? []), s])
    }
    const losing = [...claims].flatMap(([nr, claimants]) => {
      const keep = claimants.length > 1 ? holders(claimants) : claimants
      return claimants.filter((s) => !keep.includes(s)).map((s) => ({ nr, s }))
    })
    if (!losing.length) return
    for (const { nr, s } of losing) {
      s.taken.add(nr)
      s.claim = bestFor(s.draft, index, s.ref, s.taken)
    }
  }
}

interface IndexedEntry { entry: LgblEntry; words: Set<string>; compounds: Set<string>; years: string[]; decidedAt: string | null }

/**
 * The day a draft's search starts from, or null where no search can answer:
 * the Land records its stage itself, its Frist still runs, or the Land
 * names neither start nor Frist and so no window to search.
 */
export function lgblSearchDay(draft: Pick<LandConsultation, 'stage' | 'startedAt' | 'deadline' | 'placedAt' | 'fristGap'>, today: string): string | null {
  if (draft.stage !== undefined || (draft.deadline !== null && draft.deadline >= today)) return null
  return filedAt(draft) ?? draft.deadline
}

/** The day a draft's register files it under: its start, or the day that is none (`byRegisterDay`), from which its law is searched all the same. */
export const filedAt = (d: Pick<LandConsultation, 'startedAt' | 'placedAt' | 'fristGap'>): string | null =>
  d.startedAt ?? (d.fristGap === 'registerDay' ? d.placedAt ?? null : null)

/** A Landesgesetzblatt of the monitor's own finding, as the draft's station. The one place that builds it: `older` left out had a page offer a comparison no text is read for. */
export const searchFind = ({ detail, date, url, older }: Pick<LandStage, 'detail' | 'url' | 'older'> & { date?: string | null }): LandStage =>
  ({ station: 'bgbl', label: 'Kundgemacht', detail, date: date ?? null, url, via: 'suche', ...(older ? { older: true as const } : {}) })
export const entryFind = (e: LgblEntry): LandStage => searchFind({ detail: e.nr, date: e.datum, url: e.url, older: e.older })

/**
 * Every closed draft of one Land against that Land's Landesgesetzblatt;
 * those no search can answer are left out (`lgblSearchDay`). `certain`: the
 * numbers known without it, by draft (`checkedNumbers`); such a draft holds
 * its own against the others, and its answer stays what the titles say.
 */
export function matchLgbl(
  drafts: readonly LandConsultation[],
  lgbl: readonly LgblEntry[],
  today: string,
  certain: Readonly<Record<string, string>> = {},
): Map<string, LgblResult> {
  const results = new Map<string, LgblResult>()
  if (!lgbl.length) return results
  const index: IndexedEntry[] = lgbl.map((entry) => ({ entry, words: lgblWords(entry.titel), compounds: compoundWords(entry.titel), years: titleYears(entry.titel), decidedAt: lawDecidedAt(entry) }))
  const risSince = lgbl.reduce((min, e) => (e.datum < min ? e.datum : min), lgbl[0]!.datum)

  const recorded = drafts.flatMap((d) => (d.stage && d.stage !== 'unknown' && d.stage.station === 'bgbl' && d.stage.detail ? [d.stage.detail] : []))
  const searched: Searched[] = []
  for (const draft of drafts) {
    const ref = lgblSearchDay(draft, today)
    if (!ref) continue
    const taken = new Set(recorded)
    searched.push({ draft, ref, claim: bestFor(draft, index, ref, taken), taken, certain: certain[draft.id] ?? null })
  }
  settleDoubleClaims(searched.filter((s) => oneDraftPerLgbl(s.draft)), index, oneHolder)
  settleDoubleClaims(searched.filter(({ draft: d }) => d.kind === 'verordnung' && LATER_ROUND_HOLDS.includes(d.land)), index, laterRound)

  for (const { draft, ref, claim } of searched) {
    if (claim) {
      results.set(draft.id, {
        state: 'gefunden',
        stage: {
          ...entryFind(claim.entry),
          unique: claim.candidates === 1,
        },
      })
    } else {
      // A miss means something only where RIS covers the window: a draft
      // begun before the Land's first LGBl in RIS may have been kundgemacht
      // before it too.
      results.set(draft.id, { state: ref < risSince ? 'vor-ris' : 'nicht-gefunden' })
    }
  }
  return results
}
