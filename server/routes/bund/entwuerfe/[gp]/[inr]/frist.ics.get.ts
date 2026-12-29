/**
 * GET /bund/entwuerfe/:gp/:inr/frist.ics — the one consultation's Frist as
 * a single-event iCalendar file ("Frist in den Kalender" on the detail
 * page). Reuses the cached list-81 leaf and the shared ICS builder, so the
 * UID stays identical to the event in the full /kalender.ics subscription —
 * importing both never duplicates the event.
 *
 * The row through `requireDraft` (`draftOfPage`), not `.find`: a draft two Ressorts sent
 * stands in list 81 twice, and `.find` took whichever upstream returned
 * first and dropped the other Ressort from the event — which /kalender.ics,
 * folding, names. `requireDraft` folds the same way and 404s the same way.
 */
import { draftOfPage } from '../../../../../utils/http/draftOfPage'

export default defineEventHandler(async (event) => {
  const siteUrl = useRuntimeConfig(event).public.siteUrl
  const item = await draftOfPage(event)
  if (!item.deadline) {
    throw createError({ statusCode: 404, statusMessage: 'Dieser Entwurf hat keine Frist' })
  }

  const body = buildIcsCalendar(siteUrl, [item])

  return respondWithEtag(event, body, 'text/calendar; charset=utf-8')
})
