/** GET /bund/bundesratspetitionen/:nr/bild.png — the picture a shared link to a Petition an den Bundesrat shows (`respondWithDetailPicture`). */
import { anliegenRootOf, BUNDESRAT_SEGMENT } from '#shared/utils/anliegen'
import { anliegenPicture } from '../../../../utils/share/anliegenPicture'
import { respondWithDetailPicture } from '../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const root = anliegenRootOf(BUNDESRAT_SEGMENT, 'petition-bundesrat', getRouterParam(event, 'nr') ?? '')
  if (!root) throw createError({ statusCode: 404, statusMessage: 'Gegenstand nicht gefunden' })
  return anliegenPicture(root)
}))
