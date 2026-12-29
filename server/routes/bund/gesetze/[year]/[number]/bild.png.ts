/** GET /bund/gesetze/:year/:number/bild.png — the picture a shared link to a Grundsatzgesetz shows (`respondWithDetailPicture`). */
import { isGazetteNumber } from '#shared/utils/pageNumbers'
import { bgblKeyOf } from '../../../../../utils/bund-land/bundesgesetzblatt'
import { actHeadOf, getBundLandMap } from '../../../../../utils/bund-land/bundLandMapService'
import { PICTURE_LINE_DE } from '../../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const notFound = () => createError({ statusCode: 404, statusMessage: 'Gesetz nicht gefunden' })
  const year = getRouterParam(event, 'year') ?? ''
  const number = getRouterParam(event, 'number') ?? ''
  if (!isGazetteNumber(year, number)) throw notFound()
  const key = bgblKeyOf({ year: Number(year), number: Number(number) })
  // Only the law is taken from the map: the whole of it would be held while the RIS is waited for.
  const inMap = await getBundLandMap(await getCurrentGp()).then((map) => map && { act: map.acts[key] ?? null })
  if (!inMap) throw new Error('Die Übersicht ist noch nicht aufgebaut')
  if (!inMap.act) throw notFound()
  const head = await actHeadOf(inMap.act)
  if (!head) throw new Error('Das RIS antwortet nicht')
  // The page is headed with the citation, which says nothing to whoever is sent the link.
  return { title: head.title ?? head.citation, name: head.shortName, below: PICTURE_LINE_DE.bundLaw(head.citation) }
}))
