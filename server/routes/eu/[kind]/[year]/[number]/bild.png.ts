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
  // Only the act is taken from the map: the whole of it would be held while the Cellar is waited for.
  const inMap = await getEuMap(await getCurrentGp()).then((map) => map && { act: map.acts[celex] ?? null })
  if (!inMap) throw new Error('Die EU-Übersicht ist noch nicht aufgebaut')
  const read = inMap.act ? { state: 'gelesen' as const, act: inMap.act } : await directiveHeadFromCellar(celex)
  if (read.state === 'unbekannt') throw notFound()
  if (read.state === 'ungelesen') throw new Error('Der Cellar ist nicht zu lesen')
  return euActPicture(read.act.label, euActSubject(read.act.title))
}))
