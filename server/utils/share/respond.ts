/**
 * The answer of the routes that draw the picture of one draft, law, petition
 * or act, each `bild.png` below its page. The routes name no method, so that
 * they answer HEAD too, with which some services ask before they load a
 * picture: a `.get.ts` answers it with 404.
 *
 * An address that names nothing is a 404, as on the page. Anything else that
 * goes wrong (the source fails or takes too long, the title cannot be set, the
 * drawing breaks) leads to the picture of the level, and is not kept: a
 * preview without a picture would stay in a chat for good.
 */
import type { H3Event } from 'h3'
import { shareImageIdOf, shareImageOf } from '#shared/utils/shareImages'
import { settleWithinBudget } from '../http/budget'
import { sentNotModified } from '../http/respond'
import { failureReason } from '../upstream/failureReason'
import { type DetailPictureText, detailPictureSvg } from './detailPicture'
import { drawPng } from './draw'
import { type Face, readFace } from './face'

/**
 * How long the picture waits for its source. Whoever asks is a messenger's
 * server that gives up without a word. The reading goes on into its cache,
 * and mostly it is there already: a page is opened before it is shared.
 */
const READ_BUDGET_MS = 6_000

let loaded: Promise<{ font: Buffer; face: Face }> | undefined

/** The font, read once. A read that failed is not kept: it would turn every later picture off until a restart. */
function theFont(): Promise<{ font: Buffer; face: Face }> {
  loaded ??= loadFont().catch((error: unknown) => {
    loaded = undefined
    throw error
  })
  return loaded
}

async function loadFont(): Promise<{ font: Buffer; face: Face }> {
  const raw = await useStorage('assets:server').getItemRaw<Uint8Array>('share/MonitorSerif-Semibold.ttf')
  if (!raw) throw new Error('The font of the pictures is not in the build')
  const font = Buffer.from(raw)
  return { font, face: readFace(font) }
}

export async function respondWithDetailPicture(event: H3Event, read: () => Promise<DetailPictureText>) {
  try {
    const reading = await settleWithinBudget(read(), READ_BUDGET_MS)
    if (reading.state === 'pending') throw new Error('Die Quelle antwortet nicht rechtzeitig')
    if (reading.state === 'failed') throw reading.error
    const { font, face } = await theFont()
    const svg = detailPictureSvg(reading.value, face)
    if (!svg) throw new Error('Der Titel lässt sich nicht setzen')
    setHeader(event, 'Cache-Control', 'public, max-age=86400')
    if (sentNotModified(event, svg)) return ''
    const png = await drawPng(svg, font)
    setHeader(event, 'Content-Type', 'image/png')
    return png
  } catch (error) {
    if (isError(error) && error.statusCode < 500) throw error
    // The kind of page and never the address: what a visitor asks for is not logged (`/datenschutz`).
    console.warn(`[bild] ${event.context.matchedRoute?.path ?? shareImageIdOf(event.path)} nicht gezeichnet:`, isError(error) ? `HTTP ${error.statusCode}` : failureReason(error))
  }
  setHeader(event, 'Cache-Control', 'no-store')
  const base = useRuntimeConfig(event).app.baseURL.replace(/\/+$/, '')
  return sendRedirect(event, `${base}${shareImageOf(event.path).path}`, 302)
}
