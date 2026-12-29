/**
 * The pictures of shared links (`app/utils/shareImages.ts`), as SVG: the
 * site's mark and name, the headline, one line under it, and nothing else.
 *
 * NO DRAWING BESIDE THE WORDS (maintainer, 29.12.2026). The first version had
 * a sheet on the right with the stations and where one can take part. It was
 * too much for a preview: on a phone its names were too small to read, and
 * they took the headline's room.
 *
 * THE WORDS COME FROM THE PAGES' OWN MODULES, the colours from `theme.css`
 * and the § from `favicon.svg`. The picture before these was typed by hand
 * and went on saying what the homepage had stopped saying. When a word or a
 * colour changes, `tests/shareImages.test.ts` fails until `pnpm share:images`
 * has drawn the pictures again. Then look at them: SVG breaks no lines, so a
 * headline names its break and the line under it counts letters (`wrap`),
 * and a much longer one can run off the picture.
 *
 * ONE FACE, Source Serif, also for the small text, which the site sets in
 * the reader's system font: a picture carries its letters with it, and the
 * licence of an operating system's font does not cover that. The SIL OFL
 * of ours does.
 */
import { readFileSync } from 'node:fs'
import { HOME_DE } from '../../app/utils/home'
import { SHARE_HEADLINE_DE, SHARE_IMAGE_HEIGHT, SHARE_IMAGE_WIDTH, type ShareImageId } from '../../app/utils/shareImages'
import { SITE_NAME } from '../../shared/utils/siteName'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

const THEME = read('app/assets/css/theme.css')
function token(name: string): string {
  const value = THEME.match(new RegExp(`--color-${name}:\\s*(#[0-9a-f]{6});`))?.[1]
  if (!value) throw new Error(`theme.css has no --color-${name}`)
  return value
}
const COLOR = { page: token('page'), ink: token('ink'), secondary: token('ink-secondary'), mark: token('mark') }

/** The § on its tile, out of the favicon: a path, so no font is asked for it. */
const TILE = read('public/favicon.svg').replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

function fill(text: string, max: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && last.length + 1 + word.length <= max) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

/** Breaks between words: as few lines of at most `max` letters as it takes, and those of even length, so none ends on a word alone. */
function wrap(text: string, max: number): string[] {
  let lines = fill(text, max)
  for (let narrower = max - 1; narrower > 0; narrower--) {
    const even = fill(text, narrower)
    if (even.length > lines.length || even.some((l) => l.length > max)) break
    lines = even
  }
  return lines
}

/** A headline in its two lines, the second from this word on. */
function twoLines(text: string, second: string): [string, string] {
  const at = text.indexOf(` ${second}`)
  if (at < 0) throw new Error(`„${text}" has no „${second}" to break before`)
  return [text.slice(0, at), text.slice(at + 1)]
}

interface Style { size: number; leading: number; color: string }
/** One size and two lines for every headline, so it is read at a glance (maintainer); a longer title is shortened for its picture. */
const HEADLINE: Style = { size: 88, leading: 98, color: COLOR.ink }
const MORE: Style = { size: 40, leading: 52, color: COLOR.secondary }
/** Letters on a line of the small text. */
const MORE_LETTERS = 46

const LEFT = 72
/** The headline's first baseline: right under the name (maintainer). */
const TOP = 244
/** From the headline's last baseline to the first under it. */
const GAP = 72

/** Lines of text, the first on the baseline `y`. */
function text(lines: readonly string[], y: number, { size, leading, color }: Style): string {
  return lines
    .map((line, i) => `<text x="${LEFT}" y="${y + i * leading}" font-size="${size}" fill="${color}">${escape(line)}</text>`)
    .join('\n  ')
}

/** Per picture: the word its headline's second line opens with, and the line under it. */
const PICTURE: Record<ShareImageId, { second: string; more: string }> = {
  monitor: { second: 'mitreden', more: HOME_DE.h1.more },
  eu: { second: 'der', more: HOME_DE.tiles.eu },
  bund: { second: 'des', more: HOME_DE.tiles.bund },
  laender: { second: 'der', more: HOME_DE.tiles.laender },
  wege: { second: 'Gesetzgebung', more: 'Welche Stationen ein Gesetz durchläuft und wo Sie sich beteiligen können' },
  zahlen: { second: 'im', more: 'Gezählt für die laufende Gesetzgebungsperiode' },
  vision: { second: 'Gesetzgebung', more: 'Den Weg jedes Gesetzes verfolgen können, vom ersten Entwurf bis zum Gesetzblatt' },
}

export function shareSvg(id: ShareImageId): string {
  const more = wrap(PICTURE[id].more, MORE_LETTERS)
  const headline = twoLines(SHARE_HEADLINE_DE[id], PICTURE[id].second)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_IMAGE_WIDTH}" height="${SHARE_IMAGE_HEIGHT}" viewBox="0 0 ${SHARE_IMAGE_WIDTH} ${SHARE_IMAGE_HEIGHT}" font-family="'Source Serif 4', Georgia, serif" font-weight="600">
  <!-- Written by scripts/share/render.ts (pnpm share:images); edit scripts/share/template.ts. -->
  <rect width="${SHARE_IMAGE_WIDTH}" height="${SHARE_IMAGE_HEIGHT}" fill="${COLOR.page}"/>
  <rect width="${SHARE_IMAGE_WIDTH}" height="12" fill="${COLOR.mark}"/>
  <svg x="${LEFT}" y="64" width="64" height="64" viewBox="0 0 100 100">${TILE}</svg>
  <text x="${LEFT + 84}" y="109" font-size="40" fill="${COLOR.ink}">${escape(SITE_NAME)}</text>
  ${text(headline, TOP, HEADLINE)}
  ${text(more, TOP + (headline.length - 1) * HEADLINE.leading + GAP, MORE)}
</svg>
`
}
