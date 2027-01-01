/** The colour tokens of `theme.css` and their contrast, computed as WCAG 2.2 defines it. */
import { readFileSync } from 'node:fs'

const theme = readFileSync(new URL('../../app/assets/css/theme.css', import.meta.url), 'utf8')

export type Rgb = readonly [number, number, number]

/** Every `--color-…` token with its value as written. */
export const COLOUR_TOKENS: ReadonlyMap<string, string> = new Map([...theme.matchAll(/^ {2}--color-([\w-]+): ([^;]+);/gm)].map((m) => [m[1]!, m[2]!]))

/** A token's colour; an alias is followed, a mixed one (`color-mix`) has none of its own. */
export function token(name: string): Rgb {
  const value = COLOUR_TOKENS.get(name)
  const alias = /^var\(--color-([\w-]+)\)$/.exec(value ?? '')?.[1]
  if (alias) return token(alias)
  const hex = /^#([0-9a-f]{6})$/.exec(value ?? '')?.[1]
  if (!hex) throw new Error(`no hex token --color-${name}`)
  return [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb
}

/** `top` laid over `ground` with this share of opacity. */
export const over = (top: Rgb, share: number, ground: Rgb): Rgb => top.map((c, i) => c * share + ground[i]! * (1 - share)) as unknown as Rgb

/** A ground under the pointer: the share of ink `--color-hover` lays over it. */
export const hovered = (ground: Rgb): Rgb => over(token('ink'), Number(/ink\) (\d+)%, transparent/.exec(COLOUR_TOKENS.get('hover')!)![1]) / 100, ground)

function luminance(c: Rgb): number {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as unknown as Rgb
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}
