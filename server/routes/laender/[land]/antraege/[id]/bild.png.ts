/** GET /laender/:land/antraege/:id/bild.png — the picture a shared link to a Landtag's motion shows (`respondWithDetailPicture`). */
import { landShortTitle } from '#shared/utils/laender'
import { landOfListSlug } from '#shared/utils/levelPaths'
import { isLandAntragId } from '#shared/utils/pageNumbers'
import { findLandAntrag } from '../../../../../utils/laender/antraege/antraegeService'
import { PICTURE_LINE_DE } from '../../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const land = landOfListSlug((getRouterParam(event, 'land') ?? '').toLowerCase())
  const id = getRouterParam(event, 'id') ?? ''
  const antrag = land && isLandAntragId(land, id) ? await findLandAntrag(land, id) : null
  if (!land || !antrag) throw createError({ statusCode: 404, statusMessage: 'Antrag nicht gefunden' })
  const { title } = antrag.found
  return { title, name: landShortTitle(title), below: PICTURE_LINE_DE.landAntrag(land) }
}))
