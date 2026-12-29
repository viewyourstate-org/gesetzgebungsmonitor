/** GET /bund/entwuerfe/:id/bild.png — the picture a shared link to a draft of the Bund without a Gegenstand shows (`respondWithDetailPicture`). */
import { landShortTitle } from '#shared/utils/laender'
import { RIS_KIND_LABEL } from '#shared/utils/risConsultations'
import { readRisId } from '../../../../utils/http/params'
import { respondWithDetailPicture } from '../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const item = await getRisConsultation(readRisId(event, { notFoundOnInvalid: true }))
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Entwurf nicht gefunden' })
  // The page heads the draft with the whole title. Many of these run to several lines and end on their name in
  // parentheses, as a Land's do.
  return { title: item.title, name: landShortTitle(item.title), below: `${RIS_KIND_LABEL[item.kind]} des Bundes` }
}))
