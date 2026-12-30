/**
 * The law each Artikel of a Land's text amends, by the Landesgesetzblatt its
 * clause cites: „Die Nebengebührenverordnung, LGBl Nr 54/2016, zuletzt
 * geändert durch …, wird geändert wie folgt:" (30.12.2026).
 *
 * PURE MODULE — units and blocks come in as read.
 *
 * The federal clause reader knows the Bundesgesetzblatt only
 * (`promulgationByArticle`), and the Länder's packages often print „Artikel
 * II" and no title: two of them met by their number alone. Salzburg's draft
 * of 32573 changes the Einreihungsplan- und Modellstellen-Verordnung in
 * Artikel II, the Landesgesetzblatt in Artikel I, and the page said that nine
 * instructions had gone and thirteen were new.
 */
import { articleBlocks } from '../lawtext/draftArticles'
import type { LawUnit, TextBlock } from '../lawtext/lawUnits'
import { namesNoLaw } from '../diff/lawDiff'
import { AMENDING_RE } from './draftPdfLaw'

/** The first number of a Landesgesetzblatt, before the history of amendments. A number without its year („LGBl Nr 1, zuletzt geändert …", Salzburg) names no law by itself. */
const CITED_LAW_RE = /^(?:(?!\b(?:zuletzt|in der Fassung|geändert durch)\b).)*?\bLGBl\.?\s*(?:Nr\.?\s*)?(\d+\/\d{4})(?!\d)/

function amendedLaw(blocks: readonly TextBlock[]): string | null {
  const instruction = blocks.findIndex((b) => b.kind === 'novao')
  const clause = blocks.slice(0, instruction < 0 ? undefined : instruction).find((b) => b.kind !== 'article' && AMENDING_RE.test(b.text.trim()))
  return CITED_LAW_RE.exec(clause?.text.replace(/\s+/g, ' ') ?? '')?.[1] ?? null
}

/** The units with the law their Artikel amends (`LawUnit.stammnorm`), where the clause cites a Landesgesetzblatt. */
export function withAmendedLaws(units: LawUnit[], blocks: readonly TextBlock[]): LawUnit[] {
  const laws = new Map(articleBlocks(blocks).map((part) => [part.article.key, amendedLaw(part.blocks)]))
  return units.map((u) => {
    const nummer = laws.get(u.article)
    return nummer && !u.stammnorm ? { ...u, stammnorm: { organ: 'LGBl. Nr.', nummer } } : u
  })
}

/**
 * The Artikel that amend the same law by the citation of both clauses, where
 * one of the two carries no title. Not a law that two Artikel of one text
 * amend (Salzburg's budget laws), for which of them is meant the citation
 * does not say; nor two titles that differ, for one Landesgesetzblatt can
 * bring in several laws.
 */
export function pairsByAmendedLaw(from: readonly LawUnit[], to: readonly LawUnit[]): { from: string | null; to: string | null }[] {
  const mine = articlesByLaw(from)
  const theirs = articlesByLaw(to)
  return [...mine].flatMap(([law, [article, ...more]]) => {
    const [other, ...others] = theirs.get(law) ?? []
    if (article === undefined || other === undefined || more.length || others.length) return []
    return namesNoLaw(article) || namesNoLaw(other) ? [{ from: article, to: other }] : []
  })
}

function articlesByLaw(units: readonly LawUnit[]): Map<string, (string | null)[]> {
  const out = new Map<string, (string | null)[]>()
  for (const { article, stammnorm } of units) {
    if (!stammnorm) continue
    const law = `${stammnorm.organ} ${stammnorm.nummer}`
    const articles = out.get(law) ?? []
    if (!articles.includes(article)) out.set(law, [...articles, article])
  }
  return out
}
