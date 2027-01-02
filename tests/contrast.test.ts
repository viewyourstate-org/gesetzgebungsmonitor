/**
 * Which colour may stand on which ground (`docs/decisions/ui.md`: 7:1 for
 * text, 3:1 for a mark that carries meaning).
 *
 * EVERY COLOUR TOKEN STANDS HERE, so a new one turns this test red until
 * someone has said what it is for and its contrast holds. `pnpm ci:a11y` asks
 * the same of the texts on every page as they are drawn. This test alone knows
 * the hovered grounds, which no page shows by itself, and the marks, and
 * answers in milliseconds.
 */
import { describe, expect, it } from 'vitest'
import { deadlineGroundClass } from '../app/utils/deadlines'
import { COLOUR_TOKENS, contrast, hovered, over, type Rgb, token } from './helpers/contrast'

const surface = token('surface')
const wash = (name: string, share: number): Rgb => over(token(name), share, surface)

/** What text stands on, by name; a pointer may be over the first three. */
const SHEETS: Record<string, Rgb> = { surface, page: token('page'), frame: token('frame') }
const UNDER_POINTER = Object.fromEntries(Object.entries(SHEETS).map(([name, rgb]) => [`${name}, hovered`, hovered(rgb)]))
const BLUE = { 'accent-wash': token('accent-wash'), 'accent-50': token('accent-50') }
const YELLOW = { 'mark-wash': token('mark-wash') }
const PILLS = {
  'diff-changed-wash': token('diff-changed-wash'),
  'diff-editorial-wash': token('diff-editorial-wash'),
  'status-good/15': wash('status-good', 0.15),
  'status-critical/18': wash('status-critical', 0.18),
}
const URGENT = { 'status-serious/30': wash('status-serious', 0.3), 'status-critical/30': wash('status-critical', 0.3) }

/** Text, and every ground it may stand on. */
const TEXT: Record<string, Record<string, Rgb>> = {
  ink: { ...SHEETS, ...UNDER_POINTER, ...BLUE, ...YELLOW, mark: token('mark'), ...PILLS, ...URGENT },
  'ink-secondary': { ...SHEETS, ...UNDER_POINTER, ...BLUE, ...YELLOW },
  'ink-muted': { ...SHEETS, ...UNDER_POINTER, ...BLUE, ...YELLOW },
  'accent-deep': { ...SHEETS, ...UNDER_POINTER, ...BLUE, ...YELLOW },
  link: { ...SHEETS, ...UNDER_POINTER, ...BLUE, ...YELLOW },
}

/** Marks that say something by themselves: the focus ring, a chart's segment, a diff's gutter. */
const MARKS: Record<string, Record<string, Rgb>> = {
  accent: { ...SHEETS, ...UNDER_POINTER, ...BLUE, ...YELLOW },
  // No row of a grey frame has a hover ground: it would stand at 2.8:1 there.
  'fill-mid': { ...SHEETS, 'surface, hovered': hovered(surface), 'page, hovered': hovered(token('page')) },
  'status-good': { surface },
  'status-critical': { ...SHEETS },
  'diff-changed': { surface },
}

/** What needs no contrast of its own, each with the reason. */
const NEITHER: Record<string, string> = {
  page: 'a ground',
  surface: 'a ground; the white word on a filled button is checked below',
  frame: 'a ground',
  'accent-wash': 'a ground',
  mark: 'a ground, never a text; as a dot it has an ink ring',
  'mark-wash': 'a ground',
  'diff-changed-wash': 'a ground',
  'diff-editorial-wash': 'a ground',
  hover: 'laid over a ground: the hovered grounds above',
  'hover-on-surface': 'the same, opaque',
  hairline: 'parts what a gap parts already',
  'hairline-on-frame': 'parts what a gap parts already',
  baseline: 'parts what a gap parts already; the edge of a field that its words name',
  'hover-edge': 'the edge of a field under the pointer, darker than at rest',
  'status-serious': 'only as the ground of a deadline that says its urgency in words',
  'diff-editorial': 'a gutter beside the pill that names the kind',
  ...Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((step) => [`accent-${step}`, 'a step of the scale Nuxt UI draws its controls from'])),
}

describe('the contrast of the colour tokens', () => {
  it('says of every token what it is for', () => {
    expect([...Object.keys(TEXT), ...Object.keys(MARKS), ...Object.keys(NEITHER)].sort()).toEqual([...COLOUR_TOKENS.keys()].sort())
  })

  it.each(Object.entries(TEXT))('reads %s at 7:1 on every ground it may stand on (WCAG 1.4.6)', (name, grounds) => {
    for (const [ground, rgb] of Object.entries(grounds)) expect(contrast(token(name), rgb), `${name} on ${ground}`).toBeGreaterThanOrEqual(7)
  })

  it('draws every text in ink on a deadline whose ground is too strong for the greys', () => {
    for (const tone of ['critical', 'serious', 'inactive'] as const) expect(deadlineGroundClass[tone], tone).toContain('full-ink')
  })

  it('reads white at 7:1 on a filled button, at rest and under the pointer', () => {
    for (const step of ['accent-700', 'accent-800']) expect(contrast(surface, token(step)), step).toBeGreaterThanOrEqual(7)
  })

  it.each(Object.entries(MARKS))('shows %s at 3:1 on every ground it may stand on (WCAG 1.4.11)', (name, grounds) => {
    for (const [ground, rgb] of Object.entries(grounds)) expect(contrast(token(name), rgb), `${name} on ${ground}`).toBeGreaterThanOrEqual(3)
  })
})
