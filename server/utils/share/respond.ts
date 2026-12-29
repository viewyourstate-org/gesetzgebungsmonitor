/**
 * The answer of the three routes that draw a draft's picture
 * (`/bund/entwuerfe/<gp>/<nr>/bild.png`, `/bund/entwuerfe/<RIS id>/bild.png`,
 * `/laender/<land>/entwuerfe/<nr>/bild.png`). The routes name no method, so
 * that they answer HEAD too, with which some services ask before they load a
 * picture: a `.get.ts` answers it with 404.
 *
 * An address that names no draft is a 404, as on the page. Anything else that
 * goes wrong (the source fails, the title cannot be set, the drawing breaks)
 * leads to the picture of the level, and is not kept: a preview without a
 * picture would stay in a chat for good.
 */
import type { H3Event } from 'h3'
import { shareImageOf } from '#shared/utils/shareImages'
import { isUnchanged } from '../http/respond'
import { failureReason } from '../upstream/failureReason'
import { type DraftPictureText, draftPictureSvg } from './draftPicture'
import { drawPng } from './draw'
import { type Face, readFace } from './face'

let loaded: Promise<{ font: Buffer; face: Face }> | undefined

async function loadFont(): Promise<{ font: Buffer; face: Face }> {
  const raw = await useStorage('assets:server').getItemRaw<Uint8Array>('share/SourceSerif4-Semibold.ttf')
  if (!raw) throw new Error('The font of the pictures is not in the build')
  const font = Buffer.from(raw)
  return { font, face: readFace(font) }
}

export async function respondWithDraftPicture(event: H3Event, read: () => Promise<DraftPictureText>) {
  try {
    const text = await read()
    const { font, face } = await (loaded ??= loadFont())
    const svg = draftPictureSvg(text, face)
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
