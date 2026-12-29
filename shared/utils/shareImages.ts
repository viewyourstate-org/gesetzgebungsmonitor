/**
 * The picture a shared link shows (`og:image`), by page (29.12.2026). Until
 * then one picture stood for every page and asked „Was wurde aus den
 * Stellungnahmen?", long after the homepage promised something wider; over
 * the EU, the Länder and the vision it was beside the point.
 *
 * A page shows the picture of the nearest page above it that has one: a list
 * of drafts that of its level, the vision's parts that of the vision. Every
 * other page shows the monitor's own. The page of a single draft, law,
 * petition or act has a picture with its title (`detailShareImageOf`), drawn
 * when it is asked for (`server/utils/share/`).
 *
 * NOTHING THAT CHANGES STANDS IN A PICTURE. Messengers and networks keep a
 * preview for weeks, so a count, a deadline or a draft's present station
 * would be read there long after it stopped being true.
 *
 * The pictures of the pages are drawn by `scripts/share/template.ts`, which
 * reads the pages' own modules; `pnpm share:images` writes them. This module
 * is loaded on every page, so it holds the headlines and imports no page's
 * code; `tests/shareImages.test.ts` holds them against the pages' titles and
 * the files against the template.
 *
 * Pure module.
 */
import { EU_COUNTRY_PATH, EU_PATH, BUND_PATH, LAENDER_PATH, WEGE_PATH, isAtOrBelow } from './levelPaths'
import { DATEN_TITLE_DE } from './daten'
import { WEGE_NAME_STEM_DE } from './pageNames'
import { SITE_NAME } from './siteName'
import { VISION_PATH } from './visionAddress'

export const SHARE_IMAGE_WIDTH = 1200
export const SHARE_IMAGE_HEIGHT = 630

/** The large line of each picture, by the picture's file name. */
export const SHARE_HEADLINE_DE = {
  monitor: 'Wo Sie bei Gesetzen mitreden können',
  eu: 'Gesetzgebung der EU',
  bund: 'Gesetzgebung des Bundes',
  laender: 'Gesetzgebung der Länder',
  wege: WEGE_NAME_STEM_DE,
  zahlen: DATEN_TITLE_DE.zahlen,
  // Shorter than the page's title, so it stands in two lines (maintainer); the preview says the full title beside it.
  vision: 'Vision für die Gesetzgebung',
} as const

export type ShareImageId = keyof typeof SHARE_HEADLINE_DE
export const SHARE_IMAGE_IDS = Object.keys(SHARE_HEADLINE_DE) as ShareImageId[]

/** The pages with a picture of their own; what stands below them shares it. */
const PAGES: readonly (readonly [string, ShareImageId])[] = [
  [EU_PATH, 'eu'],
  [EU_COUNTRY_PATH, 'eu'],
  [BUND_PATH, 'bund'],
  [LAENDER_PATH, 'laender'],
  [WEGE_PATH, 'wege'],
  ['/zahlen', 'zahlen'],
  [VISION_PATH, 'vision'],
]

export function shareImageIdOf(path: string): ShareImageId {
  return PAGES.find(([base]) => isAtOrBelow(path, base))?.[1] ?? 'monitor'
}

/** A page's picture: its path on the site, and what it says for whoever does not see it. */
export function shareImageOf(path: string): { path: string; alt: string } {
  const id = shareImageIdOf(path)
  return { path: `/og/${id}.png`, alt: `${SITE_NAME} – ${SHARE_HEADLINE_DE[id]}` }
}

/** The file a detail page's picture is served as, below the page, as a draft's `frist.ics` is. */
export const DETAIL_SHARE_FILE = 'bild.png'

/** A detail page's picture. `title` as `useDetailShareImage` takes it. */
export function detailShareImageOf(pagePath: string, title: string): { path: string; alt: string } {
  return { path: `${pagePath}/${DETAIL_SHARE_FILE}`, alt: `${SITE_NAME} – ${title}` }
}
