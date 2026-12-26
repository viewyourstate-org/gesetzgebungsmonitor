/**
 * One instruction in one text, two in the other (27.12.2026).
 *
 * PURE MODULE: the comparison comes in as units.
 *
 * A Landesgesetzblatt cuts a draft's instructions anew: „§ 1 Abs. 2 und 3
 * lauten: …" becomes „§ 1 Abs. 2 lautet: …" and „Dem § 1 wird folgender
 * Abs. 3 angefügt: …" (Burgenland LGBl. Nr. 32/2025), and two instructions
 * that insert § 11b and § 11c become one (LGBl. Nr. 58/2015). The comparison
 * pairs one unit with one, so it paired the first half and showed the same
 * Absatz twice: struck in the one instruction, and as new or gone under the
 * other. Nothing of that is in the documents.
 *
 * An instruction left over goes to the changed unit whose other side holds it:
 * in the words that unit marks as gone or new, at the same §, and as good as
 * whole. The two instructions then stand as one unit against the one that
 * says both, with the word diff over all of it: nothing is hidden, and what
 * remains marked is what the texts say differently.
 */
import type { LawDiffUnit } from '../../../shared/types'
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'
import { SAME_PLACE_CONTAINED } from '../diff/lawDiff'
import { compareWords, diffTokens, isEditorialChange, tokenSimilarity } from '../diff/wordDiff'

/** Fewer words than this say too little about where they came from. */
const MIN_WORDS = 8

const isInstruction = (id: string) => /^Z\d/.test(id)
const numbersIn = (text: string): string[] => text.match(new RegExp(PARAGRAPH_NUMBER, 'g')) ?? []
/** „§ 11b", „§§ 11b und 11c", „§§ 3, 4 und 6a". */
const PARAGRAPHS_RE = new RegExp(String.raw`§§?\s*${PARAGRAPH_NUMBER}(?:(?:\s*,\s*|\s+und\s+|\s+bis\s+)${PARAGRAPH_NUMBER}(?![\w.]*\s*\.))*`, 'g')

/** The §§ an instruction is about: those it creates, or else those it names. */
function paragraphsOf(line: string | null): Set<string> {
  const text = (line ?? '').split(/:\s/)[0]!
  const created = /\bfolgende[rn]?\s+(§§?.*)/.exec(text)?.[1]
  return new Set([...(created ?? text).matchAll(PARAGRAPHS_RE)].flatMap((m) => numbersIn(m[0])))
}

/** What an instruction announces, or the instruction itself where it announces nothing. */
const saidBy = (text: string): string[] => compareWords(/:\s+(\S[\s\S]*)$/.exec(text)?.[1] ?? text)

type Side = 'from' | 'to'
const textOf = (u: LawDiffUnit, side: Side) => (side === 'from' ? u.fromText : u.toText) ?? ''

/** How much of an instruction stands in the words the unit marks on its other side. */
function heldBy(unit: LawDiffUnit, words: readonly string[], side: Side): number {
  const marked = compareWords((unit.segments ?? []).filter((s) => s.type === (side === 'from' ? 'removed' : 'inserted')).map((s) => s.text).join(' '))
  return marked.length ? (tokenSimilarity(marked, words) * (marked.length + words.length)) / 2 / words.length : 0
}

/** „Z 12" before „Z 12a" before „Z 13". */
function byNumber(a: string, b: string): number {
  const [x, y] = [a, b].map((id) => /^Z(\d+)([a-z]*)/.exec(id)!)
  return Number(x![1]) - Number(y![1]) || x![2]!.localeCompare(y![2]!)
}

/** The comparison with every instruction left over joined to the unit that holds it. */
export function joinSplitInstructions(units: readonly LawDiffUnit[]): LawDiffUnit[] {
  const joined = new Map<LawDiffUnit, LawDiffUnit[]>()
  for (const left of units) {
    if (left.change !== 'removed' && left.change !== 'inserted') continue
    if (!isInstruction(left.id)) continue
    // An inserted instruction is one the draft may hold; a removed one, the later text.
    const own: Side = left.change === 'inserted' ? 'to' : 'from'
    const other: Side = own === 'to' ? 'from' : 'to'
    const words = saidBy(textOf(left, own))
    if (words.length < MIN_WORDS) continue
    const paragraphs = paragraphsOf(textOf(left, own))
    let best: { unit: LawDiffUnit; share: number } | null = null
    for (const unit of units) {
      if (unit.change !== 'changed' || !isInstruction(unit.id) || (unit.article ?? '') !== (left.article ?? '')) continue
      if (![...paragraphsOf(textOf(unit, other))].some((p) => paragraphs.has(p))) continue
      const share = heldBy(unit, words, other)
      if (share >= SAME_PLACE_CONTAINED && share > (best?.share ?? 0)) best = { unit, share }
    }
    if (best) joined.set(best.unit, [...(joined.get(best.unit) ?? []), left])
  }
  const gone = new Set([...joined.values()].flat())
  return units.filter((u) => !gone.has(u)).map((u) => (joined.has(u) ? together(u, joined.get(u)!) : u))
}

function together(unit: LawDiffUnit, others: readonly LawDiffUnit[]): LawDiffUnit {
  const side = (change: LawDiffUnit['change'], id: string, text: string) =>
    [{ id, text }, ...others.filter((o) => o.change === change).map((o) => ({ id: o.id, text: textOf(o, change === 'removed' ? 'from' : 'to') }))].sort((a, b) => byNumber(a.id, b.id))
  const from = side('removed', unit.fromId ?? unit.id, unit.fromText ?? '')
  const to = side('inserted', unit.id, unit.toText ?? '')
  const fromText = from.map((p) => p.text).join(' ')
  const toText = to.map((p) => p.text).join(' ')
  const { segments } = diffTokens(fromText, toText, { beyondCeiling: true })
  return {
    ...unit,
    fromText,
    toText,
    segments,
    editorial: isEditorialChange(segments),
    ...(from.length > 1 ? { fromIds: from.map((p) => p.id) } : {}),
    ...(to.length > 1 ? { ids: to.map((p) => p.id) } : {}),
  }
}
