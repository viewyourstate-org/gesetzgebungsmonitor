/** The text of an Anliegen's picture, for the two addresses the Bund has them under. */
import type { AnliegenKind, AnliegenRoot } from '#shared/types'
import { stripHtmlToText } from '../parliament/htmlText'
import { anliegenTitleOf } from '../parliament/anliegen'
import { requireAnliegenRecord } from '../parliament/anliegenService'
import { type DetailPictureText, demandPicture } from './detailPicture'

const KIND_LINE_DE: Readonly<Record<AnliegenKind, string>> = {
  petition: 'Petition an den Nationalrat',
  buergerinitiative: 'Bürgerinitiative an den Nationalrat',
  volksbegehren: 'Volksbegehren',
  'petition-bundesrat': 'Petition an den Bundesrat',
}

export async function anliegenPicture(root: AnliegenRoot): Promise<DetailPictureText> {
  const { title } = await requireAnliegenRecord(root, await getCurrentGp())
  return demandPicture(anliegenTitleOf(stripHtmlToText(title ?? '')), KIND_LINE_DE[root.kind])
}
