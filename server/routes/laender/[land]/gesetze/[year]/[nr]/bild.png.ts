/** GET /laender/:land/gesetze/:year/:nr/bild.png — the picture a shared link to a Landesgesetz shows (`respondWithDetailPicture`). */
import { LAND_NAME, landLawName } from '#shared/utils/laender'
import { landOfListSlug } from '#shared/utils/levelPaths'
import { isGazetteNumber } from '#shared/utils/pageNumbers'
import { landLawEntry } from '../../../../../../utils/laender/landLawsService'
import { respondWithDetailPicture } from '../../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const land = landOfListSlug((getRouterParam(event, 'land') ?? '').toLowerCase())
  const year = getRouterParam(event, 'year') ?? ''
  const nr = getRouterParam(event, 'nr') ?? ''
  const law = land && isGazetteNumber(year, nr) ? await landLawEntry(land, Number(year), Number(nr)) : null
  if (!land || !law) throw createError({ statusCode: 404, statusMessage: 'Gesetz nicht gefunden' })
  const kind = law.typ === 'Landesverfassungsgesetz' ? 'Verfassungsgesetz' : 'Gesetz'
  return { title: landLawName({ shortTitle: law.meta.kurztitel, title: law.titel }), below: `${kind} des Landes ${LAND_NAME[land]}, ${law.nr}` }
}))
