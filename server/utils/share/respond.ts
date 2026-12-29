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
import { shareImageOf } from '#shared/utils/shareImages'
import { settleWithinBudget } from '../http/budget'
import { isUnchanged } from '../http/respond'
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

async function loadFont(): Promise<{ font: Buffer; face: Face }> {
  const raw = await useStorage('assets:server').getItemRaw<Uint8Array>('share/SourceSerif4-Semibold.ttf')
  if (!raw) throw new Error('The font of the pictures is not in the build')
  const font = Buffer.from(raw)
  return { font, face: readFace(font) }
}

export async function respondWithDetailPicture(event: H3Event, read: () => Promise<DetailPictureText>) {
  try {
    const reading = await settleWithinBudget(read(), READ_BUDGET_MS)
    if (reading.state === 'pending') throw new Error('Die Quelle antwortet nicht rechtzeitig')
    if (reading.state === 'failed') throw reading.error
    const text = reading.value
    const { font, face } = await (loaded ??= loadFont())
    const svg = detailPictureSvg(text, face)
    if (svg) {
      if (isUnchanged(event, svg)) return ''
      const png = await drawPng(svg, font)
      setHeader(event, 'Content-Type', 'image/png')
      setHeader(event, 'Cache-Control', 'public, max-age=86400')
      return png
    }
  } catch (error) {
    if (isError(error) && error.statusCode < 500) throw error
    console.warn(`[bild] ${event.path} nicht gezeichnet:`, failureReason(error))
  }
  setHeader(event, 'Cache-Control', 'no-store')
  return sendRedirect(event, shareImageOf(event.path).path, 302)
}
