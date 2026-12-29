/** GET /eu/vorschlaege/:year/:number/bild.png — the picture a shared link to a proposal of the Commission shows (`respondWithDetailPicture`). */
import { euProposalAddress } from '#shared/utils/eu'
import { todayIso } from '#shared/utils/format'
import { proposalOf } from '../../../../../utils/eu/cellarService'
import { proposalCelex } from '../../../../../utils/eu/cellarVorschlag'
import { deriveShortTitle } from '../../../../../utils/parliament/list81'
import { proposalPicture } from '../../../../../utils/share/detailPicture'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const address = euProposalAddress(getRouterParam(event, 'year') ?? '', getRouterParam(event, 'number') ?? '', todayIso())
  const celex = address && proposalCelex(address.year, address.number)
  const read = celex ? await proposalOf(celex) : { state: 'unbekannt' as const }
  if (read.state === 'unbekannt') throw createError({ statusCode: 404, statusMessage: 'Vorschlag nicht gefunden' })
  if (read.state === 'ungelesen') throw new Error('Der Cellar ist nicht zu lesen')
  const title = read.record.title ?? ''
  return proposalPicture(title, deriveShortTitle(title))
}))
