/** The text of an Anliegen's picture, for the two addresses the Bund has them under. */
import type { AnliegenRoot } from '#shared/types'
import { stripHtmlToText } from '../parliament/htmlText'
import { anliegenTitleOf } from '../parliament/anliegen'
import { requireAnliegenRecord } from '../parliament/anliegenService'
import { type DetailPictureText, demandPicture } from './detailPicture'
import { PICTURE_LINE_DE } from './pictureCopy'

export async function anliegenPicture(root: AnliegenRoot): Promise<DetailPictureText> {
  const { title } = await requireAnliegenRecord(root, await getCurrentGp())
  return demandPicture(anliegenTitleOf(stripHtmlToText(title ?? '')), PICTURE_LINE_DE.anliegen(root.kind))
}
