/**
 * GET /bund/entwuerfe/:id/frist.ics — one Begutachtung without a Gegenstand as
 * a single-event iCalendar file ("Frist in den Kalender" on the detail page).
 *
 * The exact counterpart of `/bund/entwuerfe/:gp/:inr/frist.ics`, and for the
 * same reason: it reuses the shared ICS builder, so the UID is identical to the
 * event in the full `/kalender.ics` subscription and importing both never
 * duplicates it.
 *
 * It matters more here than there. On a Ministerialentwurf the Frist is one
 * of several ways to act — parliament's form, the Stellungnahmen list, the
 * later stations. On these pages the Frist plus the Begleitschreiben is the
 * whole of it, so the calendar file is half
 * the page's actionable surface, not a convenience.
 */
import { risDraftOfPage } from '../../../../utils/http/draftOfPage'

export default defineEventHandler(async (event) => {
  const siteUrl = useRuntimeConfig(event).public.siteUrl
  const item = await risDraftOfPage(event)
  if (!item.deadline) {
    throw createError({ statusCode: 404, statusMessage: 'Dieser Entwurf hat keine Frist' })
  }

  const body = buildIcsCalendar(siteUrl, [], [item])

  return respondWithEtag(event, body, 'text/calendar; charset=utf-8')
})
