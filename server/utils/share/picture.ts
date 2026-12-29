/**
 * The picture of a shared link as SVG: a headline, the lines under it, and at
 * the foot the site's sign with its claim and name, the same on every picture
 * (maintainer, 29.12.2026: what a link is about comes first). The pages' pictures
 * (`scripts/share/template.ts`) and those of the single drafts, laws and
 * petitions (`detailPicture.ts`) are both this.
 *
 * NO DRAWING BESIDE THE WORDS (maintainer, 29.12.2026). The first version had
 * a sheet on the right with the stations and where one can take part. It was
 * too much for a preview: on a phone its names were too small to read, and
 * they took the headline's room.
 *
 * ONE FACE, Source Serif, also for the small text, which the site sets in
 * the reader's system font: a picture carries its letters with it, and the
 * licence of an operating system's font does not cover that. The SIL OFL
 * of ours does.
 *
 * The colours are those of `theme.css` and the § that of `favicon.svg`,
 * copied because the server has neither file; `tests/shareImages.test.ts`
 * holds them against both.
 *
 * Pure module.
 */
import { SHARE_IMAGE_HEIGHT, SHARE_IMAGE_WIDTH } from '../../../shared/utils/shareImages'
import { SITE_NAME } from '../../../shared/utils/siteName'
import type { Space } from './lines'

export const PICTURE_COLOR = { page: '#f5f4ef', ink: '#14120d', 'ink-secondary': '#4a4945', mark: '#ffd84d' } as const

/** The § on its tile: a path, so no font is asked for it. */
export const PICTURE_TILE = '<rect width="100" height="100" rx="20" fill="#ffd84d"/><path fill="#0b0b0b" d="M48.8 83Q44.4 83 41.1 81.7Q37.8 80.5 35.9 78.3Q34.1 76.1 33.7 73.5Q34.3 71.6 35.4 70.8Q36.6 70 38.2 70Q40.3 70 41.9 71.2Q43.4 72.4 44.4 75.4L46.1 80.5L43.2 78.7Q44.1 78.9 45.4 79Q46.6 79.2 48.3 79.2Q52.6 79.2 54.6 77.4Q56.7 75.6 56.7 72.6Q56.7 70.7 55.7 69.2Q54.8 67.8 52.7 66.4Q50.5 65.1 46.9 63.7Q42.5 61.9 39.3 60Q36.1 58.2 34.3 55.7Q32.5 53.2 32.5 49.6Q32.5 46.8 33.6 44.6Q34.8 42.5 37 41Q39.1 39.6 41.9 38.7L42.1 36.8L44.2 39.6Q42.2 40.4 41.1 42.2Q40 44 40 46.6Q40 48.4 40.8 49.8Q41.7 51.3 43.9 52.7Q46 54.1 50 55.6Q51.6 56.2 53 56.9Q54.3 57.5 55.5 58.1Q56.7 58.7 57.9 59.3L58.2 59.8Q61.3 61.8 62.9 64.3Q64.6 66.9 64.6 70.5Q64.6 74.3 62.7 77.1Q60.8 79.9 57.3 81.5Q53.7 83 48.8 83ZM51 17Q55.4 17 58.6 18.2Q61.8 19.4 63.8 21.6Q65.7 23.8 66 26.5Q65.3 28.3 64.3 29.2Q63.2 30 61.5 30Q59.4 30 57.9 28.8Q56.3 27.5 55.4 24.5L53.6 19.4L56.7 21.3Q55.7 21.1 54.4 20.9Q53.1 20.8 51.5 20.8Q47.3 20.8 45.3 22.4Q43.3 24.1 43.3 26.6Q43.3 28.5 44.3 29.9Q45.3 31.2 47.4 32.4Q49.5 33.6 53.2 35.2Q57.7 37.1 61 39Q64.2 40.8 65.9 43.3Q67.5 45.8 67.5 49.4Q67.5 52.2 66.3 54.3Q65.1 56.4 63 57.8Q60.8 59.2 58 60.1L57.8 61.8L55.8 59.2Q57.7 58.3 58.8 56.6Q60 54.8 60 52.2Q60 50.4 59.1 48.9Q58.2 47.4 56.1 46.1Q53.9 44.7 50 43.2Q48.3 42.5 46.9 41.9Q45.5 41.3 44.3 40.7Q43.1 40 41.9 39.4L41.6 38.9Q38.4 36.9 36.9 34.6Q35.4 32.2 35.4 28.9Q35.4 25.4 37.3 22.7Q39.2 20 42.6 18.5Q46.1 17 51 17Z"/>'

export const PICTURE_FONT = 'Source Serif 4'

const LEFT = 72
const WIDTH = SHARE_IMAGE_WIDTH - 2 * LEFT

export interface TextStyle extends Space { leading: number }
/** One size for every page's headline and one for every single item's (maintainer). Its title is not ours to shorten, so it gets a smaller one and a third line. */
export const PAGE_HEADLINE: TextStyle = { size: 88, leading: 98, width: WIDTH, lines: 2 }
export const DETAIL_HEADLINE: TextStyle = { size: 64, leading: 74, width: WIDTH, lines: 3 }
/** Three lines for what an EU act is about, which stands under its number. A phone shows the picture at a quarter of its width, so it is no smaller than this. */
export const LINE_BELOW: TextStyle = { size: 48, leading: 58, width: WIDTH, lines: 3 }

/** Where the headline's capitals begin. */
const TOP = 76
/** The height of the face's capitals, as a share of its size. */
const CAPITALS = 0.67
/** From the headline's last baseline to the first under it. */
const GAP = 78

/** What the monitor is for, in German the header's „view your state – state your view". It stands beside the name and not under the headline: at a law that is made, nobody has a say any more. */
export const CLAIM_DE = 'Mitreden und nachverfolgen'
/** The sign at the foot; no line of the text above reaches it. */
export const FOOT = { top: 486, tile: 88 } as const
const BESIDE_TILE = LEFT + FOOT.tile + 24

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

/** Lines of text, the first on the baseline `y`. */
function block(lines: readonly string[], y: number, { size, leading }: TextStyle, color: string): string {
  return lines
    .map((line, i) => `<text x="${LEFT}" y="${y + i * leading}" font-size="${size}" fill="${color}">${escape(line)}</text>`)
    .join('\n  ')
}

export function pictureSvg(headline: readonly string[], style: TextStyle, below: readonly string[]): string {
  const first = TOP + Math.round(CAPITALS * style.size)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_IMAGE_WIDTH}" height="${SHARE_IMAGE_HEIGHT}" viewBox="0 0 ${SHARE_IMAGE_WIDTH} ${SHARE_IMAGE_HEIGHT}" font-family="'${PICTURE_FONT}', Georgia, serif" font-weight="600">
  <rect width="${SHARE_IMAGE_WIDTH}" height="${SHARE_IMAGE_HEIGHT}" fill="${PICTURE_COLOR.page}"/>
  <rect width="${SHARE_IMAGE_WIDTH}" height="12" fill="${PICTURE_COLOR.mark}"/>
  ${block(headline, first, style, PICTURE_COLOR.ink)}
  ${block(below, first + (headline.length - 1) * style.leading + GAP, LINE_BELOW, PICTURE_COLOR['ink-secondary'])}
  <svg x="${LEFT}" y="${FOOT.top}" width="${FOOT.tile}" height="${FOOT.tile}" viewBox="0 0 100 100">${PICTURE_TILE}</svg>
  <text x="${BESIDE_TILE}" y="${FOOT.top + 34}" font-size="34" fill="${PICTURE_COLOR['ink-secondary']}">${escape(CLAIM_DE)}</text>
  <text x="${BESIDE_TILE}" y="${FOOT.top + 80}" font-size="44" fill="${PICTURE_COLOR.ink}">${escape(SITE_NAME)}</text>
</svg>
`
}
