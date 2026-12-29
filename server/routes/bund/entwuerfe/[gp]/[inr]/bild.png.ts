/** GET /bund/entwuerfe/:gp/:inr/bild.png — the picture a shared link to a Ministerialentwurf shows (`respondWithDetailPicture`). */
import { draftOfPage } from '../../../../../utils/http/draftOfPage'
import { deriveShortTitle } from '../../../../../utils/parliament/list81'
import { PICTURE_LINE_DE } from '../../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const { title, citation } = await draftOfPage(event)
  return { title, name: deriveShortTitle(title), below: PICTURE_LINE_DE.draft(citation) }
}))
