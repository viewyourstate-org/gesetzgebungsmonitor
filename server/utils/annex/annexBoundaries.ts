/**
 * Which law of a package a row of the Textgegenüberstellung belongs to
 * (docs/api-exploration.md, „The Textgegenüberstellung").
 *
 * PURE MODULE — relative imports only, so vitest runs it directly.
 *
 * Three in five drafts amend several laws at once, and the annex prints them
 * one after another with an "Artikel n" heading in between. Getting that
 * heading wrong is not a cosmetic problem: § 5 of the second law is a
 * different provision from § 5 of the first, so a misplaced boundary compares
 * a paragraph against unrelated text and reports the difference as a change
 * the draft makes. In the 36 multi-law annexes, **124 of 821 § designations
 * (15,1 %) recur in another law of the same package** (measured 2026-09-09) —
 * the collision is the normal case, not an edge case.
 *
 * The annex alone cannot say which of its headings is a law boundary. It
 * prints "Artikel VI" for an internal division of one law, "Artikel 10. (1)
 * Bundessache ist …" for a provision of the B-VG, and "Art. 31 EUStA-VO" for
 * a citation, in the same type as a real boundary — and 30 real boundaries
 * are set at body font size, so even the type is no test.
 *
 * What settles it is the draft itself. A Ministerialentwurf lists its Artikel
 * with their numbers and the law each one amends, and the annex is an annex
 * *to that draft*: every boundary it prints must be one of them. A heading
 * that joins to no draft Artikel is not a boundary. Of 413 candidates over
 * 109 annex PDFs, 396 join by number and title; the rest are exactly the
 * pseudo-boundaries above. The check also catches what no rule inside the
 * annex could: one draft prints its Artikel 3 and 4 the other way round in
 * the annex, and only the title says so.
 *
 * Where the annex marks nothing and the draft names several laws, this
 * refuses. An unattributed comparison is a usable answer; a confidently
 * mis-attributed one is not.
 */
import { normalizeText } from '../lawtext/normalize'
import type { DraftArticle } from '../lawtext/draftArticles'
import { articleNameTokens, jaccardSimilarity, lawNameScore, nameWithin } from '../lawtext/lawNames'
import { pickClearWinner } from '../text/clearWinner'

/**
 * A law boundary inside a package: "Artikel 3", "Artikel 3 (Änderung des …)",
 * "Artikel VI". Three things this must *not* match, all observed:
 * "Art. 31 EUStA-VO" is a citation, "Artikel 10. (1) Bundessache ist …" is a
 * *provision* of a law that is itself organised in Artikel (B-VG), and
 * "Artikel 29b der Bilanz-Richtlinie" is a citation whose title starts with an
 * article. Hence: the full word, no trailing period, and a title that does not
 * open with a word in lower case or an Absatz — „Artikel 7 Absatz 2 der
 * Maschinen-Richtlinie) nicht angewandt wurden;" at the head of a line had the
 * Maschinen-Sicherheitsverordnung's annex refused (RIS A9CF1633).
 * „eEltern-Kind-Pass-Gesetz" is a name.
 */
const LAW_BOUNDARY_RE = /^Artikel\s+([Xx]?\d+[a-z]?|[IVXL]+)(?:\s+(?!\p{Ll}[\p{Ll}\s]|Abs(?:\.|atz\b))(.+))?$/u
/** "Änderung des Aktiengesetzes" — the law's name, printed under its Artikel line. */
const LAW_TITLE_RE = /^(?:Änderung(?:en)?\s+(?:des|der)\b|Bundesgesetz,|Aufhebung\s+(?:des|der)\b)/i

/** A heading in the annex that might open a new law. */
export interface BoundaryCandidate {
  /** The heading as printed. */
  text: string
  /** "3", "III", "X1" — null for a heading that is only a law title. */
  numeral: string | null
  /** "Änderung des Aktiengesetzes", from the same line or the one below it. */
  title: string | null
}

/** A heading line → a candidate, or null when it is not boundary-shaped. */
export function candidateOf(line: string): BoundaryCandidate | null {
  const text = normalizeText(line)
  const m = LAW_BOUNDARY_RE.exec(text)
  // „x1" and „X1" are the same placeholder (XXVI 115/ME); one spelling on both sides of the join.
  if (m) return { text, numeral: m[1]!.replace(/^x(?=\d)/, 'X'), title: m[2]?.trim() || null }
  if (LAW_TITLE_RE.test(text)) return { text, numeral: null, title: text }
  return null
}

/** „Textgegenüberstellung – ", „Textgegenüberstellung ", „Änderung ": what stands before a law's name in its heading. */
const BEFORE_NAME_RE = /^(?:Textgegenüberstellung\s*(?:[–:-]\s*)?|Änderung\s+)/

/**
 * A heading across the annex that is one law's name and nothing else, held
 * against the laws the draft amends: „Textgegenüberstellung –
 * Heeresdisziplinargesetz 2014" (Wehrdienstreformgesetz, RIS 05224132),
 * „Suchtgift-Grenzmengenverordnung" (950186EA), „Allgemeines
 * Sozialversicherungsgesetz" (529 d.B. XXVIII). Neither has the word
 * „Artikel" or „Änderung des" for `candidateOf`, and the annex was refused
 * for not dividing the draft's laws. Every word of the name has to be the
 * Artikel's, no more and no less; a part of a sentence is none („das
 * Familienlastenausgleichsgesetz 1967 geändert werden", 04AE704E). The caller
 * asks only of a line that belongs to no column, and a draft of one law has
 * nothing to divide.
 */
export function candidateByName(line: string, articles: readonly DraftArticle[]): BoundaryCandidate | null {
  const text = normalizeText(line)
  const title = text.replace(BEFORE_NAME_RE, '')
  const amending = articles.filter((a) => a.title && a.amends)
  if (amending.length < 2 || !/^\p{Lu}/u.test(title) || /\b(?:geändert|aufgehoben|erlassen)\b/.test(title)) return null
  // Read as `pairArticles` reads them, whatever the case an adjective stands
  // in: „Veterinärbehördliche Einfuhrverordnung 2022" is what the draft calls
  // „Änderung der Veterinärbehördlichen Einfuhrverordnung 2022" (25C952A9).
  const name = articleNameTokens(title)
  const same = amending.filter((a) => jaccardSimilarity(name, articleNameTokens(a.title)) === 1)
  return same.length === 1 ? { text, numeral: null, title: same[0]!.title } : null
}

export interface BoundaryResolution {
  /** Candidate index → the draft Artikel it opens. Refused candidates are absent. */
  accepted: Map<number, DraftArticle>
  /**
   * Every row belongs to this one Artikel: the annex marks no boundaries and
   * the draft names exactly one law, so there is nothing to tell apart.
   */
  whole: DraftArticle | null
  /**
   * Why the laws of this annex cannot be told apart, in the ressort's own
   * terms; null when they can. Rows then carry `law: null` and are shown as
   * one undivided comparison.
   */
  refusal: string | null
}

/** A title is evidence only when it fits one Artikel clearly better than any other. */
const TITLE_MATCH = 0.6
/** Below this the title actively contradicts the number. */
const TITLE_AGREE = 0.34

/** „… (Zahlungsdienstegesetz 2018 – ZaDiG 2018)": the Kurztitel a Langtitel closes with, its abbreviation left out. */
const KURZTITEL_RE = /\(([^()]*?)(?:\s+[–-]\s+[^()]*)?\)\s*$/
/** „Änderung des Bundesgesetzes über …", „Bundesgesetz, mit dem Neuregelungen … erlassen werden": the Langtitel a Kurztitel may stand behind. A law in brackets behind anything else is a reference. */
const LANGTITEL_RE = /\b(?:Bundes(?:verfassungs)?gesetz(?:es)?|Verordnung)\b.*\s(?:über|betreffend|zur|mit\s+de[mr])\s/
/** „Änderung des E-Control-Gesetzes": the heading closes with a law's name, not with what a provision is about („Änderung der Gebührenanteile"). */
const NAMES_LAW_RE = /(?:gesetz(?:buch)?(?:es)?|ordnung|statuts?)(?:\s+\d{4})?$/i

function bestByTitle(title: string, articles: readonly DraftArticle[], amendingOnly = false): DraftArticle | null {
  const named = articles.filter((a) => a.title && (!amendingOnly || a.amends))
  // The Verbraucherrechts-Änderungsgesetz's annex (RIS 7160382C) heads its
  // Artikel 3 „Änderung des Bundesgesetz über die Erbringung von
  // Zahlungsdiensten 2018 (Zahlungsdienstegesetz 2018 – ZaDiG 2018)", the
  // draft's Artikel 4: two words in five are the draft's title.
  const kurztitel = LANGTITEL_RE.test(title) ? KURZTITEL_RE.exec(title)?.[1] : undefined
  return pickClearWinner(named, title, (a) => a.title!, TITLE_MATCH) ?? (kurztitel ? pickClearWinner(named, kurztitel, (a) => a.title!, TITLE_MATCH) : null)
}

const isRoman = (numeral: string): boolean => /^[IVXL]+$/.test(numeral)

/**
 * The annex's candidate headings, checked against the draft's own Artikel.
 *
 * Every rule here exists because the annex on its own gets it wrong somewhere:
 * the number carries the join, the title corrects it where the two disagree,
 * and printed order rejects an internal heading that happens to look like one.
 */
export function resolveBoundaries(candidates: readonly BoundaryCandidate[], articles: readonly DraftArticle[]): BoundaryResolution {
  const numbered = articles.filter((a) => a.numeral !== null)
  const romanDraft = numbered.some((a) => isRoman(a.numeral!))
  const amending = articles.filter((a) => a.amends)
  const accepted = new Map<number, DraftArticle>()
  /** Candidates whose only evidence is the number — printed order may veto those. */
  const numberOnly = new Set<number>()

  for (const [i, candidate] of candidates.entries()) {
    const byTitle = candidate.title ? bestByTitle(candidate.title, articles, candidate.numeral === null) : null
    if (candidate.numeral === null) {
      // A heading that is only a law title. It opens a law only when it names
      // one of the draft's amending Artikel and no other.
      if (byTitle) accepted.set(i, byTitle)
      continue
    }
    // Roman numerals are how a single law divides itself internally. They are
    // a law boundary only in a draft that numbers its own Artikel that way.
    if (isRoman(candidate.numeral) && !romanDraft) continue
    const sameNumber = numbered.filter((a) => a.numeral === candidate.numeral)
    const byNumber = sameNumber.length === 1 ? sameNumber[0]! : null
    if (!byNumber) {
      if (byTitle) accepted.set(i, byTitle)
      continue
    }
    // The number wins unless the title says something else entirely and fits
    // another Artikel unambiguously — one draft prints its Artikel 3 and 4 in
    // the reverse order in the annex, and nothing but the title reveals it.
    const agrees = !candidate.title || !byNumber.title || lawNameScore(candidate.title, byNumber.title) >= TITLE_AGREE
    if (!agrees && byTitle && byTitle !== byNumber) {
      accepted.set(i, byTitle)
      continue
    }
    accepted.set(i, byNumber)
    if (!agrees || !candidate.title || !byTitle) numberOnly.add(i)
  }

  // A law is opened once. Annexes repeat a law's title over its later pages,
  // and a repeat is not a second law.
  const opened = new Set<number>()
  for (const i of [...accepted.keys()].sort((a, b) => a - b)) {
    const index = accepted.get(i)!.index
    if (opened.has(index)) accepted.delete(i)
    else opened.add(index)
  }

  // Printed order. The annex runs through the draft's laws front to back, so a
  // heading that jumps backwards is an internal division that happens to be
  // numbered like an Artikel. A heading whose title also matches is exempt:
  // there the backwards jump is the annex reordering two real laws.
  let furthest = -1
  for (const i of [...accepted.keys()].sort((a, b) => a - b)) {
    const article = accepted.get(i)!
    if (article.index <= furthest && numberOnly.has(i)) {
      accepted.delete(i)
      continue
    }
    furthest = Math.max(furthest, article.index)
  }

  // One law without a heading and one „Änderung des …" that names none of the
  // draft's: „Änderung des E-Control-Gesetzes" over what the draft calls the
  // Energie-Control-Gesetz (RIS 10F438E3), and the annex was refused for
  // skipping it. The heading is that law's where it stands in the law's place
  // among the others, is a law's name itself and names nothing the draft's
  // name lacks: „Änderung der Altlastenbeitragsbestimmungen" between Artikel 1
  // and 3 heads a passage of Artikel 1 and no Altlastensanierungsgesetz.
  const unopened = amending.filter((a) => !opened.has(a.index))
  const unanswered = candidates.flatMap((c, i) => (c.numeral === null && c.title !== null && LAW_TITLE_RE.test(c.title) && bestByTitle(c.title, articles) === null ? [i] : []))
  if (accepted.size > 0 && unopened.length === 1 && unanswered.length === 1) {
    const [law] = unopened as [DraftArticle]
    const [at] = unanswered as [number]
    const { title } = candidates[at]!
    if (NAMES_LAW_RE.test(title!) && nameWithin(title!, law.title ?? '') && [...accepted].every(([i, a]) => (i < at) === (a.index < law.index))) accepted.set(at, law)
  }

  if (accepted.size > 0) {
    // One last check, and it is the one that decides whether the attribution
    // may be shown at all. An annex need not print every law of its draft —
    // one marks only its Artikel 4 and 5 and leaves the first three in an
    // undivided opening section, which is safe, because that section carries
    // no law either way. What is *not* safe is a law the annex skips **after**
    // a boundary: its provisions then follow the previous law's without any
    // heading between them, and every one of them would be filed under the
    // previous law's name. So each section is sound only if the draft's next
    // amending Artikel has a boundary of its own.
    const withBoundary = new Set([...accepted.values()].map((a) => a.index))
    const unsound = [...accepted.values()].filter((a) => {
      const next = amending.find((x) => x.index > a.index)
      return next !== undefined && !withBoundary.has(next.index)
    })
    if (unsound.length > 0) {
      return {
        accepted: new Map(),
        whole: null,
        refusal: `Die Beilage überspringt ${unsound.length === 1 ? 'ein Gesetz' : `${unsound.length} Gesetze`} des Entwurfs; die Paragraphen danach ließen sich keinem einzelnen zuordnen.`,
      }
    }
    return { accepted, whole: null, refusal: null }
  }

  // Nothing survived. Either there was nothing to find, or the annex does not
  // mark what the draft says is there.
  // Roman numerals do not count here either, for the reason above: 40/ME and
  // 75/ME XXVIII amend one law each, which divides itself into „Artikel I"
  // and „Artikel II", and were refused as undivided packages (30.10.2026).
  if (candidates.some((c) => c.numeral !== null && !isRoman(c.numeral)) && numbered.length === 0) {
    // The cross-check is symmetric, and here it indicts the draft: the annex
    // is divided into Artikel that the draft's own parse does not know about.
    return { accepted, whole: null, refusal: 'Die Beilage ist in Artikel gegliedert, der Entwurf nicht; die Paragraphen lassen sich darum keinem einzelnen Gesetz zuordnen.' }
  }
  if (amending.length === 1) return { accepted, whole: amending[0]!, refusal: null }
  if (amending.length === 0) return { accepted, whole: articles.length === 1 ? articles[0]! : null, refusal: null }
  // „Artikel 1 Änderung des Bundesgesetzes BGBl. I Nr. 82/2023 / Artikel 2
  // Änderung des Gesundheitstelematikgesetzes 2012" (RIS 99C9F15D): the first
  // changes a Novelle and has no § of its own to print, so an annex without a
  // heading is the second's.
  const laws = amending.filter((a) => !a.changesNovelle)
  if (laws.length === 1) return { accepted, whole: laws[0]!, refusal: null }
  return {
    accepted,
    whole: null,
    refusal: `Die Beilage grenzt die ${amending.length} Gesetze des Entwurfs nicht ab; die Paragraphen lassen sich keinem einzelnen zuordnen.`,
  }
}

/** The heading a boundary gets in the UI: the draft's wording, not the annex's. */
export function headingOf(article: DraftArticle): string {
  if (article.number && article.title) return `${article.number} — ${article.title}`
  return article.number ?? article.title ?? 'Gesetzestext'
}
