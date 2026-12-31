/**
 * The passages of the Besonderer Teil at their Paragraph
 * — the second half of the Erläuterungen
 * package.
 *
 * PURE MODULE — relative imports only, so vitest runs it directly.
 *
 * WHY THIS OPENS NO SECOND ALIGNMENT PROBLEM. The Besonderer Teil heads its
 * passages with exactly the address the tooling computes anyway: „Zu Z 4
 * (§ 54c Abs. 1a und 1b):" names the Novellierungsanordnung and the
 * Paragraph, „Zu Art. 2 (Änderung des KommAustria-Gesetzes)" the law of the
 * package. The Gegenüberstellung carries its rows under the same two keys
 * (`ComparisonRow.law`, `ComparisonRow.para`). So the join is a lookup and
 * not a similarity search over text.
 *
 * WHAT DOES NOT HAPPEN: nothing is invented and nothing left out. A passage
 * whose law cannot be determined safely is **discarded** in a package of
 * several laws rather than hung somewhere — § 5 of the second law is a
 * different provision from § 5 of the first, and the wrong Begründung at a
 * Paragraph would be worse than none. The same rule `ComparisonRow.law`
 * already follows.
 */
import type { DraftArticle } from '../lawtext/draftArticles'
import type { ExplanationsDocument } from './risExplanations'
import { articleNameTokens, jaccardSimilarity } from '../lawtext/lawNames'
import { outsideBrackets } from '../text/brackets'
import { headingAddress, numberedItems } from './risExplanations'
// Relative rather than through `#shared`: this module is pure so vitest and
// the measuring scripts run it directly — as `diff/lawDiff.ts` does.
import { explanationParaId } from '../../../shared/utils/explanationKey'

/** One Erläuterungen passage, addressed to one Paragraph of one law. */
export interface ParagraphExplanation {
  /**
   * The package's law key, identical to `ComparisonRow.law`; null for a draft
   * that amends one law only — there the rows carry no law either.
   */
  law: string | null
  /** The Paragraph's number, „54c" — as `explanationParaId` builds it. */
  para: string
  /** The heading, as the ressort printed it. */
  heading: string
  /** The passage's paragraphs, in printed order. */
  text: string[]
}

/** „Zu Art. 2 (…)", „Zu Artikel 2 – …" — the Artikel's number, where one stands there. */
const ARTICLE_NUMERAL_RE = /^(?:zu\s+)?art(?:ikel)?\.?\s*([0-9]+[a-z]?|[ivxlc]+)\b/i

/**
 * Whether a heading explains changes of several Artikel, each by its Ziffern
 * — „Zu Art. 1 Z 20, Art. 2 Z 16, Art. 3 Z 10 und Art. 5 Z 1 (§ 70a Abs. 1
 * ASVG; § 36 Abs. 1 GSVG; § 33c Abs. 1 BSVG; § 24b Abs. 1 B-KUVG):"
 * (19.11.2026). Its §§ belong to several laws, and the heading's first
 * Artikel (`articleKeyOf`) would have hung the GSVG's § 36 at the ASVG's.
 * Until the heading reader took every § of such a list (`headingAddress`,
 * 19.11.2026) it mostly kept the first, which is the first law's; 30 such
 * headings stand in the 715 Erläuterungen of the harness cache. An Artikel
 * a passage merely cites („Art. 6 DSGVO") carries no Ziffer and does not
 * count.
 */
function namesSeveralArticles(heading: string): boolean {
  const numerals = new Set([...heading.matchAll(ARTICLE_WITH_ZIFFER_RE)].map((m) => m[1]!.toLowerCase()))
  if (numerals.size > 1) return true
  for (const n of articleList(outsideBrackets(heading))) numerals.add(n)
  return numerals.size > 1
}
const ARTICLE_WITH_ZIFFER_RE = /(?:^|[,(]|\b(?:und|sowie))\s*(?:zu\s+(?:den\s+)?)?art(?:ikel|\.)\s*([0-9]+[a-z]?|[ivxlc]+)\s+Z(?=\s*\d)/gi
/**
 * The Artikel a heading lists without a Ziffer of their own, or with one for
 * all of them (30.12.2026): „Zu Art. 1 Z 1 und 3 sowie Art. 2 bis 4 (§§ 51 …
 * ASVG; §§ 27 … GSVG; …):" (CF28D2C0), „Zu Art. 5 bis 8 jeweils Z 3 und Art.
 * 10 und 11 jeweils Z 5 (…)" (196B9BA1). Read as the first Artikel's alone,
 * the Begründung of the GSVG's § 27 stood at the ASVG's. Only where the list
 * ends the address, or a Ziffer or „jeweils" follows: „Art. 6 DSGVO" is cited.
 */
const ARTICLE_LIST_RE = /(?:^|,|\b(?:und|sowie))\s*(?:zu\s+(?:den\s+)?)?art(?:ikeln?|\.)\s*((?:[0-9]+[a-z]?|[ivxlc]+)(?:\s*(?:,|und|sowie|bis|–|-)\s*(?:[0-9]+[a-z]?|[ivxlc]+)\b)*)(?=\s*(?:[:,]|$|Z\s*\d|jeweils\b|und\b|sowie\b))/gi

/** A law's abbreviation closing a piece of such a bracket: „§ 36 Abs. 1 GSVG", „§ 11a KTG". */
const PIECE_LAW_RE = /\s([A-ZÄÖÜ][\wÄÖÜäöüß-]*[A-ZÄÖÜ][\wÄÖÜäöüß-]*(?:\s+\d{4})?)\s*$/

/**
 * The §§ of a heading over several Artikel, law by law (31.12.2026): „Zu Art.
 * 4 bis 7 jeweils Z 5 (§ 747 ASVG; § 384 GSVG; § 378 BSVG; § 263 B-KUVG):"
 * (2048 d.B. XXVII) lists as many Artikel as §§ with a law behind them, in one
 * order. Null where the two lists differ in length, a piece names no law, or
 * one names another than its Artikel amends by the draft's own instruction.
 */
function paragraphsPerLaw(heading: string, articles: readonly DraftArticle[]): { law: string; paras: string[] }[] | null {
  const numerals = articleList(outsideBrackets(heading))
  const bracket = [...heading.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map((m) => m[1]!).join(';')
  const pieces = [/;/, /;|,\s*(?=§)|\s(?:und|sowie|bzw\.)\s+(?=§)/].map((at) => bracket.split(at).map((x) => x.trim()).filter(Boolean)).find((x) => x.length === numerals.length)
  if (numerals.length < 2 || !pieces) return null
  const out: { law: string; paras: string[] }[] = []
  for (const [i, piece] of pieces.entries()) {
    const article = articles.find((a) => a.numeral?.toLowerCase() === numerals[i])
    const printed = PIECE_LAW_RE.exec(piece)?.[1]
    const paras = headingAddress(piece).paragraphs.flatMap((para) => explanationParaId(para) ?? [])
    if (!article?.key || !printed || !paras.length) return null
    const abbreviation = article.clause?.abbreviation
    if (abbreviation && abbreviation !== printed) return null
    out.push({ law: article.key, paras })
  }
  return out
}

/** The Artikel an address lists, in its order, a range counted out: „Art. 4 bis 7" → 4, 5, 6, 7. */
function articleList(address: string): string[] {
  return [...address.matchAll(ARTICLE_LIST_RE)].flatMap((m) =>
    m[1]!.split(/,|\bund\b|\bsowie\b/).flatMap((part) => {
      const [from, to] = part.split(/bis|–|-/).map((x) => x.trim().toLowerCase())
      if (!to) return [from!]
      if (!/^\d+$/.test(from!) || !/^\d+$/.test(to) || Number(to) <= Number(from)) return [from!, to]
      return Array.from({ length: Number(to) - Number(from) + 1 }, (_, i) => String(Number(from) + i))
    }),
  )
}

/**
 * From where on two law names count as the same, where the passage names no
 * Artikel number.
 *
 * Measured (`pnpm corpus:erlaeuterungen -- --join`): the number carries the
 * large majority of cases; the name comparison is the rest, and at 0,5 it
 * stays on the safe side — „Änderung des Aktiengesetzes" against
 * „Aktiengesetz" is a coverage of 1,0 once the template words are removed,
 * and two different laws of one package lie far below it.
 */
const NAME_MIN_JACCARD = 0.5

/**
 * Which law of the package a passage explains.
 *
 * By the Artikel number first, because that is the ressort's own statement
 * and no judgement of ours; then by the law's name, for the ressorts that
 * head it „Änderung des Aktiengesetzes" without a number. Where both come to
 * nothing the answer is null — and the caller discards the passage instead of
 * guessing it.
 */
function articleKeyOf(heading: string | null, articles: readonly DraftArticle[]): string | null {
  if (!heading) return null
  const numeral = ARTICLE_NUMERAL_RE.exec(heading)?.[1]?.toLowerCase()
  if (numeral) {
    const hit = articles.find((a) => a.numeral?.toLowerCase() === numeral)
    if (hit?.key) return hit.key
  }
  const tokens = articleNameTokens(heading)
  let best: { key: string; score: number } | null = null
  for (const article of articles) {
    if (!article.key) continue
    const score = jaccardSimilarity(tokens, articleNameTokens(article.title ?? article.key))
    if (score >= NAME_MIN_JACCARD && (!best || score > best.score)) best = { key: article.key, score }
  }
  return best?.key ?? null
}

/** „Zu §§ 40 und 42 EheG:", „Zu § 5 Abs. 1 EPG:" — the law's abbreviation right behind the §§. */
const LAW_BEHIND_PARAGRAPH_RE = /^Zu\s+(?:den\s+)?§[^():]*\s([A-ZÄÖÜ][\wÄÖÜäöüß-]*G)\s*(?:[:(]|$)/

/**
 * The law whose abbreviation a heading prints behind its §§, where neither an
 * Artikel nor a law's name said it (30.12.2026): 97 d.B. XXVIII amends the
 * Ehegesetz and the EPG, heads no Artikel, and showed none of its twelve
 * Begründungen. The abbreviation is the one the draft's own instruction
 * prints, or the name with its „gesetz" as „G"; two laws it fits give none.
 */
function abbreviatedLaw(heading: string, articles: readonly DraftArticle[]): string | null {
  const printed = LAW_BEHIND_PARAGRAPH_RE.exec(heading)?.[1]
  if (!printed) return null
  const hits = articles.filter((a) => a.key && (a.clause?.abbreviation === printed || a.clause?.name.replace(/gesetz$/, 'G') === printed))
  return hits.length === 1 ? hits[0]!.key : null
}

/**
 * How many passages stand before the first one that names a law, where that
 * law is the package's second: they explain the first (30.12.2026). The
 * Erläuterungen of the Tabak- und Nikotinsucht-Gesetz (B483FDDC) go through
 * its §§ 1 to 66 without a heading for Artikel 1, and only then say „Zu
 * Artikel 2 bis 4": none of the 43 Begründungen was shown.
 */
function beforeSecondLaw(passages: readonly { heading: string | null; article: string | null }[], articles: readonly DraftArticle[], keyed: readonly DraftArticle[]): number {
  if (!/^(?:1|i)$/i.test(keyed[0]?.numeral ?? '') || !/^(?:2|ii)$/i.test(keyed[1]?.numeral ?? '')) return 0
  const lawOf = (p: { heading: string | null; article: string | null }) => articleKeyOf(p.heading, articles) ?? articleKeyOf(p.article, articles)
  const first = passages.findIndex((p) => lawOf(p) !== null)
  return first > 0 && lawOf(passages[first]!) === keyed[1]!.key ? first : 0
}

/**
 * Whether an entry is the draft's own title above „Artikel 1" („Bundesgesetz,
 * mit dem … geändert wird"), which `draftArticles` reads as an Artikel without
 * a number. Counted as a law, it made a package of two out of a draft with a
 * single Artikel, and every passage under no Artikel heading was discarded:
 * the Tabakgesetz of 2025 (BDAC7BE6) showed none of its 16 (30.12.2026).
 * Where the first number printed is „Artikel 2", the title heads the first
 * law itself (Zeitungs-Zustellung-Förderungs-Gesetz, CE31DEAA).
 */
function isPackageTitle(article: DraftArticle, articles: readonly DraftArticle[]): boolean {
  if (article.number !== null || article.amends) return false
  return /^(?:1|i|x\d*)$/i.test(articles.find((a) => a.number !== null)?.numeral ?? '')
}

/** „Zu Abs. 3:", „Abs. 4", „Zu lit. b:" — the address of a part of the § above it. */
const SUB_HEADING_RE = /^(?:zu\s+)?(?:den\s+)?(?:abs(?:\b|ätze)|lit\b)/i
/** „Zu Z 3:", „Zu Z 4: Diese Definition …" — an item of the § above in a new law, an instruction in a Novelle. */
const BARE_ZIFFER_RE = /^zu\s+z\s*\d+[a-z]?\s*:?$/i
/** What a heading without a § opens beside the §§: a schedule, a division of the law, an Artikel, an instruction. */
const OTHER_PLACE_RE = /^(?:zu[mr]?\s+)?(?:den\s+)?(?:(?:\d+|[ivxlc]+)[a-z]?\.?\s+)?(?:z\s*\d|anlagen?\b|anh[aä]nge?\b|abschnitt|unterabschnitt|haupt?stück|teil\b|kapitel|art\b|artikel\b)/i

/** „Abs. 1", „Abs. 1 bis 5", „Abs. 4a und 7" — the Absätze behind the word. */
const ABSATZ_LIST = String.raw`abs(?:atz|ätze)?\.?\s*(\d+[a-z]?(?:\s*(?:,|und|sowie|bis|–|-)\s*\d+[a-z]?)*)`

/** The Absätze a match of `ABSATZ_LIST` lists, by their number alone: an inserted „1a" stands beside Abs. 1. */
function absaetzeOf(match: RegExpExecArray | null): Set<number> {
  const out = new Set<number>()
  let last = 0
  for (const [, joiner, number] of (match?.[1] ?? '').matchAll(/(bis|–|-)?\s*(\d+)/g)) {
    const n = Number(number)
    for (let i = joiner ? last : n; i <= n; i++) out.add(i)
    last = n
  }
  return out
}

/**
 * The §§ of a heading that a sub-passage under it explains. With one § there
 * is nothing to ask. „Zu Z 2 und 31 (§ 83 und § 323 Abs. 89):" names two, and
 * the „Zu Abs. 1:" below it is § 83's: § 323 is there for its Abs. 89 alone,
 * the day the change takes effect. So the §§ named whole take it, and only
 * where every § is named with its Absätze the ones that name this Absatz.
 */
function explainedBy(sub: string, above: { heading: string; paras: readonly string[] }): readonly string[] {
  if (above.paras.length === 1) return above.paras
  const own = absaetzeOf(new RegExp(ABSATZ_LIST, 'i').exec(sub))
  if (own.size === 0) return []
  const named = above.paras.map((para) => ({
    para,
    absaetze: absaetzeOf(new RegExp(String.raw`(?<![\d.])${para.replace('.', '\\.')}\s+${ABSATZ_LIST}`, 'i').exec(above.heading)),
  }))
  const whole = named.filter((n) => n.absaetze.size === 0)
  return (whole.length ? whole : named.filter((n) => [...own].some((a) => n.absaetze.has(a)))).map((n) => n.para)
}

/**
 * The passages of the Besonderer Teil, resolved to (law, Paragraph).
 *
 * A passage naming several Paragraphen („Zu §§ 12 und 13") appears at each of
 * them: it IS the Begründung for both, and the reader standing at § 13 has no
 * interest in its having been printed under § 12.
 *
 * A sub-passage („Zu Abs. 3:" under „Zu § 19:") names no § and belongs to the
 * one above it, so it stands there after it, under its own heading
 * (30.12.2026). Until then it was dropped without a word: 149/ME XXVIII
 * explains its § 2 in 48 passages „Zu Abs. 1 (Luft):" and showed no
 * Begründung at § 2 at all. A heading above it without text of its own is
 * printed then, and only then. The rule is that of the comparison
 * (`ownedPassages` in `reasoningDiff.ts`), and stricter with a bare „Zu Z
 * 3:": an item of the § above only where the law is enacted anew, for in a
 * Novelle it is an instruction, unless the numbering says otherwise
 * (`numberedItems`).
 *
 * So does a topic („Allgemeines:", „Hintergrund der e-evidence VO") right
 * under an address without text of its own: it is that address's reasoning
 * (F2F0AF89, 100 paragraphs for §§ 2 and 56). Behind an address that has
 * text a topic may as well open what follows, a schedule or the next law's
 * preface, and is left out.
 */
export function explanationsByParagraph(
  doc: ExplanationsDocument,
  articles: readonly DraftArticle[],
): ParagraphExplanation[] {
  const out: ParagraphExplanation[] = []
  /**
   * The key MUST be the rows' key, and that is not "null where there is only
   * one law": the Beilage carries its rows under the Artikel's key as soon as
   * the draft has a named one — even where it is exactly one. The first
   * version set null here and so produced **not a single hit** on a draft
   * whose §§ matched perfectly (Honigverordnung Novelle 2025, 9 of 9 wide).
   * Measured rather than assumed: `pnpm corpus:erlaeuterungen -- --join`.
   */
  const keyed = articles.filter((a) => a.key !== null && !isPackageTitle(a, articles))
  const only = keyed.length === 1 ? keyed[0]!.key : null
  /** The last passage that stands at a §, while passages under it may follow; `printed`: the §§ its heading stands at. */
  let above: { article: string | null; heading: string; law: string | null; paras: string[]; items: boolean; printed: Set<string>; bare: boolean } | null = null
  const amends = (law: string | null) => (articles.find((a) => a.key === law) ?? articles[0])?.amends !== false
  const passages = doc.special?.passages ?? []
  const ofFirstLaw = beforeSecondLaw(passages, articles, keyed)
  const items = numberedItems(passages.map((p) => ({ ...p, ziffern: p.items.map((z) => z.replace(/^Z\s*/, '')) })))
  for (const [i, passage] of passages.entries()) {
    if (!passage.heading) {
      above = null
      continue
    }
    if (!passage.paragraphs.length) {
      if (!above || above.article !== passage.article) continue
      const item = items.has(i) || (BARE_ZIFFER_RE.test(passage.heading) && !above.items && !amends(above.law))
      const sub = item || SUB_HEADING_RE.test(passage.heading)
      if (!sub && OTHER_PLACE_RE.test(passage.heading)) above = null
      if (!above || !(sub || above.bare) || !passage.text.length) continue
      if (sub) above.bare = false
      for (const para of sub ? explainedBy(passage.heading, above) : above.paras) {
        if (!above.printed.has(para)) out.push({ law: above.law, para, heading: above.heading, text: [] })
        above.printed.add(para)
        out.push({ law: above.law, para, heading: passage.heading, text: passage.text })
      }
      continue
    }
    above = null
    // The passage's own heading first: „Zu Art. 2 Z 1 (§ 7)" names its law
    // itself, and that is the more precise statement than the Artikel heading
    // it stands under.
    const law =
      keyed.length <= 1 ? only : articleKeyOf(passage.heading, articles) ?? articleKeyOf(passage.article, articles) ?? abbreviatedLaw(passage.heading, articles) ?? (i < ofFirstLaw ? keyed[0]!.key : null)
    // A package of several laws and a passage whose law cannot be
    // determined: discard. See the file header. So too a heading over
    // several Artikel (`namesSeveralArticles`): its §§ belong to several laws.
    // Where it says which § is whose, it stands at each (`paragraphsPerLaw`).
    if (keyed.length > 1 && namesSeveralArticles(passage.heading)) {
      if (!passage.text.length) continue
      for (const own of paragraphsPerLaw(passage.heading, articles) ?? []) for (const para of own.paras) out.push({ law: own.law, para, heading: passage.heading, text: passage.text })
      continue
    }
    if (keyed.length > 1 && law === null) continue
    const paras = passage.paragraphs.flatMap((para) => explanationParaId(para) ?? [])
    above = { article: passage.article, heading: passage.heading, law, paras, items: passage.items.length > 0, printed: new Set(passage.text.length ? paras : []), bare: !passage.text.length }
    if (!passage.text.length) continue
    for (const para of paras) out.push({ law, para, heading: passage.heading, text: passage.text })
  }
  return out
}

/**
 * How many passages of the Besonderer Teil stand at no § (31.12.2026): those
 * with text of which `explanationsByParagraph` returned nothing. Told by the
 * text's identity — it hands each passage's own array on, once per §.
 */
export function unplacedPassages(doc: ExplanationsDocument, placed: readonly ParagraphExplanation[]): number {
  const texts = new Set(placed.map((e) => e.text))
  return (doc.special?.passages ?? []).filter((p) => p.text.length > 0 && !texts.has(p.text)).length
}
