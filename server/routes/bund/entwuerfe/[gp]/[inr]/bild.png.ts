/** GET /bund/entwuerfe/:gp/:inr/bild.png — the picture a shared link to a Ministerialentwurf shows (`respondWithDraftPicture`). */
import { GP_RE, parseInr } from '#shared/utils/gp'
import { deriveShortTitle } from '../../../../../utils/parliament/list81'
import { respondWithDraftPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDraftPicture(event, async () => {
  const gp = String(getRouterParam(event, 'gp') ?? '').toUpperCase()
  const inr = parseInr(String(getRouterParam(event, 'inr') ?? ''))
  if (!GP_RE.test(gp) || inr === null) throw createError({ statusCode: 404, statusMessage: 'Entwurf nicht gefunden' })
  const { title, citation } = await requireDraft(gp, inr)
  return { title, name: deriveShortTitle(title), below: `Ministerialentwurf ${citation}` }
}))
