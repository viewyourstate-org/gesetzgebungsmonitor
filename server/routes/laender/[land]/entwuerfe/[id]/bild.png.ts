/** GET /laender/:land/entwuerfe/:id/bild.png — the picture a shared link to a Land's draft shows (`respondWithDetailPicture`). */
import { LAND_NAME, landShortTitle } from '#shared/utils/laender'
import { RIS_KIND_LABEL } from '#shared/utils/risConsultations'
import { landDraftOfPage } from '../../../../../utils/laender/landRoute'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const { land, detail: { draft } } = await landDraftOfPage(event)
  return { title: draft.title, name: landShortTitle(draft.title), below: `${RIS_KIND_LABEL[draft.kind]} des Landes ${LAND_NAME[land]}` }
}))
