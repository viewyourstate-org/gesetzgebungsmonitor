/**
 * Breaks a text into the lines of a picture (`picture.ts`).
 *
 * Pure module.
 */
import type { Face } from './face'

export interface Space { size: number; width: number; lines: number }

/**
 * Where a word too long for a line may be broken, beside its own hyphens:
 * after the -s- that joins on to -ung, -heit, -keit, -schaft, -ion and -tät,
 * which in German is where one noun ends and the next begins
 * („Informationsfreiheits-anpassungs-gesetz"), and before the nouns the name
 * of a law most often ends in. Tried on 5,899 titles of the Bund, the RIS
 * and the Länder (29.12.2026): 13 could not be set.
 */
const SEAM = /(?<=(?:ung|heit|keit|schaft|ion|tät)s)(?=\p{L}{4})|(?=gesetz|verordnung|(?<!ver)ordnung|statistik|datenbank)/iu

/** What a cut text does not end on before its „…": a comma, a semicolon, a dash between two spaces. */
const LOOSE_END = /(?:[\s,;:]|\s[–—-])+$/

const NO_BREAK_SPACE = '\u00A0'

/** Inside „(EU) 2016/679", „(EG) Nr. 663/2009", „BGBl. I Nr. 44/2025" and „des Landes Salzburg": a number and a name stay on one line. */
const TOGETHER = /(?<=\((?:EU|EG|EWG|Euratom)\)|\bNr\.|\b[BL]GBl\.(?: I+)?) (?=Nr\.|\d|I+ Nr\.)|(?<=\bdes) (?=Landes \p{Lu}|Bundes(?![\p{L}-]))|(?<=\bdes Landes) (?=\p{Lu})/gu

/** A quotation mark of any kind at the start of a word, and any other one. The apostrophe is none. */
const OPENING_MARK = /(?<=^|[\s(])["„“”»«]/g
const MARK = /["„“”»«]/g

/** The text in quotation marks, its own ones made single. */
const inMarks = (text: string) => `„${text.replace(OPENING_MARK, '‚').replace(MARK, '‘')}“`

/** Ends a part of a word broken where it has no hyphen of its own: shown as one at a line's end, and nowhere else. */
const SOFT_HYPHEN = '\u00AD'
const shown = (line: string) => line.replace(SOFT_HYPHEN, '-')

/** The word in the parts it may be broken into, or null where a line cannot hold one of them. A word that fits stays whole. */
function partsOf(word: string, fits: (line: string) => boolean): string[] | null {
  if (fits(word)) return [word]
  const parts = (word.match(/[^/–-]*[/–-]|[^/–-]+$/g) ?? [])
    .flatMap((part) => (fits(part) ? [part] : part.split(SEAM).map((p, i, all) => (i < all.length - 1 ? p + SOFT_HYPHEN : p))))
  return parts.every(fits) ? parts : null
}

/** As much on every line as fits. */
function fill(words: readonly (readonly string[])[], fits: (line: string) => boolean): string[] {
  const lines: string[] = []
  for (const parts of words) {
    parts.forEach((part, i) => {
      const last = lines.at(-1)
      const joined = last !== undefined && (i === 0 ? `${last} ${part}` : last.replace(SOFT_HYPHEN, '') + part)
      if (joined && fits(joined)) lines[lines.length - 1] = joined
      else lines.push(part)
    })
  }
  return lines
}

/** As few lines as it takes, and those of even length, so none ends on a word alone. Null where a word does not fit. */
function evenLines(text: string, { size, width }: Space, face: Face): string[] | null {
  const within = (max: number) => (line: string) => face.width(shown(line), size) <= max
  const words: string[][] = []
  for (const word of text.split(' ')) {
    const parts = partsOf(word, within(width))
    if (!parts) return null
    words.push(parts)
  }
  let lines = fill(words, within(width))
  for (let narrower = width - 10; narrower > 0; narrower -= 10) {
    const even = fill(words, within(narrower))
    if (even.length > lines.length || !even.every(within(narrower))) break
    lines = even
  }
  return lines.map(shown)
}

/**
 * The text in at most `lines` lines. A longer one ends after a whole word and
 * on „…". Null where it cannot be set: a letter the font does not have, or a
 * word no line holds. `quoted` sets it in quotation marks, closed also where
 * it is cut.
 */
export function setInLines(text: string, space: Space, face: Face, { quoted = false } = {}): string[] | null {
  const marked = quoted ? inMarks : (t: string) => t
  // A spaced dash stays with the word before it, as on the page (`keepDashWithPrecedingWord`).
  const clean = text.normalize('NFC').trim().replace(/\s+/g, ' ').replace(/ ([–—-]) /g, `${NO_BREAK_SPACE}$1 `).replace(TOGETHER, NO_BREAK_SPACE)
  if (!clean || !face.covers(marked(clean))) return null
  const whole = evenLines(marked(clean), space, face)
  if (!whole || whole.length <= space.lines) return whole
  const words = clean.split(' ')
  for (let kept = words.length - 1; kept > 0; kept--) {
    const cut = evenLines(marked(`${words.slice(0, kept).join(' ').replace(LOOSE_END, '')}${NO_BREAK_SPACE}…`), space, face)
    if (cut && cut.length <= space.lines) return cut
  }
  return null
}
