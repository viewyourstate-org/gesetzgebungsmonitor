/**
 * The places an instruction of a Novelle names, read once for every pass of
 * the comparison that pairs two instructions by where they act (27.12.2026).
 *
 * PURE MODULE: relative imports only.
 *
 * „§ 2 Abs. 3, 4 Z 1 und § 12 Abs. 1" is § 2 Abs. 3, § 2 Abs. 4 Z 1 and
 * § 12 Abs. 1; „In § 6 Abs. 1 werden in Z 4 …" goes on inside § 6 Abs. 1; „Im
 * Schlussteil des § 14" and „In § 14 … im Schlussteil" are one place. Four
 * passes read that line, each with a grammar of its own until now, and what
 * one of them knew the others missed: „Ziffer 11" and „Z 11", „1. Satz" and
 * „erster Satz". The questions stay theirs, the reading is `readPlaces`:
 *
 *   `placesNamed`   every place in the line, those it strikes, and the rest;
 *   `exactPlaceOf`  the one place it is about, as a key, or none;
 *   `placePutIn`    the place it puts in, as the same key;
 *   `closePlaces`   that place as closely as the line names it, and what it puts in;
 *   `paragraphsOf`  the §§ it is about.
 *
 * No grammar of instructions: `kons/novao.ts` reads what an instruction does,
 * needs the quotation marks the Länder's comparison has dropped, and refuses
 * what it does not read whole. `lawtext/instructionAddress.ts` asks it for the
 * § whose name stands over a change.
 */
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'
import { articleNumberKey } from '../text/designation'

/** From the § down to a part that has no number of its own. */
const LEVELS = ['§', 'Abs', 'Z', 'lit', 'sublit', 'Satz', 'Teil'] as const
type LevelName = typeof LEVELS[number]
const LEVEL = Object.fromEntries(LEVELS.map((name, at) => [name, at])) as Record<LevelName, number>

/** A place by what stands at each level: `['§ 6', 'Abs 1', 'Z 4']`, with a gap where the line names nothing. */
export type Place = readonly (string | undefined)[]

const ORDINALS = ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte']
const ORDINAL = String.raw`(?:${ORDINALS.join('|')}|siebente|(?:vor)?letzte)[rsnm]?`
/** „erster", „1.", „siebenten": one number; „letzter" and „vorletzter" stay words. */
function ordinalOf(word: string): string {
  const plain = word.replace(/\.$/, '').replace(/[rsnm]$/, '').replace('siebente', 'siebte')
  const at = ORDINALS.indexOf(plain)
  return at < 0 ? plain : String(at + 1)
}

const NTH = String.raw`(?:${ORDINAL}|\d+\.)`
const OF_NTH = String.raw`(?:Satz(?:es)?|Halbsatz(?:es)?|Teilstrich)`
/** What joins two places, or the two of „dritter und vierter Satz". */
const JOIN = String.raw`\s*(?:,\s*(?:und|sowie)|,|und|sowie|bis)`

/**
 * One place by its sign, or a bare number or letter, which is one behind
 * another („Abs. 3, 4 und 5"). An Anlage without a number only where the line
 * opens with it: the word also stands in what an instruction swaps. „samt
 * Überschrift" goes with the § and is no place in it. The documents leave out
 * a blank or put one in: „Dem§ 19", „§ 24 f", „Abs. 1entfällt".
 */
const PLACE_RE = new RegExp([
  String.raw`(?<sign>§§?|An(?:lagen?|hang|hänge)|Abs(?:ätze[ns]?|atz(?:es)?|\.)?|Z(?:iffern?|\.)?|(?:sub)?lit\b\.?)\s*(?<number>(?<=§\s*)\d+\s[a-z](?![.)])|${PARAGRAPH_NUMBER}|(?<=lit\.?\s*)[a-z]{1,2}|(?<=An(?:lagen?|hang|hänge)\s+)(?:[IVX]+|[A-Z]))`,
  String.raw`(?<=^(?:In\s+(?:der\s+|de[mn]\s+)?|Die\s+|Der\s+|Im\s+)?)(?<annex>An(?:lage|hang))`,
  String.raw`(?<ordinal>${NTH})(?:\s+(?<of>${OF_NTH})|(?=(?:${JOIN}\s*${NTH})+\s+(?<ofAll>${OF_NTH})))`,
  String.raw`(?<!samt\s(?:der\s|ihrer\s)?)(?<part>(?:Paragraph(?:en)?)?[üÜ]berschrift|(?:Einleitungs|Schluss)(?:satz|teil)(?:e?s)?)`,
  String.raw`(?<bare>\d+[a-z]*|[a-z])`,
].map((form) => String.raw`(?:(?<![\p{L}\d./])|(?=§))${form}(?:(?![\p{L}\d/])|(?=entf|wird|werden|laute))`).join('|'), 'gu')
const JOINED_RE = new RegExp(String.raw`^${JOIN}\s*$`)
/** „Z 3 des Abs. 2", „die Überschrift zu § 13": what stands behind is where the one before is. */
const WITHIN_RE = /^\s+(?:des|der|zu|zum|zur|in|im)\s*$/
const QUOTED_RE = /„[^“”"]*[“”"]|"[^"]*"/g

/** Places that stand together in the line. */
interface Run {
  start: number
  end: number
  places: string[][]
  /** Whether the place that holds these came behind them, so that what follows refines all. */
  within: boolean
}

const blank = (text: string): string => ' '.repeat(text.length)
/** „(§ 21 Abs. 1 Z 3)" and „(= bisheriger § 60)" say where a word or a § stood, a quote what a law says: no place of the instruction. */
const withoutAsides = (line: string): string => line.replace(QUOTED_RE, blank).replace(/\([^()]*\)/g, blank)

function levelOf(sign: string): number {
  if (/^(?:§|An)/.test(sign)) return LEVEL['§']
  if (sign.startsWith('Abs')) return LEVEL.Abs
  if (sign.startsWith('Z')) return LEVEL.Z
  return sign.startsWith('sub') ? LEVEL.sublit : LEVEL.lit
}

/** What a match names, and at which level; a bare number is at the level of the one before it. */
function nameOf(groups: Record<string, string | undefined>, before: { level: number; annex: boolean }): { at: number; value: string } {
  const { sign, number, annex, ordinal, of = groups.ofAll, part, bare } = groups
  if (part) return { at: LEVEL.Teil, value: /berschrift/.test(part) ? 'Überschrift' : part.startsWith('Einleitung') ? 'Einleitung' : 'Schluss' }
  if (ordinal) return of!.startsWith('Satz') ? { at: LEVEL.Satz, value: `Satz ${ordinalOf(ordinal)}` } : { at: LEVEL.Teil, value: `${of!.replace(/es$/, '')} ${ordinalOf(ordinal)}` }
  if (annex) return { at: LEVEL['§'], value: 'Anlage' }
  const at = bare ? before.level : levelOf(sign!)
  if (at > LEVEL['§']) return { at, value: `${LEVELS[at]} ${bare ?? number}` }
  const isAnnex = bare ? before.annex : sign!.startsWith('An')
  const named = (bare ?? number)!.replace(/\s/g, '')
  return { at, value: isAnnex ? `Anlage ${articleNumberKey(named) ?? named}` : `§ ${named}` }
}

function readRuns(line: string): Run[] {
  const text = withoutAsides(line)
  const runs: Run[] = []
  let level = -1
  /** The last place in full, for what stands further on inside it. */
  let path: string[] = []
  for (const m of text.matchAll(PLACE_RE)) {
    const run = runs.at(-1)
    const between = text.slice(run?.end ?? 0, m.index)
    const joined = run !== undefined && JOINED_RE.test(between)
    if (m.groups!.bare && !joined) continue
    const { at, value } = nameOf(m.groups!, { level, annex: path[0]?.startsWith('Anlage') ?? false })
    const end = m.index + m[0].length
    if (run && at < level && WITHIN_RE.test(between) && run.places.every((place) => !place.slice(0, at + 1).some(Boolean))) {
      for (const place of run.places) place[at] = value
      Object.assign(run, { end, within: true })
    } else if (run && at > level && !between.trim()) {
      // „§ 2 Abs. 3": the § only says where the Absatz stands.
      for (const place of run.within ? run.places : [run.places.at(-1)!]) place[at] = value
      run.end = end
    } else {
      const inside = path.slice(0, at)
      const places = [...(joined && /\bbis\b/.test(between) ? numbersBetween(path[at], value) : []), value].map((v) => {
        const place = [...inside]
        place[at] = v
        return place
      })
      if (joined) Object.assign(run!, { end, places: [...run!.places, ...places] })
      else runs.push({ start: m.index, end, places, within: false })
    }
    path = [...runs.at(-1)!.places.at(-1)!]
    level = at
  }
  return runs
}

/** No instruction names more at once: a number the PDF glued on („Abs. 1 bis 20231231") would make a list the server's memory cannot hold. */
const MAX_BETWEEN = 1000
/** „Abs. 3 bis 6": Abs. 4 and 5. */
function numbersBetween(first: string | undefined, last: string): string[] {
  const [from, to] = [first, last].map((v) => /^(.*\s)(\d+)[a-z]*$/.exec(v ?? ''))
  if (!from || !to || from[1] !== to[1]) return []
  const length = Number(to[2]) - Number(from[2]) - 1
  return length > 0 && length <= MAX_BETWEEN ? Array.from({ length }, (_, i) => `${from[1]}${Number(from[2]) + 1 + i}`) : []
}

/** What an instruction puts in: „wird folgender § 24a eingefügt", „werden folgende Bestimmungen als §§ 24 und 25 eingefügt"; not „wird durch folgenden Abs. 2 ersetzt". */
const PUTS_IN_RE = /(?<!\bdurch\s)\bfolgende[rnms]?\s+(?:neue[rnms]?\s+)?(?:Bestimmung(?:en)?\s+als\s+)?$/
const BESIDE_RE = /(?:^|\s)(Nach|Vor)(?:\s+de[mrn])?\s*$/
/** „Nach der Anlage 1 wird die Anlage 2 angefügt." */
const PUTS_IN_ANNEX_RE = /^\s+(?:wird|werden)\s+(?:die\s+|der\s+)?$/
const STRIKES_BEFORE_RE = /\bentf(?:ällt|allen)\s+(?:(?:der|die|das)\s+)?$/
const STRIKES_BEHIND_RE = /^\s+entf(?:ällt|allen)\s*(?:[.;,]|und\b|$)/

interface Reading {
  text: string
  runs: (Run & { putIn: boolean })[]
}

function readPlaces(line: string): Reading {
  const text = withoutAsides(line)
  const runs = readRuns(line)
  return {
    text,
    runs: runs.map((run, i) => ({
      ...run,
      putIn: (PUTS_IN_RE.test(text.slice(0, run.start)) && !/^(?:Satz|Halbsatz|Teilstrich|Überschrift|Einleitung|Schluss)/.test(run.places[0]!.at(-1)!)) ||
        (i === 1 && BESIDE_RE.test(text.slice(0, runs[0]!.start)) && /^Anlage/.test(run.places[0]![0] ?? '') && PUTS_IN_ANNEX_RE.test(text.slice(runs[0]!.end, run.start))),
    })),
  }
}

/** The instruction itself, without the text it announces. */
export const instructionLine = (text: string): string => text.split(/:(?=\s|$)/)[0] ?? text

const inFull = (place: Place): string => place.filter(Boolean).join(' ')

export interface NamedPlaces {
  /** Each place in full: „§ 2 Abs 4 Z 1". */
  places: ReadonlySet<string>
  /** Those it strikes whole: „§§ 5 und 6 entfallen", „entfallen die Abs. 3 bis 9". */
  struck: ReadonlySet<string>
  /** The line without them, one gap for places that stand together. */
  rest: string
}

export function placesNamed(line: string): NamedPlaces {
  const { text, runs } = readPlaces(line)
  const struck = runs.filter((run) => STRIKES_BEFORE_RE.test(text.slice(0, run.start)) || STRIKES_BEHIND_RE.test(text.slice(run.end)))
  return {
    places: new Set(runs.flatMap((run) => run.places.map(inFull))),
    struck: new Set(struck.flatMap((run) => run.places.map(inFull))),
    rest: [...runs.map((run, i) => line.slice(runs[i - 1]?.end ?? 0, run.start)), line.slice(runs.at(-1)?.end ?? 0)].join(' '),
  }
}

/** Whether an instruction puts in a whole §, under a number of its own: „folgender § 24a", not „Dem § 5 wird folgender Abs. 3 angefügt". */
export const putsInParagraph = (text: string): boolean =>
  readPlaces(instructionLine(text)).runs.some((run) => run.putIn && run.places.some((place) => place[0]?.startsWith('§') && !place.slice(1).some(Boolean)))

/** The §§ an instruction is about: those it puts in, or else those it names. */
export function paragraphsOf(text: string): Set<string> {
  const { runs } = readPlaces(instructionLine(text))
  const paragraphs = (of: Reading['runs']) => of.flatMap((run) => run.places.map((place) => place[0] ?? '')).filter((root) => root.startsWith('§'))
  const putIn = paragraphs(runs.filter((run) => run.putIn))
  return new Set(putIn.length ? putIn : paragraphs(runs))
}

/** The § an instruction names first, as closely as an address is written in one: „§ 14 Abs. 8", „§ 5 Abs. 1 Z 2". */
function firstAddress(heading: string | null): Place | null {
  return readPlaces(heading ?? '').runs.find((run) => run.places[0]![0]?.startsWith('§'))?.places[0] ?? null
}

/** The number of the § an instruction names first, whole: „6.01a". */
export const paragraphAddressed = (heading: string | null): string | null => firstAddress(heading)?.[0]?.slice(2) ?? null

/**
 * The provision an instruction addresses first, as a key: its §, the Absatz
 * and the place right behind them, a Ziffer, a Litera or a Satz. „§ 22 Abs. 5 Z 1" and „… Z 2" are
 * two places, „vorletzter" and „letzter Satz" too; a Litera in a Ziffer is
 * left to the likeness of the two texts.
 */
export function addressOf(heading: string | null): string | null {
  const place = firstAddress(heading)
  return place && [place[0], place[LEVEL.Abs], place.slice(LEVEL.Z, LEVEL.Teil).find(Boolean)].filter(Boolean).join(' ')
}

const NEW_CONTENTS_RE = /\bfolgendes\s+Inhaltsverzeichnis\b/
/** Whether an instruction is about the Inhaltsverzeichnis, whatever § its entry names: „Im Inhaltsverzeichnis lautet der Eintrag zu § 5", „Nach dem Eintrag im Inhaltsverzeichnis zu § 157j", „Dem § 1 wird folgendes Inhaltsverzeichnis vorangestellt". */
export const isAboutContents = (heading: string | null): boolean => /^(?:\S+\s+){0,4}Inhaltsverzeichnis(?:ses)?\b/.test(heading ?? '') || NEW_CONTENTS_RE.test(instructionLine(heading ?? ''))
const CONTENTS_WHOLE_RE = /^Das Inhaltsverzeichnis (?:lautet|wird wie folgt geändert|wird durch folgendes Inhaltsverzeichnis ersetzt)\b/

/** The entry of the Inhaltsverzeichnis an instruction is about; the whole of it; or none that this reads. */
function contentsPlace(line: string): string | null {
  if (CONTENTS_WHOLE_RE.test(line) || NEW_CONTENTS_RE.test(line)) return 'Inhaltsverzeichnis'
  // The entries it names stand in quotes: „nach der Zeile „§ 71. Strafbestimmungen"".
  const { text, runs } = readPlaces(line.replace(/[„“”"]/g, ' '))
  const entry = runs.find((run) => run.places[0]![0])
  if (!entry) return null
  return `Inhaltsverzeichnis ${/\b(?:nach|vor)\b/i.test(text.slice(0, entry.start)) ? 'neben ' : ''}${entry.places.map(inFull).join(', ')}`
}

/** Between two places of one enumeration, each with its own preposition: „In § 365a Abs. 1 sowie in § 365b Abs. 1". */
const AND_IN_RE = new RegExp(String.raw`^${JOIN}\s+(?:(?:in|im|an|am|zu|zum|zur|de[rnms]|die|das)\s+)*$`)
/** „Die Anlagen A und B", „II bis IV": letters and Roman numbers behind the first are not read. */
const UNREAD_MEMBER_RE = new RegExp(String.raw`^${JOIN}\s+(?:[IVX]+|[A-Z])(?![\p{L}\d])`, 'u')
const readWhole = (text: string, runs: readonly Run[]): boolean => runs.every((run) => !UNREAD_MEMBER_RE.test(text.slice(run.end)))

/** What an instruction may open with and still be about the bare place behind it. */
const BARE_LEAD_RE = /^(?:(?:In|An)(?:\s+(?:de[rnm]|die|das))?|Im|Dem|Den|Der|Die|Das)?$/

/**
 * The one place of a law an instruction is about, as a key: „In § 13 Abs. 1 Z 2
 * wird …" and „§ 13 Abs. 1 Z 2 entfällt" have the same, „Nach § 13 wird …" and
 * „Die Überschrift zu § 13 lautet" each another.
 *
 * For `pairOtherTexts` in `lawDiff.ts`, which says of two instructions that
 * they stand at the same place with nothing else to bear it out. So the key
 * holds the whole address the instruction opens with, down to the Satz, and
 * every place of an enumeration (no key where one of them is not read);
 * whatever stands before it and is no bare preposition; and whether the
 * instruction puts something beside the place or changes the place itself.
 * A § alone is no close address: what the
 * instruction names further on in that § belongs to it, „In § 18 wird in der
 * Überschrift …" and „In § 18 entfällt Abs. 4" are two places. An instruction
 * whose place this does not read has none (null), and stays apart.
 *
 * `text`: the instruction's whole text, as a unit of the comparison carries it.
 */
export function exactPlaceOf(text: string | null): string | null {
  const line = instructionLine(text ?? '').trim()
  if (isAboutContents(line)) return contentsPlace(line)
  const { text: read, runs } = readPlaces(line)
  // As far as the enumeration it opens with goes.
  const apart = runs.findIndex((run, i) => i > 0 && !AND_IN_RE.test(read.slice(runs[i - 1]!.end, run.start)))
  const address = runs.slice(0, apart < 0 ? undefined : apart)
  const addressed = address.flatMap((run) => run.places)
  if (!addressed.length || !addressed.every((place) => place[0]) || !readWhole(read, address)) return null
  const lead = read.slice(0, address[0]!.start).trim()
  // „Nach § 27 werden folgende Bezeichnung und folgende Überschrift eingefügt": what stands behind is not in § 27.
  const beside = BESIDE_RE.exec(lead)
  if (beside) return `${beside[1]} ${keyOf(address)}`
  // „In § 44 wird der Ausdruck „§§ 40 bis 42" …": another § is what it swaps, and the Länder's comparison has dropped the quotes.
  const inner = addressed.length === 1 && addressed[0]!.length === 1 ? runs.slice(1).filter((run) => run.places[0]![0] === addressed[0]![0]) : []
  if (!readWhole(read, inner)) return null
  const place = keyOf(inner.length ? inner : address)
  return BARE_LEAD_RE.test(lead) ? place : `${lead.replace(/\s+/g, ' ')} ${place}`
}

/**
 * The place an instruction puts in under a number of its own, as the key of
 * `exactPlaceOf`: „Dem § 2 wird folgende Ziffer 11 angefügt" and „In § 2 Z 10
 * wird der Punkt … ersetzt und folgende Z 11 angefügt" are both about § 2 Z 11
 * (Burgenland LGBl. Nr. 5/2019), and so is „§ 2 Z 11 lautet". Not „folgender
 * letzter Satz", which has no number.
 */
export function placePutIn(text: string | null): string | null {
  const line = instructionLine(text ?? '')
  if (isAboutContents(line)) return null
  const { text: read, runs } = readPlaces(line)
  const putIn = runs.filter((run) => run.putIn && run.places.every((place) => place[0]))
  return putIn.length && readWhole(read, putIn) ? keyOf(putIn) : null
}

const keyOf = (runs: readonly Run[]): string => runs.flatMap((run) => run.places.map(inFull)).join(', ')

/** The divisions an instruction names, „1. Abschnitt des 2. Hauptstückes" and „2. Hauptstück … 1. Abschnitt" alike. */
const DIVISION_RE = /(?<![\p{L}\d])(\d+[a-z]?|[IVX]+)\.\s*(Unterabschnitt|Abschnitt|Hauptstück|Teil)/gu

/**
 * The place an instruction is about as closely as it names it, and beside it
 * what it puts in: „Nach § 2 wird folgender § 2a eingefügt" is at § 2 and at
 * § 2a. Of an instruction about no § and no Anlage, the Inhaltsverzeichnis or
 * the division; none where it names nothing of a law.
 */
export function closePlaces(text: string | null): Place[] {
  const line = instructionLine(text ?? '')
  if (isAboutContents(line)) return [['Inhaltsverzeichnis']]
  const { runs } = readPlaces(line)
  const address = runs.find((run) => run.places[0]![0] ?? run.places[0]![LEVEL.Abs])
  if (address) return [address.places[0]!, ...runs.filter((run) => run.putIn && run !== address).map((run) => run.places[0]!)]
  const divisions = [...line.matchAll(DIVISION_RE)].map((m) => `${m[2]} ${articleNumberKey(m[1]!) ?? m[1]}`)
  return divisions.length ? [[divisions.sort().join(' ')]] : []
}

/** Whether two places are in one §; one that leaves out its § is in any with the same Absatz. */
export const inOneParagraph = (a: Place, b: Place): boolean =>
  a[0] && b[0] ? a[0] === b[0] : a[LEVEL.Abs] !== undefined && a[LEVEL.Abs] === b[LEVEL.Abs]

/** Whether two places of one § agree as far as both name them: one of the two may be named less closely. */
export const placesAgree = (a: Place, b: Place): boolean =>
  a[0] !== undefined && a[0] === b[0] && LEVELS.every((_, at) => !a[at] || !b[at] || a[at] === b[at])
