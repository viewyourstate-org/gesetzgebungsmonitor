/**
 * The places an instruction of a Novelle names, each in full (27.12.2026):
 * „§ 2 Abs. 3, 4 Z 1 und § 12 Abs. 1" is § 2 Abs. 3, § 2 Abs. 4 Z 1 and
 * § 12 Abs. 1, and „In § 6 Abs. 1 werden in Z 4 …" names § 6 Abs. 1 Z 4.
 *
 * PURE MODULE, and no grammar of instructions: `kons/novao.ts` reads what an
 * instruction does, needs the quotation marks the Länder's comparison has
 * dropped, and refuses what it does not read whole. This one only asks which
 * places stand in a line, for two lines that say the same of them
 * (`splitInstructions.ts`).
 */
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'

const LEVELS = ['§', 'Abs', 'Z', 'lit', 'Satz'] as const
type Level = number

const SENTENCES = 'erst|zweit|dritt|viert|fünft|sechst|siebent|acht|neunt|zehnt|vorletzt|letzt'
/** A place by its sign, or a bare number or letter, which is one behind another („Abs. 3, 4 und 5"). */
const PLACE_RE = new RegExp([
  String.raw`(?<sign>§§?|Anlagen?|Abs\.|Z|lit\.)\s*(?<named>${PARAGRAPH_NUMBER}|(?<=lit\.\s*)[a-z]{1,2}|(?<=Anlagen?\s+)[A-Z])`,
  String.raw`(?<sentence>${SENTENCES})(?:e|en|er|es)\s+Satz`,
  String.raw`(?<bare>\d+[a-z]*|[a-z])`,
].map((form) => String.raw`(?<![\p{L}\d./])${form}(?![\p{L}\d/])`).join('|'), 'gu')
const JOINED_RE = /^\s*(?:,|und|sowie|bis|,\s*(?:und|sowie))\s*$/

export interface NamedPlaces {
  /** Each place in full: „§ 2 Abs 4 Z 1". */
  places: ReadonlySet<string>
  /** Those it strikes whole: „§§ 5 und 6 entfallen", „entfallen die Abs. 3 bis 9". */
  struck: ReadonlySet<string>
  /** The line without them, one gap for places that stand together. */
  rest: string
}

const levelOf = (sign: string): Level => (/^(?:§|Anlage)/.test(sign) ? 0 : LEVELS.indexOf(sign.replace('.', '') as typeof LEVELS[number]))

/** „(§ 21 Abs. 1 Z 3)" quoted in a line is where a word stands, and the next „im zweiten Satz" is not in § 21. */
const withoutBrackets = (line: string): string => line.replace(/\([^()]*\)/g, (brackets) => ' '.repeat(brackets.length))

export function placesNamed(line: string): NamedPlaces {
  const text = withoutBrackets(line)
  // Places that stand together, „Abs. 3 bis 9", each run with where it stands.
  const runs: { start: number; end: number; places: string[] }[] = []
  const path: string[] = []
  let level: Level = -1
  let root = '§'
  for (const m of text.matchAll(PLACE_RE)) {
    const { sign, named, sentence, bare } = m.groups!
    const run = runs.at(-1)
    const between = text.slice(run?.end ?? 0, m.index)
    const joined = run !== undefined && JOINED_RE.test(between)
    if (bare && !joined) continue
    const at = bare ? level : sentence ? LEVELS.indexOf('Satz') : levelOf(sign!)
    if (!bare && at === 0) root = sign!.startsWith('§') ? '§' : 'Anlage'
    const number = bare ?? named ?? sentence!
    const value = (n: string) => `${at === 0 ? root : LEVELS[at]} ${n}`
    const from = Number(/\d+$/.exec(path[at] ?? '')?.[0])
    path.length = Math.min(path.length, at)
    const inFull = (n: string) => [...path, value(n)].filter(Boolean).join(' ')
    const places: string[] = []
    if (joined && /\bbis\b/.test(between)) for (let n = from + 1; n < Number(number); n++) places.push(inFull(String(n)))
    places.push(inFull(number))
    path[at] = value(number)
    // „§ 2 Abs. 3": the § only says where the Absatz stands.
    const finer = run !== undefined && at > level && !between.trim()
    if (finer) run.places.pop()
    const end = m.index + m[0].length
    if (finer || joined) Object.assign(run!, { end, places: [...run!.places, ...places] })
    else runs.push({ start: m.index, end, places })
    level = at
  }
  const struck = runs.filter((run) => /\bentf(?:ällt|allen)\s+(?:(?:der|die|das)\s+)?$/.test(text.slice(0, run.start)) || /^\s+entf(?:ällt|allen)\s*(?:[.;,]|und\b|$)/.test(text.slice(run.end)))
  return {
    places: new Set(runs.flatMap((run) => run.places)),
    struck: new Set(struck.flatMap((run) => run.places)),
    rest: [...runs.map((run, i) => line.slice(runs[i - 1]?.end ?? 0, run.start)), line.slice(runs.at(-1)?.end ?? 0)].join(' '),
  }
}
