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
 * other. Or it paired neither: „§ 3 Abs. 6 und 7 lauten" stood as gone and
 * „Dem § 3 wird folgender Abs. 7 angefügt" as new, with the same Abs. 7
 * (LGBl. Nr. 20/2024). Nothing of that is in the documents.
 *
 * An instruction left over goes to the unit whose other side holds it, at the
 * same § and as good as whole, in one stretch: to a changed one that marks
 * most of it as gone or new, or else to one left over on the other side. The
 * two then stand as one unit against the one that says both, with the word
 * diff over all of it: nothing is hidden, and what remains marked is what the
 * texts say differently. The same for the §§ of a new law, whose number is no
 * part of what they say: two that became one (LGBl. Nr. 13/2016, § 10), one
 * that became two (LGBl. Nr. 86/2022, §§ 11 and 12).
 *
 * And what an instruction says of several places at once it says of each:
 * „In § 2 Abs. 3, 4 Z 1 und § 16 Abs. 3 wird jeweils das Wort …" holds „In
 * § 16 Abs. 3 wird das Wort …" (LGBl. Nr. 43/2018, Z 4). Its partner says
 * the same words of another place, so what is marked is no help there; the
 * place is (`saidOfPlace`).
 */
import type { LawDiffUnit } from '../../../shared/types'
import { isInstructionId } from '../../../shared/utils/changeShare'
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'
import { type NamedPlaces, instructionLine, paragraphsOf, placePutIn, placesNamed, putsInParagraph } from '../diff/instructionPlace'
import { SAME_PLACE_CONTAINED } from '../diff/lawDiff'
import { compareWords, diffTokens, isEditorialChange, tokenSimilarity } from '../diff/wordDiff'
import { articleNumberKey } from '../text/designation'

/** Fewer words than this say too little about where they came from. */
const MIN_WORDS = 8
/** Unless the other text holds a § of a new law word for word: „Der Sitz des Gemeindeverbandes ist Bocksdorf." (LGBl. Nr. 56/2023). */
const MIN_WORDS_VERBATIM = 5

/** What an instruction announces; what it does, behind its address, where it announces nothing. */
const saidBy = (text: string): string[] =>
  compareWords(/:\s+(\S[\s\S]*)$/.exec(text)?.[1] ?? text.replace(/^.*?\s(?=(?:wird|werden|entfällt|entfallen|lautet|lauten)\s)/, ''))

/**
 * „Die Überschrift des § 38 lautet: „Bewilligungspflichtige
 * Sozialeinrichtungen"" is said in two words, and by the other text's „§ 38
 * lautet:" right behind its number (LGBl. Nr. 3/2015).
 */
const HEADING_RE = new RegExp(String.raw`^Die Überschrift (?:des|zu|zum) (§\s*${PARAGRAPH_NUMBER}) lautet:\s+(\S[\s\S]*)$`)

/**
 * „Die Bestimmung des bisherigen § 4 erhält die Absatzbezeichnung „(1)"." is
 * an instruction of its own in a draft, and in the Landesgesetzblatt the
 * first half of the next one: „Dem bisherigen Wortlaut des § 4 wird die
 * Absatzbezeichnung „(1)" vorangestellt; folgender Abs. 2 wird angefügt"
 * (LGBl. Nr. 89/2016 and three more). The § it numbers.
 */
const NUMBERS_TEXT_RE = new RegExp(String.raw`^(?:Die|Der|Dem) (?:[^§.;:]{0,40} )?bisherige[nr]? (?:[^§.;:]{0,30} )?(§\s*${PARAGRAPH_NUMBER}) (?:erhält|wird) die Absatzbezeichnung \(1\)`)
const numbersTextOf = (text: string): string | null => NUMBERS_TEXT_RE.exec(text)?.[1]?.replace(/\s+/g, '') ?? null
/** Whether numbering it is all the instruction says, and the host says it too. */
const numbersSameText = (left: string, holds: string): boolean =>
  /\(1\)\.?$/.test(left) && numbersTextOf(left) !== null && numbersTextOf(left) === numbersTextOf(holds)

type Side = 'from' | 'to'
const otherSide = (side: Side): Side => (side === 'to' ? 'from' : 'to')
const textOf = (u: LawDiffUnit, side: Side) => (side === 'from' ? u.fromText : u.toText) ?? ''
const idOf = (u: LawDiffUnit, side: Side) => (side === 'from' ? u.fromId ?? u.id : u.id)

/**
 * How much of `words` stands in `text`, in order and in one stretch of twice
 * their length: over a long text the words of any sentence lie
 * scattered somewhere.
 */
function heldIn(text: readonly string[], words: readonly string[]): number {
  const length = words.length * 2
  const step = Math.max(1, Math.floor(words.length / 4))
  let best = 0
  for (let at = 0; at === 0 || at + length - step < text.length; at += step) {
    const stretch = text.slice(at, at + length)
    if (stretch.length) best = Math.max(best, (tokenSimilarity(stretch, words) * (stretch.length + words.length)) / 2 / words.length)
  }
  return best
}

/** The words a changed unit marks on one side. */
const markedWords = (unit: LawDiffUnit, side: Side): string[] =>
  compareWords((unit.segments ?? []).filter((s) => s.type === (side === 'from' ? 'removed' : 'inserted')).map((s) => s.text).join(' '))
/** So much of it a changed unit has to mark: words it holds against its partner's are the partner's. */
const MARKED_SHARE = 0.5

/** Two §§ of one new law, or two instructions to one law. */
const inOneLaw = (left: LawDiffUnit, host: LawDiffUnit): boolean =>
  (host.article ?? '') === (left.article ?? '') && isInstructionId(host.id) === isInstructionId(left.id)

/** An instruction as its places are read. */
interface Instruction {
  text: string
  named: NamedPlaces
  paragraphs: ReadonlySet<string>
  /** What it puts in under a number of its own: a whole §, or a part of one. */
  putsIn: '§' | 'part' | null
  /** What it announces behind its first line. */
  behind: string
}
/** Each text read once: every instruction left over is held against every host. */
type ReadInstruction = (text: string) => Instruction
function instructionReader(): ReadInstruction {
  const read = new Map<string, Instruction>()
  return (text) => {
    const known = read.get(text)
    if (known) return known
    const line = instructionLine(text)
    const instruction = { text, named: placesNamed(line), paragraphs: paragraphsOf(text), putsIn: putsInParagraph(text) ? '§' as const : placePutIn(text) ? 'part' as const : null, behind: text.slice(line.length) }
    read.set(text, instruction)
    return instruction
  }
}

/**
 * Whether two instructions can be about one place: they share a §, or one
 * puts in a whole §, whose number says nothing about it (LGBl. Nr. 29/2018,
 * Z 10), and the other a § or a part of one: § 86 Abs. 7 and 8 of a draft
 * became § 86a (LGBl. Nr. 83/2016). Two parts belong to the §§ they are put in.
 */
const atOnePlace = (left: Instruction, host: Instruction): boolean =>
  (left.putsIn !== null && host.putsIn !== null && (left.putsIn === '§' || host.putsIn === '§')) || [...host.paragraphs].some((p) => left.paragraphs.has(p))

/** What an instruction does, whether to one place or to several, and wherever in its sentence. */
const ofOnePlace = (text: string): string[] =>
  compareWords(text.replace(/\bjeweils\s/g, '').replace(/\bwerden\b/g, 'wird').replace(/\bentfallen\b/g, 'entfällt').replace(/\blauten\b/g, 'lautet'))
    .map((word) => word.replace(/[.,;:]+$/, '')).filter(Boolean)

/** The places an instruction says it of, before its verb. */
const addressedBy = (text: string): ReadonlySet<string> =>
  placesNamed(/^.*?(?=\s(?:wird|werden|entfällt|entfallen|lautet|lauten)(?![\p{L}\d]))/u.exec(instructionLine(text))?.[0] ?? '').places

/**
 * Whether the host says of several places what the instruction left over says
 * of its own: it names that place, its partner does not, and the words are the
 * same without the places. Few words have to be all there is on both sides,
 * but for „§ 3 Abs. 3 bis 9 entfallen", which the host has to strike whole
 * („In § 3 entfallen die Abs. 3 bis 9 und lautet Abs. 2", LGBl. Nr. 53/2016).
 */
function saidOfPlace(left: Instruction, address: ReadonlySet<string>, holds: Instruction, partner: Instruction): boolean {
  if (!address.size || ![...address].every((place) => holds.named.places.has(place) && !partner.named.places.has(place))) return false
  const words = ofOnePlace(left.named.rest + left.behind)
  if (words.join() === 'entfällt') return [...address].every((place) => holds.named.struck.has(place))
  const whole = ofOnePlace(holds.named.rest + holds.behind)
  return words.length < MIN_WORDS ? words.join(' ') === whole.join(' ') : heldIn(whole, words) >= SAME_PLACE_CONTAINED
}

/**
 * How much of what an instruction does stands in the host, whatever place
 * either names for it: „In § 47 Abs. 4 entfällt im dritten Satz die Wortfolge
 * …" in „Im § 47 Abs. 4 letzter Satz entfällt die Wortfolge … und …" (LGBl.
 * Nr. 45/2016). Where the two disagree about the sentence, the word diff
 * marks it.
 */
function heldWithoutPlaces(left: Instruction, holds: Instruction): number {
  const [words, whole] = [left, holds].map(({ named, behind }) => named.rest + behind)
  return heldIn(ofOnePlace(whole!), ofOnePlace(saidBy(words!).join(' ')))
}

/**
 * Whether a § of a new law went into the host beside its partner, though the
 * two read nearly alike: „Diese Verordnung gilt für Pflegeheime" and „… für
 * Hospizeinrichtungen" as „… für Pflegeheime sowie für Hospizeinrichtungen"
 * (LGBl. Nr. 24/2024, § 1). What it says beyond the partner is what the host
 * marks.
 */
function saidBeyondPartner(left: string, partner: string, marked: readonly string[]): boolean {
  const beyond = compareWords((diffTokens(partner, left).segments ?? []).filter((s) => s.type === 'inserted').map((s) => s.text).join(' '))
  return beyond.length > 1 && heldIn(marked, beyond) >= SAME_PLACE_CONTAINED
}

/** „Z 12" before „Z 12a" before „Z 13", „Art. II" before „Art. IX"; what has no number stands behind. */
function byNumber(a: string, b: string): number {
  const [x, y] = [a, b].map((id) => {
    const [, arabic, letters = ''] = /(\d+)([a-z]*)/.exec(id) ?? []
    return { number: Number(arabic ?? articleNumberKey(id.replace(/^Art\./, '')) ?? Infinity), letters }
  })
  return x!.number === y!.number ? x!.letters.localeCompare(y!.letters) : x!.number - y!.number
}

/**
 * The comparison with every instruction left over joined to the unit that
 * holds it. Again while something joins: what is left of the draft can stand
 * in the half of an instruction that only just came to its other half.
 */
export function joinSplitInstructions(units: readonly LawDiffUnit[]): LawDiffUnit[] {
  const read = instructionReader()
  let joined = joinOnce(units, read)
  for (let before = units.length; joined.length < before;) {
    before = joined.length
    joined = joinOnce(joined, read)
  }
  return joined
}

function joinOnce(units: readonly LawDiffUnit[], read: ReadInstruction): LawDiffUnit[] {
  const joined = new Map<LawDiffUnit, LawDiffUnit[]>()
  const gone = new Set<LawDiffUnit>()
  const join = (hosts: readonly LawDiffUnit[]) => {
    for (const left of units) {
      if ((left.change !== 'removed' && left.change !== 'inserted') || gone.has(left) || joined.has(left)) continue
      // An inserted instruction is one the draft may hold; a removed one, the later text.
      const own: Side = left.change === 'inserted' ? 'to' : 'from'
      const text = textOf(left, own)
      const instruction = isInstructionId(left.id) ? { ...read(text), address: addressedBy(text) } : null
      const heading = isInstructionId(left.id) ? HEADING_RE.exec(text) : null
      const words = isInstructionId(left.id) ? saidBy(text) : compareWords(text)
      // What the other text has to hold word for word, where that is all there is to know it by.
      const verbatim = heading ? compareWords(`${heading[1]} ${heading[2]}`) : words.length < MIN_WORDS ? words : null
      const isHeld = (host: LawDiffUnit, whole: readonly string[], share: number): boolean => {
        if (!heading && words.length < (isInstructionId(left.id) ? MIN_WORDS : MIN_WORDS_VERBATIM)) return false
        if (share < SAME_PLACE_CONTAINED) return false
        if (verbatim && !` ${whole.join(' ')} `.includes(` ${verbatim.join(' ')} `)) return false
        if (host.change !== 'changed') return true
        const marked = markedWords(host, otherSide(own))
        return heldIn(marked, words) >= MARKED_SHARE || (!isInstructionId(left.id) && saidBeyondPartner(text, textOf(host, own), marked))
      }
      let best: { host: LawDiffUnit; share: number } | null = null
      for (const host of hosts) {
        if (host.change === left.change || gone.has(host) || !inOneLaw(left, host)) continue
        const holds = textOf(host, otherSide(own))
        // The place first: it rules out nearly every host, and the likeness is what costs time.
        const ofPlace = instruction !== null && (numbersSameText(text, holds) || saidOfPlace(instruction, instruction.address, read(holds), read(textOf(host, own))))
        if (instruction && !ofPlace && !atOnePlace(instruction, read(holds))) continue
        const whole = compareWords(holds)
        // Of two left over, the longer one holds the other.
        if (host.change !== 'changed' && whole.length <= words.length) continue
        const share = numbersSameText(text, holds) ? 1 : Math.max(heldIn(whole, words), instruction ? heldWithoutPlaces(instruction, read(holds)) : 0)
        if (share > (best?.share ?? 0) && (ofPlace || isHeld(host, whole, share))) best = { host, share }
      }
      if (!best) continue
      joined.set(best.host, [...(joined.get(best.host) ?? []), left])
      gone.add(left)
    }
  }
  join(units.filter((u) => u.change === 'changed'))
  join(units.filter((u) => u.change === 'removed' || u.change === 'inserted'))
  // A removed host stands where the first of the later text's instructions does.
  const at = new Map<LawDiffUnit, LawDiffUnit>()
  for (const [host, others] of joined) {
    const place = host.change === 'removed' ? others[0]! : host
    at.set(place, together(host, others))
    gone.add(host).delete(place)
  }
  return units.filter((u) => !gone.has(u)).map((u) => at.get(u) ?? u)
}

function together(host: LawDiffUnit, others: readonly LawDiffUnit[]): LawDiffUnit {
  const all = [host, ...others]
  const side = (s: Side, without: LawDiffUnit['change']) =>
    all.filter((u) => u.change !== without).map((u) => ({ ids: (s === 'from' ? u.fromIds : u.ids) ?? [idOf(u, s)], text: textOf(u, s) })).sort((a, b) => byNumber(a.ids[0]!, b.ids[0]!))
  const idsOf = (parts: ReturnType<typeof side>) => parts.flatMap((p) => p.ids).sort(byNumber)
  const from = side('from', 'inserted')
  const to = side('to', 'removed')
  const fromText = from.map((p) => p.text).join(' ')
  const toText = to.map((p) => p.text).join(' ')
  const { segments } = diffTokens(fromText, toText, { beyondCeiling: true })
  const earlier = host.change === 'inserted' ? others[0]! : host
  const later = host.change === 'removed' ? others[0]! : host
  return {
    ...later,
    fromArticleKey: earlier.fromArticleKey,
    ...(earlier.fromArticle ? { fromArticle: earlier.fromArticle } : {}),
    fromId: earlier.fromId ?? earlier.id,
    quotedHeading: later.quotedHeading ?? earlier.quotedHeading,
    change: 'changed',
    fromText,
    toText,
    segments,
    editorial: isEditorialChange(segments),
    ...(from.length > 1 ? { fromIds: idsOf(from) } : {}),
    ...(to.length > 1 ? { ids: idsOf(to) } : {}),
  }
}
