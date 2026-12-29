/** GET /laender/:land/entwuerfe/:id/bild.png — the picture a shared link to a Land's draft shows (`respondWithDetailPicture`). */
import { landShortTitle } from '#shared/utils/laender'
import { landDraftOfPage } from '../../../../../utils/laender/landRoute'
import { PICTURE_LINE_DE } from '../../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const { draft } = await landDraftOfPage(event)
  return { title: draft.title, name: landShortTitle(draft.title), below: PICTURE_LINE_DE.landDraft(draft) }
}))
