/**
 * UNTIL WHEN a directive had to be transposed — EUR-Lex's Cellar, the
 * Publications Office's SPARQL endpoint (docs/api-exploration.md, „The EUR-Lex Cellar").
 *
 * PURE MODULE — a CELEX in, dates out; no Nitro globals, relative imports
 * only. The service caches the answer per CELEX (`euService.ts`); the corpus
 * script caches it on disk.
 *
 *     GET https://publications.europa.eu/webapi/rdf/sparql?query=…
 *     Accept: application/sparql-results+json
 *
 * No key, no account. The query asks for the work whose `owl:sameAs` is the
 * CELEX resource and, optionally, its `cdm:directive_date_transposition`
 * (beside the adoption and entry-into-force days and the German title):
 * a binding without a date means the act exists and names no deadline (every
 * regulation, some directives); no binding at all means EUR-Lex knows no such
 * act — a citation error in the draft („Verordnung (EU) 2022/689" for
 * 2022/869), and such an act is not shown.
 *
 * SEVERAL DATES, AND A NOTE ON EACH (rule D3). 50 of the 168 directives with
 * a date carry more than one (04.11.2026). What a date is for stands on an
 * OWL axiom beside it, `ann:comment_on_date` (read since 31.12.2026): for
 * 2023/2225 „ADOPTION … ART 48.1" on 2025-11-20 and „APPLICATION … ART
 * 48.1" on 2026-11-20 — the day by which the Member States adopt their
 * law, and the day from which they apply it. Only the first is a
 * deadline; until then the latest date was printed as „Umsetzungsfrist",
 * which was the day of application for 22 of the 148 directives of the
 * map. The general deadline is the latest date stated at the directive's
 * general place, the others are „weitere Fristen für einzelne
 * Bestimmungen" (`deadlineOf`). Not every date has such a word: for
 * 2024/1275 both dates stand unlabelled at Art 35.1, and the draft's
 * Erläuterungen call the second, the latest, the deadline „großteils".
 */
import type { EuOjReference, EuTransposition } from '../../../shared/types/eu'
import { upstreamJson, type UpstreamPolicy } from '../upstream/fetch'

export const CELLAR_SPARQL = 'https://publications.europa.eu/webapi/rdf/sparql'

/**
 * Bumped whenever `transpositionQuery` asks for more: the service caches the
 * raw answer per CELEX for a month, and an answer to the old query would be
 * read as an act without the new columns (the adoption day was null on
 * every page for an hour, 04.11.2026). 3: the German title (05.11.2026).
 * 4: the note on each transposition date (31.12.2026).
 */
export const CELLAR_QUERY_VERSION = 4

/**
 * Only a CELEX of this shape is ever put into a query — sector 3, a
 * directive, regulation, decision or framework decision. F was missing until
 * 05.11.2026: the Cellar knows a Rahmenbeschluss like any act (32009F0315
 * answers with its adoption day and German title); only the transposition
 * date is a directive's column.
 */
export const CELEX_RE = /^3\d{4}[LRDF]\d{4}$/

/**
 * The Cellar answers in ~0,25 s (measured over ~420 acts, 04.11.2026). A
 * slow one is retried, not waited out; RIS-style retry on every status,
 * because a SPARQL endpoint's 4xx under load is a bad minute, not an answer.
 */
export const CELLAR_POLICY: UpstreamPolicy = {
  timeoutMs: 10_000,
  retries: 2,
  backoffMs: (attempt) => 1_000 * attempt,
  retryOnHttpError: true,
  accept: 'application/sparql-results+json',
  maxBytes: 256 * 1024,
  // A constant URL, but the redirect hops are held to the allowlist too.
  upstreamHostsOnly: true,
}

/**
 * A language of the Cellar's authority table (`…/authority/language/DEU`):
 * three capital letters, ISO 639-2/B as the Publications Office writes them.
 * German today; the English site asks for `ENG`. Validated, because it is
 * written into the query text as it is.
 */
export const CELLAR_LANGUAGE_RE = /^[A-Z]{3}$/

function languageUri(language: string): string {
  if (!CELLAR_LANGUAGE_RE.test(language)) throw new Error(`Keine Cellar-Sprache: ${language}`)
  return `http://publications.europa.eu/resource/authority/language/${language}`
}

/** The note on the transposition date `?d` of the work `?w`, beside it as `?note`: one row per note, one date can have several. */
export const DATE_NOTE_PATTERN = 'OPTIONAL { ?ax owl:annotatedSource ?w ; owl:annotatedProperty cdm:directive_date_transposition ; owl:annotatedTarget ?d ; ann:comment_on_date ?note }'

/**
 * The SPARQL text for one CELEX, the title in `language` (German by
 * default; the default text is the one `CELLAR_QUERY_VERSION` names, so it
 * stays as it is). Throws on anything that is not a CELEX or a language.
 */
export function transpositionQuery(celex: string, language = 'DEU'): string {
  if (!CELEX_RE.test(celex)) throw new Error(`Keine CELEX-Nummer: ${celex}`)
  const lang = languageUri(language)
  return [
    'PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>',
    'PREFIX owl: <http://www.w3.org/2002/07/owl#>',
    'PREFIX ann: <http://publications.europa.eu/ontology/annotation#>',
    'SELECT ?d ?note ?adopted ?inforce ?title WHERE {',
    `  ?w owl:sameAs <http://publications.europa.eu/resource/celex/${celex}> .`,
    `  OPTIONAL { ?w cdm:directive_date_transposition ?d ${DATE_NOTE_PATTERN} }`,
    '  OPTIONAL { ?w cdm:work_date_document ?adopted }',
    '  OPTIONAL { ?w cdm:resource_legal_date_entry-into-force ?inforce }',
    // The expression's full title in the asked language — never
    // `expression_title_short`, which only some acts carry, as a comma list
    // of search aliases.
    '  OPTIONAL {',
    '    ?e cdm:expression_belongs_to_work ?w .',
    `    ?e cdm:expression_uses_language <${lang}> .`,
    '    ?e cdm:expression_title ?title',
    '  }',
    '}',
  ].join('\n')
}

/** The GET URL for one CELEX. */
export function transpositionUrl(celex: string, language = 'DEU'): string {
  return `${CELLAR_SPARQL}?query=${encodeURIComponent(transpositionQuery(celex, language))}`
}

/** One transposition date and what the Cellar notes on it. */
export interface TranspositionDate {
  /** ISO. */
  day: string
  /** Its notes as code words, once each: „ADOPTION V ART 48.1" (`dateNote`). Empty where there is none. */
  notes: string[]
}

/** What the Cellar says about one act. */
export interface TranspositionDates {
  /** Whether EUR-Lex knows the act at all. */
  found: boolean
  /** Every transposition date, ascending, once each. Empty for a regulation. */
  dates: TranspositionDate[]
  /** The day the act was adopted (`work_date_document`), ISO — the left edge of the EU timeline. Null where the Cellar has none. */
  adopted: string | null
  /** The day it entered into force, ISO, the earliest where several are listed. */
  inForce: string | null
  /**
   * The act's official German title (`expression_title` of the German
   * expression): „Richtlinie (EU) 2024/1069 des Europäischen Parlaments und
   * des Rates vom 11. April 2024 über den Schutz …". Null where it has none.
   */
  title: string | null
}

/** The JSON shape of a SPARQL SELECT answer, as far as it is read here. */
export interface SparqlAnswer {
  results?: { bindings?: Record<string, { value?: string } | undefined>[] }
}

/**
 * How often a query is asked while its answers have gaps: the Cellar answers
 * from several states by chance (the head of `cellarDossier.ts`), and a lesser
 * one answered more than half of 325 queries (02.01.2027). Five in a row leave
 * about one answer in sixteen with gaps.
 */
const CELLAR_TRIES = 5

/** Asked again, a query neither waits long nor retries: there is an answer already. */
const AGAIN: Partial<UpstreamPolicy> = { timeoutMs: 2_000, retries: 0 }

const rowsOf = (answer: SparqlAnswer): number => answer.results?.bindings?.length ?? 0

/** JSON that is no SPARQL answer is a failure like any other. */
function wellFormed(answer: SparqlAnswer): SparqlAnswer {
  if (!Array.isArray(answer?.results?.bindings)) throw new Error('Cellar-Antwort ohne results.bindings')
  return answer
}

/**
 * The first answer without gaps, else the fullest. The first question fails
 * as `ask` fails; a later one that fails ends the asking, so a Cellar that
 * stops answering is left alone. `ask` takes what the repeat changes in its
 * policy.
 */
export async function fullestAnswer(
  ask: (policy: Partial<UpstreamPolicy>) => Promise<SparqlAnswer>,
  hasGaps: (answer: SparqlAnswer) => boolean,
): Promise<SparqlAnswer> {
  let best = wellFormed(await ask({}))
  for (let asked = 1; asked < CELLAR_TRIES && hasGaps(best); asked++) {
    const next = await ask(AGAIN).then(wellFormed).catch(() => null)
    if (!next) break
    if (rowsOf(next) > 0 && !hasGaps(next)) return next
    if (rowsOf(next) > rowsOf(best)) best = next
  }
  return best
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
/** The Cellar's placeholder where it has no day. */
const NO_DAY = '1001-01-01'

/**
 * The ISO day at the head of a Cellar value, or null. Beside an act's real
 * days the Cellar may write the placeholder 1001-01-01 (31.12.2026: 16 of
 * the cached acts, seven of them on the map), and the pages printed it:
 * „Weitere Fristen für einzelne Bestimmungen: 01.01.1001, 31.12.2025 …"
 * (32025L0872), „Für einzelne Bestimmungen nennt der Cellar einen eigenen
 * Geltungsbeginn: 01.01.1001, 18.08.2024 …" (32023R1542). It is no day to
 * any of the Cellar's readers.
 */
export function cellarDay(v: string | null | undefined): string | null {
  const d = v?.slice(0, 10)
  return d && DAY_RE.test(d) && d !== NO_DAY ? d : null
}

/** A note without the authority addresses of its codes: „{ADOPTION|http://…/fd_361/ADOPTION} {V|…} {ART|…} 48.1" → „ADOPTION V ART 48.1". */
export function dateNote(raw: string | null | undefined): string | null {
  return raw?.replace(/\{([^|{}]*)\|[^{}]*\}/g, '$1').replace(/\s+/g, ' ').trim() || null
}

/** Rows of (date, note) as dates: ascending, once each, every note of a date with it. */
export function transpositionDatesOf(rows: readonly { day: string | null; note: string | null }[]): TranspositionDate[] {
  const notes = new Map<string, Set<string>>()
  for (const { day, note } of rows) {
    if (!day) continue
    if (!notes.has(day)) notes.set(day, new Set())
    if (note) notes.get(day)!.add(note)
  }
  return [...notes.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, n]) => ({ day, notes: [...n].sort() }))
}

/** The answer of `transpositionQuery`, read. A malformed one throws: it is no answer. */
export function parseTranspositionAnswer(answer: SparqlAnswer): TranspositionDates {
  const bindings = answer?.results?.bindings
  if (!Array.isArray(bindings)) throw new Error('Cellar-Antwort ohne results.bindings')
  const days = (key: string): string[] => [...new Set(bindings
    .map((b) => cellarDay(b?.[key]?.value))
    .filter((d): d is string => d !== null))].sort()
  const title = bindings.map((b) => b?.title?.value?.trim() ?? '').find((t) => t.length > 0) ?? null
  // The OPTIONALs multiply the rows; each column is read as its own set, the notes per date.
  const dates = transpositionDatesOf(bindings.map((b) => ({ day: cellarDay(b?.d?.value), note: dateNote(b?.note?.value) })))
  return { found: bindings.length > 0, dates, adopted: days('adopted')[0] ?? null, inForce: days('inforce')[0] ?? null, title }
}

/**
 * The Cellar's answer for one act, as it arrived — the service caches this
 * and parses fresh. Throws on a failure: an unreachable Cellar is not „keine
 * Frist", and the caller must not cache it as one.
 */
export function fetchTranspositionAnswer(celex: string, policy: UpstreamPolicy = CELLAR_POLICY, language = 'DEU'): Promise<SparqlAnswer> {
  return upstreamJson<SparqlAnswer>(transpositionUrl(celex, language), policy)
}

/** The transposition dates of one act, fetched and read. Throws on a failure, as above. */
export async function fetchTranspositionDates(celex: string, policy: UpstreamPolicy = CELLAR_POLICY, language = 'DEU'): Promise<TranspositionDates> {
  return parseTranspositionAnswer(await fetchTranspositionAnswer(celex, policy, language))
}

/*
 * WHERE IT WAS PUBLISHED — the Amtsblatt reference a footnote cites
 * (06.11.2026). A query of its own, not three more OPTIONALs in
 * `transpositionQuery`: those multiply its rows, and a new column there
 * would refetch every cached act for a fact only the act's page reads.
 *
 * Measured over the 230 acts of the map (06.11.2026): 153 in a numbered
 * issue, 77 published act by act (the Journal's form since 01.10.2023),
 * every one of them with its reference and an ELI.
 *
 *   - issue form: series and issue from the work's `oj:JOL_2022_333_R…`
 *     alias, the date from that issue (`published_in_official-journal`),
 *     the first page from the German manifestation. The alias decides the
 *     issue because two acts of 2004 (2004/84, 2004/113) link a second
 *     one, from 2006, beside the original.
 *   - act form: `official-journal-act_date_publication` and
 *     `resource_legal_reference_oj-act` („2023/2413"), the series from the
 *     `oj:L_202302413` alias.
 */

/**
 * The SPARQL text for one act's Amtsblatt reference; the first page is the
 * manifestation's in `language` (German by default). Throws on anything that
 * is not a CELEX or a language.
 */
export function ojQuery(celex: string, language = 'DEU'): string {
  if (!CELEX_RE.test(celex)) throw new Error(`Keine CELEX-Nummer: ${celex}`)
  const lang = languageUri(language)
  return [
    'PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>',
    'PREFIX owl: <http://www.w3.org/2002/07/owl#>',
    'SELECT ?eli ?ojid ?num ?pub ?pf ?apub ?aref WHERE {',
    `  ?w owl:sameAs <http://publications.europa.eu/resource/celex/${celex}> .`,
    '  OPTIONAL { ?w cdm:resource_legal_eli ?eli }',
    '  OPTIONAL { ?w owl:sameAs ?ojid FILTER(STRSTARTS(STR(?ojid), "http://publications.europa.eu/resource/oj/")) }',
    '  OPTIONAL { ?w cdm:resource_legal_published_in_official-journal ?oj .',
    '    ?oj cdm:official-journal_number ?num ; cdm:publication_general_date_publication ?pub }',
    '  OPTIONAL { ?w cdm:official-journal-act_date_publication ?apub }',
    '  OPTIONAL { ?w cdm:resource_legal_reference_oj-act ?aref }',
    '  OPTIONAL {',
    '    ?e cdm:expression_belongs_to_work ?w .',
    `    ?e cdm:expression_uses_language <${lang}> .`,
    '    ?m cdm:manifestation_manifests_expression ?e ; cdm:manifestation_official-journal_part_page_first ?pf',
    '  }',
    '}',
  ].join('\n')
}

/** What the Cellar says about where an act was published. */
export interface OjAnswer {
  oj: EuOjReference | null
  /** „http://data.europa.eu/eli/dir/2022/2555/oj"; null where the Cellar has none. */
  eli: string | null
}

/** The answer of `ojQuery`, read. A malformed one throws, as `parseTranspositionAnswer`. */
export function parseOjAnswer(answer: SparqlAnswer): OjAnswer {
  const bindings = answer?.results?.bindings
  if (!Array.isArray(bindings)) throw new Error('Cellar-Antwort ohne results.bindings')
  const values = (key: string): string[] => [...new Set(bindings.map((b) => b?.[key]?.value?.trim() ?? '').filter((v) => v.length > 0))]
  const eli = values('eli')[0] ?? null
  // `…/resource/oj/JOL_2022_333_R_0002` (issue) or `…/resource/oj/L_202302413` (act).
  const ojIds = values('ojid').map((u) => u.slice(u.lastIndexOf('/') + 1))

  const ref = values('aref')[0]
  const actDate = cellarDay(values('apub')[0])
  const actSeries = ojIds.map((id) => /^([LC])_\d+$/.exec(id)?.[1]).find(Boolean) as 'L' | 'C' | undefined
  if (ref && actDate && actSeries) return { oj: { form: 'act', series: actSeries, act: ref, date: actDate }, eli }

  for (const id of ojIds) {
    const m = /^JO([LC])_\d{4}_(\d+)_/.exec(id)
    if (!m) continue
    const issue = String(Number(m[2]))
    // The date of THAT issue: a second linked issue (a republication) has its own.
    const date = bindings
      .filter((b) => String(Number(b?.num?.value ?? NaN)) === issue)
      .map((b) => cellarDay(b?.pub?.value))
      .find((d): d is string => d !== null)
    if (!date) continue
    const pages = values('pf').map(Number).filter((n) => Number.isInteger(n) && n > 0)
    return { oj: { form: 'issue', series: m[1] as 'L' | 'C', issue, date, page: pages.length ? Math.min(...pages) : null }, eli }
  }
  return { oj: null, eli }
}

/** The Cellar's answer to `ojQuery`, as it arrived. Throws on a failure, as `fetchTranspositionAnswer`. */
export function fetchOjAnswer(celex: string, policy: UpstreamPolicy = CELLAR_POLICY, language = 'DEU'): Promise<SparqlAnswer> {
  return upstreamJson<SparqlAnswer>(`${CELLAR_SPARQL}?query=${encodeURIComponent(ojQuery(celex, language))}`, policy)
}

/**
 * Whether a date is only the day from which the directive's rules apply: a
 * note says APPLICATION and none says ADOPTION. „AU+TARD" (at the latest)
 * beside it changes nothing.
 */
function isApplicationDay(d: TranspositionDate): boolean {
  const says = (word: string) => d.notes.some((n) => n.split(' ').includes(word))
  return says('APPLICATION') && !says('ADOPTION')
}

/** „ART 48.1", „ART 93.3a", „ART 12.3(a)", „ART 71.1 PT (a)", „ART 26", and what „ET" adds. */
const PLACE_RE = /\b(?:ART|ET) (\d{1,3})(?:\.(\d{1,3})([a-z]?))?(?: ?(?:PT ?)?\(([a-z\d]+)\))?/g

/**
 * The most general place the notes of a date cite, as a key that sorts:
 * article, paragraph, its letter, then the point — „71.1" before „71.1 PT
 * (a)", „93.1" before „93.3a". Null where none is readable.
 */
function placeOf(d: TranspositionDate): string | null {
  const keys = d.notes.flatMap((n) => [...n.matchAll(PLACE_RE)].map(([, art, par, letter, point]) =>
    `${art!.padStart(3, '0')}.${(par ?? '').padStart(3, '0')}${letter || ' '}${point ?? ''}`))
  return keys.sort()[0] ?? null
}

/**
 * The deadline the page prints, the other deadlines, and the days of
 * application (rule D3). A day of application is no deadline as long as
 * another date is one. Of the deadlines the general one is the latest at the
 * most general place cited: 2019/1158 sets 2022-08-02 at Art 20.1 and
 * 2024-08-02 at Art 20.2. Where a date cites no place, or all cite one, it
 * is the latest.
 */
export function deadlineOf(dates: readonly TranspositionDate[]): EuTransposition | null {
  if (!dates.length) return null
  const all = [...dates].sort((a, b) => (a.day < b.day ? -1 : 1))
  const adopted = all.filter((d) => !isApplicationDay(d))
  const due = adopted.length ? adopted : all
  const places = due.map(placeOf)
  const general = places.includes(null) ? null : [...places].sort()[0]!
  const deadline = due.filter((_, i) => general === null || places[i] === general).at(-1)!.day
  return {
    deadline,
    otherDates: due.map((d) => d.day).filter((d) => d !== deadline),
    applicationDates: adopted.length ? all.filter(isApplicationDay).map((d) => d.day) : [],
  }
}
