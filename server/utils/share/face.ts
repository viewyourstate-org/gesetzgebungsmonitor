/**
 * How wide a text stands in a TrueType font: the character map (`cmap`,
 * format 4) and the advance widths (`hmtx`), read from the font file.
 *
 * SVG breaks no lines, so whoever draws a title has to know where one ends.
 * Counting letters does not say it: „Mm" is four times as wide as „il", and
 * a title is broken at a line's last pixel. Kerning and ligatures are left
 * out; they make a line a little shorter than what is measured here.
 *
 * Pure module.
 */
export interface Face {
  /** Whether the font has a glyph for every character. */
  covers: (text: string) => boolean
  /** The width of a line, in the unit of `size`. */
  width: (text: string, size: number) => number
}

/** The character map of the common letters, as ranges of codes. */
const CMAP_FORMAT = 4

export function readFace(font: Buffer): Face {
  const tables = new Map<string, number>()
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const record = 12 + i * 16
    tables.set(font.toString('latin1', record, record + 4), font.readUInt32BE(record + 8))
  }
  const table = (name: string): number => {
    const at = tables.get(name)
    if (at === undefined) throw new Error(`The font has no table „${name}"`)
    return at
  }

  const unitsPerEm = font.readUInt16BE(table('head') + 18)
  const advances = font.readUInt16BE(table('hhea') + 34)
  const hmtx = table('hmtx')
  /** Glyphs beyond the last entry share its width. */
  const advanceOf = (glyph: number) => font.readUInt16BE(hmtx + 4 * Math.min(glyph, advances - 1)) / unitsPerEm

  const cmap = table('cmap')
  const map = Array.from({ length: font.readUInt16BE(cmap + 2) }, (_, i) => cmap + font.readUInt32BE(cmap + 8 + i * 8))
    .find((at) => font.readUInt16BE(at) === CMAP_FORMAT)
  if (map === undefined) throw new Error(`The font has no character map of format ${CMAP_FORMAT}`)

  /** The width of each character the font has, at size 1. */
  const widths = new Map<string, number>()
  const doubled = font.readUInt16BE(map + 6)
  const [ends, starts] = [map + 14, map + 16 + doubled]
  const [deltas, offsets] = [starts + doubled, starts + 2 * doubled]
  for (let i = 0; i < doubled; i += 2) {
    const offset = font.readUInt16BE(offsets + i)
    const start = font.readUInt16BE(starts + i)
    for (let code = start; code <= font.readUInt16BE(ends + i) && code < 0xffff; code++) {
      const listed = offset ? font.readUInt16BE(offsets + i + offset + (code - start) * 2) : code
      const glyph = offset && !listed ? 0 : (listed + font.readUInt16BE(deltas + i)) & 0xffff
      if (glyph) widths.set(String.fromCharCode(code), advanceOf(glyph))
    }
  }

  return {
    covers: (text) => [...text].every((char) => widths.has(char)),
    width: (text, size) => [...text].reduce((sum, char) => sum + (widths.get(char) ?? 0), 0) * size,
  }
}
