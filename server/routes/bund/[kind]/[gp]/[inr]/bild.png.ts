/**
 * GET /bund/:kind/:gp/:inr/bild.png — the picture a shared link to a Vorlage, a motion, a treaty, a Petition, a
 * Bürgerinitiative or a Volksbegehren shows (`respondWithDetailPicture`). The pages with an address of another shape
 * have their own route.
 */
import { anliegenRootOf } from '#shared/utils/anliegen'
import { GP_RE, isPlausibleGp, parseInr } from '#shared/utils/gp'
import { itemCopyDe } from '#shared/utils/itemKindCopy'
import { anliegenPageKindOf, itemPageKindOf } from '#shared/utils/pagePaths'
import { itypOfItemKind, rootCitation } from '#shared/utils/procedureRoot'
import { stripHtmlToText } from '../../../../../utils/parliament/htmlText'
import { deriveShortTitle } from '../../../../../utils/parliament/list81'
import { requireVorlageItem } from '../../../../../utils/parliament/vorlageDetail'
import { bundesratVariantOf, pageKindOf, treatyKindOf } from '../../../../../utils/parliament/vorlageDetailAssembly'
import { anliegenPicture } from '../../../../../utils/share/anliegenPicture'
import { PICTURE_LINE_DE } from '../../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const notFound = () => createError({ statusCode: 404, statusMessage: 'Gegenstand nicht gefunden' })
  const word = (getRouterParam(event, 'kind') ?? '').toLowerCase()
  const gp = (getRouterParam(event, 'gp') ?? '').toUpperCase()
  const nr = getRouterParam(event, 'inr') ?? ''
  if (!GP_RE.test(gp) || !isPlausibleGp(gp, await getCurrentGp())) throw notFound()

  const demand = anliegenPageKindOf(word)
  const anliegen = demand && anliegenRootOf(gp, demand, nr)
  if (anliegen) return anliegenPicture(anliegen)

  const addressed = itemPageKindOf(word)
  const inr = parseInr(nr)
  if (!addressed || inr === null) throw notFound()
  const root = { gp, ityp: itypOfItemKind(addressed), inr }
  const content = await requireVorlageItem(root)
  const { doktyp } = content
  // The record has the last word on what the item is, as on its page.
  const { word: kind } = itemCopyDe({
    itemKind: pageKindOf(root.ityp, doktyp) ?? addressed,
    variant: bundesratVariantOf(doktyp),
    treatyKind: treatyKindOf(content),
  })
  const title = stripHtmlToText(content.title ?? '').trim()
  return { title, name: deriveShortTitle(title), below: PICTURE_LINE_DE.item(kind, rootCitation(root)) }
}))
