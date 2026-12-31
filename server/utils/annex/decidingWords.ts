/**
 * The figures and the negations of a text that prints the law in force,
 * against the law in force: a year, an amount, a cited § or Absatz that
 * reads otherwise, a „nicht" or „kein" that is missing or added
 * (31.12.2026).
 *
 * PURE MODULE — relative imports only, so vitest runs it directly. Asked by
 * the Bund's annex gate (`verdict.ts`) and by the Länder's reader
 * (`laender/landTguService.ts`).
 *
 * WHY. Both hold the left column of a Textgegenüberstellung by the share of
 * its words that stand in the law in force, and let a small rest pass as a
 * misreading of the document (`PARAGRAPH_THRESHOLD`, `STANDS_IN_RIS`). The
 * Bund's share does not even count a word of two characters or see an order.
 * So one wrong year or one lost „nicht" passed without a word, and those are
 * the words that turn a provision round. The share stays as it is for every
 * other word; for these there is none (the maintainer, 31.12.2026).
 *
 * HOW. A word is held by its NEIGHBOURS, not by its place: the printed
 * column leaves passages out, breaks lines and orders tables otherwise, so
 * neither a count of words nor a walk through both texts in step can say
 * which figure belongs where. For every figure and negation the words
 * before and after it are looked up in the law in force:
 *  - found around another figure: that figure is what the law says;
 *  - found around „eine" where the column prints „keine": a negation differs;
 *  - found side by side with nothing between: the column has a word more;
 *  - and the other way round, a figure or negation of the law in force whose
 *    neighbours the column prints side by side: the column has one less.
 * Neighbours not found at all say nothing: the share judges that text.
 *
 * WHAT IS NO DIFFERENCE:
 *  - the designation of a unit („(1)", „2.", „3.1.", „a)"): RIS keeps it
 *    beside the text, so the column always has it more;
 *  - a figure more or less that the § prints as often as the law does: a
 *    table's cells in another order;
 *  - a figure more behind anything but a citation or another figure: a
 *    designation whose full stop the document or the reader lost.
 *
 * A wrong designation is therefore not seen, nor is a figure with another
 * mistake right beside it.
 */
import type { DecidingDifference } from '../../../shared/types'
import { withoutNotes } from './annexText'

const AFFIRMED: Readonly<Record<string, string>> = { kein: 'ein', keine: 'eine', keinen: 'einen', keiner: 'einer', keines: 'eines', keinem: 'einem' }
const NEGATED: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(AFFIRMED).map(([no, yes]) => [yes, no]))
const isFigure = (w: string): boolean => /\d/.test(w)
const isNegation = (w: string): boolean => w === 'nicht' || w in AFFIRMED

/** The words a citation puts before its figure; a figure behind one of them is no designation. */
const CITES = new Set(['abs', 'absatz', 'absätze', 'z', 'ziffer', 'ziffern', 'lit', 'nr', 'nummer', 'art', 'artikel', 'anlage', 'anlagen', 'anhang', 'teil', 'kapitel', 'abschnitt', 'satz', 'hauptstück'])
const JOINS = new Set(['und', 'oder', 'bis', 'sowie'])
/** Words that stand in every second sentence, and so say nothing about the place. */
const COMMON = new Set([...CITES, ...JOINS, 'bgbl', 'lgbl', 'des', 'der', 'die', 'das', 'dem', 'den', 'gemäss', 'nach', 'von', 'vom', 'zur', 'zum', 'für', 'idf', 'ivm'])
const saysSomething = (w: string): boolean => w.length >= 3 && !isFigure(w) && !COMMON.has(w)

/** A word with where it stands in the text, for the quotation; `unit` where it may be a designation. */
interface Word { w: string; from: number; to: number; unit: boolean }

/** „1 000" and „1.000" are one figure; an omission's dots are a word of their own, so that nothing is read across it; „Pensions-gesetz" is one word, parted at a line's end. */
const WORD_RE = /\d{1,3}(?:[. ]\d{3})+(?![\d.])|\.{2,}|…|[\p{L}\p{N}\u00ad]+(?:(?<=\p{Ll})-(?=\p{Ll})[\p{L}\p{N}\u00ad]+)*/gu
/** What makes a figure or a letter a unit's designation: „(1)", „(2 a)", „2.", „3.1.", „a)", with or without the space behind it. */
const UNIT_RE = /(?<![\p{L}\p{N}.,/§-])(?:\(\d+ ?[a-z]{0,2}\)|\d+(?:\.\d+)*[a-z]{0,2}\.(?!\d)|[a-z]{1,2}\))/gu

function wordsOf(text: string): Word[] {
  const units = [...text.matchAll(UNIT_RE)].map((m) => [m.index, m.index + m[0].length] as const)
  let u = 0
  return [...text.matchAll(WORD_RE)].map((m) => {
    const from = m.index
    while (u < units.length && units[u]![1] <= from) u++
    const unit = units[u]
    return {
      // „m²" is „m2" and the two μ are one (NFKC).
      w: m[0].normalize('NFKC').toLowerCase().replace(/\p{Cf}|-/gu, '').replace(/ß/g, 'ss')
        // A letter that slipped before a year („Richtlinie s2011/61") changes no figure.
        .replace(/^\p{L}(?=\d{3})/u, '').replace(/^(\d{1,3})((?:[. ]\d{3})+)$/, (all) => all.replace(/[. ]/g, '')),
      from,
      to: from + m[0].length,
      unit: unit !== undefined && unit[0] <= from,
    }
  })
}

/** The printed words, each possible designation kept only where the law in force has it at that place. */
function withoutUnits(words: readonly Word[], triples: ReadonlySet<string>): Word[] {
  const out: Word[] = []
  words.forEach((word, i) => {
    if (!word.unit) return out.push(word)
    const after = [words[i + 1]?.w, words.slice(i + 1).find((x) => !x.unit)?.w]
    if (after.some((n) => triples.has(`${out.at(-1)?.w} ${word.w} ${n}`))) out.push(word)
  })
  return out
}

function countOf(words: readonly Word[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const { w } of words) out.set(w, (out.get(w) ?? 0) + 1)
  return out
}

/** Where in a text a word stands, by itself, by the word before it and by the word after it. */
interface Places { at: Map<string, number[]>; behind: Map<string, number[]>; ahead: Map<string, number[]> }
function placesOf(words: readonly Word[]): Places {
  const at = new Map<string, number[]>()
  const behind = new Map<string, number[]>()
  const ahead = new Map<string, number[]>()
  const add = (map: Map<string, number[]>, key: string, i: number) => {
    const places = map.get(key)
    if (places) places.push(i)
    else map.set(key, [i])
  }
  words.forEach(({ w }, i) => {
    add(at, w, i)
    if (i > 0) add(behind, words[i - 1]!.w, i)
    if (i + 1 < words.length) add(ahead, words[i + 1]!.w, i)
  })
  return { at, behind, ahead }
}

const isOmission = (w: string | undefined): boolean => w !== undefined && /^(?:\.+|…)$/.test(w)

/** So many words have to agree on each side and on both together; so many on the one where the printed text ends or leaves something out on the other. */
const MIN_SIDE = 2
const MIN_BOTH = 7
const MIN_ALONE = 5
/** Further than this nothing is read. */
const MAX_SIDE = 8

interface Side { n: number; says: boolean; edge: boolean }

/**
 * How many words agree on one side of a place, from the one right beside
 * it on. That one has to be the same; further on one figure may differ, for
 * it is a difference of its own, and counts half. `edge`: the printed text
 * ends there or leaves something out, so no more could agree.
 */
function side(printed: readonly Word[], i: number, law: readonly Word[], j: number, step: 1 | -1): Side {
  let n = 0
  let says = false
  let differs = false
  for (; n < MAX_SIDE; n++) {
    const x = printed[i + n * step]?.w
    const y = law[j + n * step]?.w
    if (x === undefined || isOmission(x)) return { n: differs ? n - 0.5 : n, says, edge: true }
    if (y === undefined) break
    if (x !== y) {
      if (n === 0 || differs || !isFigure(x) || !isFigure(y)) break
      differs = true
    }
    says ||= saysSomething(x)
  }
  return { n: differs ? n - 0.5 : n, says, edge: false }
}

/** How many words agree around a place of both texts — before `i` and from `i2` on, before `j` and from `j2` on — and 0 where it is not the same place. */
function agreement(printed: readonly Word[], i: number, i2: number, law: readonly Word[], j: number, j2: number): number {
  const before = side(printed, i - 1, law, j - 1, -1)
  const after = side(printed, i2, law, j2, 1)
  const n = before.n + after.n
  const enough =
    (Math.min(before.n, after.n) >= MIN_SIDE && n >= MIN_BOTH) ||
    (before.edge && after.n >= MIN_ALONE) ||
    (after.edge && before.n >= MIN_ALONE)
  return enough && (before.says || after.says) ? n : 0
}

/**
 * The words of a text from two before a place to it, or one past it, as
 * printed, a citation from its start („gemäß § 36 Abs. 4", not „36 Abs. 4").
 */
function quote(text: string, words: readonly Word[], at: number, past = false): string {
  let first = Math.max(0, at - 2)
  while (first > 0 && at - first < 8 && (isFigure(words[first]!.w) || CITES.has(words[first]!.w))) first--
  const from = words[first]!.from
  const to = past && at + 1 < words.length ? words[at + 1]!.to : endOf(text, words[at]!)
  return text.slice(from, to).replace(/\s+/g, ' ').trim()
}

/** Where a word ends in the text, a figure with its fraction and its percent sign. */
const endOf = (text: string, { w, to }: Word): number => to + (isFigure(w) ? /^(?:[.,/]\d+)*(?:\s?%)?/.exec(text.slice(to))![0].length : 0)
/** The figure or negation itself, as the text writes it. */
const written = (text: string, word: Word): string => text.slice(word.from, endOf(text, word))

/**
 * Every figure and negation the rows print otherwise than the law in force
 * (`standing`): the left column of one §, row by row, each difference once.
 */
export function decidingDifferences(rows: readonly string[], standing: string): DecidingDifference[] {
  const lawText = withoutNotes(standing)
  const law = wordsOf(lawText)
  const triples = new Set<string>()
  for (let j = 1; j + 1 < law.length; j++) triples.add(`${law[j - 1]!.w} ${law[j]!.w} ${law[j + 1]!.w}`)
  const inLaw = placesOf(law)
  const printed = rows.map((row) => withoutNotes(row).trim()).map((text) => {
    const words = withoutUnits(wordsOf(text), triples)
    return { text, words, places: placesOf(words) }
  })
  const all = printed.flatMap((p) => p.words)
  const printedCount = countOf(all)
  const lawCount = countOf(law)
  // Counts say something about order only where the column leaves nothing out.
  const whole = !all.some(({ w }) => isOmission(w))
  const more = (w: string) => !whole || (printedCount.get(w) ?? 0) > (lawCount.get(w) ?? 0)
  const fewer = (w: string) => (printedCount.get(w) ?? 0) < (lawCount.get(w) ?? 0)
  const found = new Map<string, DecidingDifference>()
  const add = (d: DecidingDifference) => found.set(`${d.printed}\n${d.standing}`, d)
  const notPrinted = [...law.keys()].filter((j) => {
    const { w } = law[j]!
    if (j === 0 || !(isFigure(w) ? fewer(w) : isNegation(w))) return false
    return !printed.some(({ words, places }) => (places.at.get(w) ?? []).some((i) => agreement(words, i, i + 1, law, j, j + 1)))
  })
  for (const { text, words, places } of printed) {
    words.forEach(({ w }, i) => {
      if (isOmission(w)) return
      const figure = isFigure(w)
      // Every place of the law whose neighbour is this one's; only a deciding word is asked further.
      if (!figure && !isNegation(w) && !(w in NEGATED)) return
      const before = isOmission(words[i - 1]?.w) ? undefined : words[i - 1]?.w
      const after = isOmission(words[i + 1]?.w) ? undefined : words[i + 1]?.w
      const near = (before !== undefined ? inLaw.behind.get(before) : after !== undefined ? inLaw.ahead.get(after) : undefined) ?? []
      const alike = near.map((j) => ({ j, n: agreement(words, i, i + 1, law, j, j + 1) })).filter((p) => p.n)
      if (alike.some(({ j }) => law[j]!.w === w)) return
      const [other] = alike.filter(({ j }) => (figure ? isFigure(law[j]!.w) : AFFIRMED[law[j]!.w] === w || AFFIRMED[w] === law[j]!.w)).sort((a, b) => b.n - a.n)
      if (other) {
        // The printed figure at another place of the law that agrees longer on one side: a table's cells in another order.
        const l = side(words, i - 1, law, other.j - 1, -1).n
        const r = side(words, i + 1, law, other.j + 1, 1).n
        const elsewhere = figure && (inLaw.at.get(w) ?? []).some((j) => side(words, i - 1, law, j - 1, -1).n > l || side(words, i + 1, law, j + 1, 1).n > r)
        if (!elsewhere) add({ word: written(lawText, law[other.j]!), printed: quote(text, words, i), standing: quote(lawText, law, other.j) })
        return
      }
      if (!figure && !isNegation(w)) return
      // A word more: its neighbours stand side by side in the law.
      const cited = before !== undefined && (CITES.has(before) || isFigure(before) || (JOINS.has(before) && isFigure(words[i - 2]?.w ?? '')))
      if (figure && !(cited && more(w))) return
      // `near` stands behind the word before; found by the word after alone (a row's first word), it stands one place too early.
      const gap = before !== undefined ? 0 : 1
      if (near.some((j) => agreement(words, i, i + 1, law, j + gap, j + gap))) add({ word: written(text, words[i]!), printed: quote(text, words, i, true), standing: null })
    })
    // A word less: a figure or negation of the law that no row has at its place, and whose neighbours this one prints side by side, as the law does nowhere else.
    for (const j of notPrinted) {
      const { w, from } = law[j]!
      const before = law[j - 1]!.w
      const joined = (places.behind.get(before) ?? []).some((i) => !isOmission(words[i]!.w) && agreement(words, i, i, law, j, j + 1))
      // … or the last of a sentence: „… erstrecken sich." for „… erstrecken sich nicht." A row that breaks off („…, wenn") goes on in the next one, or in one left out.
      const last = !isFigure(w) && /[.;]$/.test(text) && /\p{Ll}/u.test(lawText[from]!) && words.at(-1)?.w === before && agreement(words, words.length, words.length, law, j, j + 1)
      // … or the first: „Anspruch besteht nur …" for „Kein Anspruch besteht nur …". A row that opens inside a sentence of the law says nothing about the word before it.
      const first = !isFigure(w) && words[0]?.w === law[j + 1]?.w && /[.;:]/.test(lawText.slice(law[j - 1]!.to, from)) && agreement(words, 0, 0, law, j, j + 1)
      if (!joined && !last && !first) continue
      if ((inLaw.behind.get(before) ?? []).some((k) => k !== j && agreement(law, k, k, law, j, j + 1))) continue
      add({ word: written(lawText, law[j]!), printed: null, standing: quote(lawText, law, j, true) })
    }
  }
  return [...found.values()]
}
