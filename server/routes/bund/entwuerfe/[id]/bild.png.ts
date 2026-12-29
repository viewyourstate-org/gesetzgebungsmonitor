/** GET /bund/entwuerfe/:id/bild.png — the picture a shared link to a draft of the Bund without a Gegenstand shows (`respondWithDetailPicture`). */
import { landShortTitle } from '#shared/utils/laender'
import { risDraftOfPage } from '../../../../utils/http/draftOfPage'
import { PICTURE_LINE_DE } from '../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const { title, kind } = await risDraftOfPage(event)
  // The page heads the draft with the whole title. Many of these run to several lines and end on their name in
  // parentheses, as a Land's do.
  return { title, name: landShortTitle(title), below: PICTURE_LINE_DE.risDraft(kind) }
}))
