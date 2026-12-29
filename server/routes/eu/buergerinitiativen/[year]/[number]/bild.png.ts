/** GET /eu/buergerinitiativen/:year/:number/bild.png — the picture a shared link to a European Citizens' Initiative shows (`respondWithDetailPicture`). */
import { euCitizensInitiativeAddress } from '#shared/utils/eu'
import { todayIso } from '#shared/utils/format'
import { eciByNumber } from '../../../../../utils/eu/eciService'
import { demandPicture } from '../../../../../utils/share/detailPicture'
import { PICTURE_LINE_DE } from '../../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const address = euCitizensInitiativeAddress(getRouterParam(event, 'year') ?? '', getRouterParam(event, 'number') ?? '', todayIso())
  const read = address ? await eciByNumber(address.year, address.number) : { state: 'unbekannt' as const }
  if (read.state === 'unbekannt') throw createError({ statusCode: 404, statusMessage: 'Bürgerinitiative nicht gefunden' })
  if (read.state === 'ungelesen') throw new Error('Das Register ist nicht zu lesen')
  return demandPicture(read.initiative.title ?? '', PICTURE_LINE_DE.euCitizensInitiative)
}))
