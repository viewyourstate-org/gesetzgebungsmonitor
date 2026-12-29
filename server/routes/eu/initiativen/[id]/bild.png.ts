/** GET /eu/initiativen/:id/bild.png — the picture a shared link to an initiative of the Commission shows (`respondWithDetailPicture`). */
import { euInitiativeId } from '#shared/utils/eu'
import { initiativeById } from '../../../../utils/eu/portalService'
import { PICTURE_LINE_DE } from '../../../../utils/share/pictureCopy'
import { respondWithDetailPicture } from '../../../../utils/share/respond'

export default defineEventHandler((event) => respondWithDetailPicture(event, async () => {
  const id = euInitiativeId(getRouterParam(event, 'id') ?? '')
  const read = id === null ? { state: 'unbekannt' as const } : await initiativeById(id)
  if (read.state === 'unbekannt') throw createError({ statusCode: 404, statusMessage: 'Vorhaben nicht gefunden' })
  if (read.state === 'ungelesen') throw new Error('Das Portal ist nicht zu lesen')
  const { titleDe, title } = read.initiative
  return { title: titleDe ?? title ?? '', below: PICTURE_LINE_DE.euInitiative }
}))
