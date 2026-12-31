/**
 * The Land's reasoning at the §§ of its Textgegenüberstellung
 * (`LandLawDiffSection`): where each entry of the particular part of its
 * Erläuterungen (`LandExplanationsResponse.particular`) stands.
 *
 * Pure: no Vue, no Nuxt — tests and the census of the Land's Begründungen
 * (`scripts/corpus/landBegruendung.ts`) run it as it is.
 */
import type { LandExplanationsResponse, LandLawDiffResponse, LawDiffUnit } from '#shared/types'
import { bareLawName } from '#shared/utils/landLawName'
import { withheldGroups } from './landWithheld'

export type LandReason = LandExplanationsResponse['particular'][number]
type Comparison = Pick<LandLawDiffResponse, 'units' | 'withheld' | 'enacted' | 'renamed'>

/**
 * One key for the name a draft gives a law and the one RIS titles it with.
 * The drafts' instructions decline the name — „Das Steiermärkische
 * Feuerwehrgesetz", „Das Oö. Land- und forstwirtschaftliche Schulgesetz",
 * „Das Allgemeine-Energiewende-Gesetz" — and RIS leaves the Land out of some:
 * „Bezirkshauptmannschaftengesetz". Read letter by letter until 31.12.2026,
 * one Steiermark draft lost 440 of its Begründungen to the declension.
 */
const lawKey = (law: string) => bareLawName(law.replace(/–/g, '-'))
  .replace(/^(?:oö\.|salzburger|wiener|steiermärkische|stmk\.|vorarlberger|burgenländische|kärntner|tiroler)\s+/, '')
  .replace(/\bu\.\s/g, 'und ')
  .replace(/(\p{L}(?:isch|lich|mein)e)[nrs](?=[\s-])/gu, '$1')

/** The one law of the comparison a passage's law is, or null; the year RIS adds behind a name decides nothing where only one fits. */
function comparedLaw(named: string, laws: readonly { law: string; keys: readonly string[] }[]): string | null {
  const key = lawKey(named)
  const same = laws.filter((l) => l.keys.includes(key))
  const fit = same.length ? same : laws.filter((l) => l.keys.some((k) => k.replace(/\s\d{4}$/, '') === key))
  return fit.length === 1 ? fit[0]!.law : null
}

export interface LandReasonPlaces {
  /** At a unit shown as changed, under its own line. */
  at: ReadonlyMap<LawDiffUnit, readonly LandReason[]>
  /** By group (`unit.article ?? ''`): passages on §§ of its law that no changed unit of it is — withheld, read as unchanged, or of a law enacted anew. */
  ends: ReadonlyMap<string, readonly LandReason[]>
  /** Passages on §§ of a law the comparison has no group for, by the name the draft gives it; null: the reader filed them under no law of a package. */
  outside: readonly { law: string | null; entries: readonly LandReason[] }[]
}

/**
 * Every passage that names a §, at its place — none dropped.
 *
 * At a § stand the passages naming it and its law. A renamed law's group
 * carries RIS's name, its passages the name the draft prints (`renamed`):
 * either finds them. Where the comparison holds several laws, only where the
 * law is certain (20.11.2026): a passage the reader filed under no law, or a
 * § filed under none, stood at the § of that number in every law of the
 * package — law A's passage at law B's § 3, worse than none, and what the
 * Bund never shows (`explanationsJoin.ts`).
 *
 * A § the comparison withholds has no unit, and until 31.12.2026 its passage
 * stood nowhere, though the page names the § as not shown. It stands at the
 * end of its law's group now, as the Bund's does (`AnnexLawEnd`).
 *
 * An entry that names no § has no place here; the page counts them
 * (`reasonsNotShownDe`).
 */
export function landReasonPlaces(particular: readonly LandReason[], d: Comparison): LandReasonPlaces {
  const shown = d.units.map((u) => u.article)
  const groups = new Set([...shown.map((law) => law ?? ''), ...withheldGroups(d.withheld, shown).keys(), ...(d.enacted ?? [])])
  const printed = new Map((d.renamed ?? []).map((r) => [r.law, r.printed]))
  const laws = [...groups].filter(Boolean)
    .map((law) => ({ law, keys: [law, printed.get(law) ?? law].map(lawKey) }))

  const at = new Map<LawDiffUnit, LandReason[]>()
  const ends = new Map<string, LandReason[]>()
  const outside = new Map<string | null, LandReason[]>()
  const push = <K>(map: Map<K, LandReason[]>, key: K, e: LandReason) => void map.set(key, [...(map.get(key) ?? []), e])
  for (const e of particular) {
    if (!e.paras.length) continue
    // A comparison that names no law is the draft's one text, whatever the passage calls it.
    const law = e.law && laws.length ? comparedLaw(e.law, laws) : laws.length === 1 ? laws[0]!.law : null
    if (law === null && laws.length) {
      push(outside, e.law, e)
      continue
    }
    const placed = d.units.filter((u) =>
      u.change !== 'unchanged' && e.paras.some((p) => u.id === `§${p}`) &&
      (law === null || u.article === law || (u.article === null && laws.length === 1)))
    for (const u of placed) push(at, u, e)
    if (!placed.length) push(ends, law ?? '', e)
  }
  return { at, ends, outside: [...outside].map(([law, entries]) => ({ law, entries })) }
}
