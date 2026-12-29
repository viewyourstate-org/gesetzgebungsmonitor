/** GET /eu/:kind/:year/:number/bild.png — the picture a shared link to an act of the EU shows (`respondWithDetailPicture`). */
import { euActCelex, euActSubject } from '#shared/utils/eu'
import { euActPageKindOf } from '#shared/utils/pagePaths'
import { directiveHeadFromCellar } from '../../../../../utils/eu/cellarService'
import { euActPicture } from '../../../../../utils/share/detailPicture'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const notFound = () => createError({ statusCode: 404, statusMessage: 'Rechtsakt nicht gefunden' })
  const kind = euActPageKindOf((getRouterParam(event, 'kind') ?? '').toLowerCase())
  const celex = kind && euActCelex(kind, getRouterParam(event, 'year') ?? '', getRouterParam(event, 'number') ?? '')
  if (!celex) throw notFound()
  const map = await getEuMap(await getCurrentGp())
  if (!map) throw new Error('Die EU-Übersicht ist noch nicht aufgebaut')
  const act = map.acts[celex] ?? await directiveHeadFromCellar(celex)
  if (!act) throw notFound()
  return euActPicture(act.label, euActSubject(act.title))
}))
