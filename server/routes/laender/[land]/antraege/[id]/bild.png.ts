/** GET /laender/:land/antraege/:id/bild.png — the picture a shared link to a Landtag's motion shows (`respondWithDetailPicture`). */
import { LAND_NAME, landShortTitle } from '#shared/utils/laender'
import { LAND_ANTRAG_DE } from '#shared/utils/landAntraege'
import { landOfListSlug } from '#shared/utils/levelPaths'
import { isLandAntragId } from '#shared/utils/pageNumbers'
import { findLandAntrag } from '../../../../../utils/laender/antraege/antraegeService'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const land = landOfListSlug((getRouterParam(event, 'land') ?? '').toLowerCase())
  const id = getRouterParam(event, 'id') ?? ''
  const antrag = land && isLandAntragId(land, id) ? await findLandAntrag(land, id) : null
  if (!land || !antrag) throw createError({ statusCode: 404, statusMessage: 'Antrag nicht gefunden' })
  const { title } = antrag.found
  return { title, name: landShortTitle(title), below: `${LAND_ANTRAG_DE.page} ${LAND_NAME[land]}` }
}))
