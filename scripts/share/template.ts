/**
 * The pictures of the pages' shared links (`shared/utils/shareImages.ts`), as
 * SVG. The layout is `server/utils/share/picture.ts`; here is what each says.
 *
 * THE WORDS COME FROM THE PAGES' OWN MODULES, but for the lines under „Wege"
 * and „Vision", which no page says as short. The picture before these was
 * typed by hand and went on saying what the homepage had stopped saying.
 * When a word or a colour changes, `tests/shareImages.test.ts` fails until
 * `pnpm share:images` has drawn the pictures again. Then look at them: a
 * headline names its own break, and a longer one can run off the picture.
 */
import { readFileSync } from 'node:fs'
import { HOME_DE } from '../../app/utils/home'
import { type Face, readFace } from '../../server/utils/share/face'
import { setInLines } from '../../server/utils/share/lines'
import { LINE_BELOW, PAGE_HEADLINE, pictureSvg } from '../../server/utils/share/picture'
import { periodDe } from '../../shared/utils/bedingungen'
import { SHARE_HEADLINE_DE, type ShareImageId } from '../../shared/utils/shareImages'

export const FONT = readFileSync(new URL('../../server/assets/share/MonitorSerif-Semibold.ttf', import.meta.url))
export const FACE: Face = readFace(FONT)

/** A headline in its two lines, the second from this word on. */
function twoLines(text: string, second: string): [string, string] {
  const at = text.indexOf(` ${second}`)
  if (at < 0) throw new Error(`„${text}" has no „${second}" to break before`)
  return [text.slice(0, at), text.slice(at + 1)]
}

/** Per picture: the word its headline's second line opens with, and the line under it. */
const PICTURE: Record<ShareImageId, { second: string; below: string }> = {
  monitor: { second: 'mitreden', below: HOME_DE.h1.more },
  eu: { second: 'der', below: HOME_DE.tiles.eu },
  bund: { second: 'des', below: HOME_DE.tiles.bund },
  laender: { second: 'der', below: HOME_DE.tiles.laender },
  wege: { second: 'Gesetzgebung', below: 'Welche Stationen ein Gesetz durchläuft und wo Sie sich beteiligen können' },
  zahlen: { second: 'im', below: `Gezählt für die ${periodDe()}` },
  vision: { second: 'Gesetzgebung', below: 'Den Weg jedes Gesetzes verfolgen können, vom ersten Entwurf bis zum Gesetzblatt' },
}

export function shareSvg(id: ShareImageId): string {
  const { second, below } = PICTURE[id]
  const lines = setInLines(below, LINE_BELOW, FACE)
  if (!lines) throw new Error(`„${below}" cannot be set`)
  return pictureSvg(twoLines(SHARE_HEADLINE_DE[id], second), PAGE_HEADLINE, lines)
}
