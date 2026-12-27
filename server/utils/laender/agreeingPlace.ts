/**
 * THE SAME PLACE, NAMED MORE OR LESS CLOSELY (27.12.2026): a removed and an
 * inserted unit of one Artikel become one changed unit where their places
 * agree as far as both name them. „§ 13 Abs. 1 letzter Satz entfällt" and „In
 * § 13 Abs. 1 entfällt der letzte Satz" are one instruction, „§ 5" and „§ 5
 * Abs. 1" one place corrected; `diffAtSamePlace` needs the address letter for
 * letter and leaves both as gone and new. And a § of a new law, whose place is
 * its number: „§ 5" with an Absatz added stood as gone and as new. And what
 * names no § at all, the Inhaltsverzeichnis, an Anlage, a division.
 *
 * PURE MODULE: the comparison comes in as units.
 *
 * The Länder's comparison only: read there over Burgenland's, Salzburg's and
 * Oberösterreich's pairs, not over the Bund's.
 */
import type { LawDiffUnit } from '../../../shared/types'
import { isInstructionId } from '../../../shared/utils/changeShare'
import { closePlaces, inOneParagraph, placesAgree, type Place } from '../diff/instructionPlace'
import { mergePairs, SAME_INSTRUCTION_SIMILARITY, SAME_PLACE_CONTAINED, SAME_PLACE_SIMILARITY, wordContainment } from '../diff/lawDiff'
import { compareWords, tokenSimilarity, type DiffOptions } from '../diff/wordDiff'

/** The places of a removed or inserted unit: the § itself, or what the instruction addresses and puts in. */
function placesOf(u: LawDiffUnit): Place[] {
  const id = u.change === 'removed' ? u.fromId ?? u.id : u.id
  return isInstructionId(id) ? closePlaces(u.change === 'removed' ? u.fromText : u.toText) : [[id]]
}

/**
 * As alike as `diffAtSamePlace` asks (`SAME_PLACE_SIMILARITY`), a § also by
 * containment, and each the other's most alike; a tie pairs nothing. Two
 * places that exclude each other, „§ 20 Abs. 9a" and „§ 20 Abs. 9", or of
 * which one leaves out its §, ask for the likeness of a readdressed
 * instruction (`SAME_INSTRUCTION_SIMILARITY`): `pairSameInstruction` reads
 * the §§ through a grammar that needs the quotes the Länder's comparison has
 * dropped. A § whose number now holds another provision pairs with nothing.
 */
export function pairAtAgreeingPlace(units: readonly LawDiffUnit[], words: DiffOptions = {}): LawDiffUnit[] {
  const open = (change: 'removed' | 'inserted') => units.filter((u) => u.change === change)
    .flatMap((unit) => {
      const places = placesOf(unit)
      return places.length ? [{ unit, places, words: compareWords((change === 'removed' ? unit.fromText : unit.toText) ?? '') }] : []
    })
  const removed = open('removed')
  const inserted = open('inserted')
  const candidates: { r: LawDiffUnit; i: LawDiffUnit; s: number }[] = []
  for (const r of removed) {
    for (const i of inserted) {
      if ((r.unit.article ?? '') !== (i.unit.article ?? '') || !r.places.some((p) => i.places.some((q) => inOneParagraph(p, q)))) continue
      const s = tokenSimilarity(r.words, i.words)
      const same = r.places.some((p) => i.places.some((q) => placesAgree(p, q)))
        ? s >= SAME_PLACE_SIMILARITY || (!isInstructionId(i.unit.id) && wordContainment(r.words, i.words) >= SAME_PLACE_CONTAINED)
        : s >= SAME_INSTRUCTION_SIMILARITY
      if (same) candidates.push({ r: r.unit, i: i.unit, s })
    }
  }
  const alone = (c: { r: LawDiffUnit; i: LawDiffUnit; s: number }) => candidates.every((o) => o === c || (o.r !== c.r && o.i !== c.i) || o.s < c.s)
  return mergePairs(units, candidates.filter(alone), words)
}
