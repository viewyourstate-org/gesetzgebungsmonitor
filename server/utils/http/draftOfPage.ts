/**
 * The draft of the Bund whose page an address below it belongs to
 * (`…/frist.ics`, `…/bild.png`), as `landDraftOfPage` finds a Land's
 * (`laender/landRoute.ts`). Page routes, so an address that names no draft is
 * a 404 and not a 400 (`params.ts`).
 */
import type { H3Event } from 'h3'
import type { DraftSummary, RisConsultation } from '#shared/types'
import { GP_RE, parseInr } from '#shared/utils/gp'
import { readRisId } from './params'

const notFound = () => createError({ statusCode: 404, statusMessage: 'Entwurf nicht gefunden' })

/** `/bund/entwuerfe/:gp/:inr/…` */
export async function draftOfPage(event: H3Event): Promise<DraftSummary> {
  const gp = (getRouterParam(event, 'gp') ?? '').toUpperCase()
  const inr = parseInr(getRouterParam(event, 'inr') ?? '')
  if (!GP_RE.test(gp) || inr === null) throw notFound()
  return requireDraft(gp, inr)
}

/** `/bund/entwuerfe/:id/…`: a draft without a Gegenstand, by its RIS document number. */
export async function risDraftOfPage(event: H3Event): Promise<RisConsultation> {
  const item = await getRisConsultation(readRisId(event, { notFoundOnInvalid: true }))
  if (!item) throw notFound()
  return item
}
