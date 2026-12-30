/**
 * `/feed.xml?liste=…` (22.12.2026): the feed of a list of drafts, exactly
 * the list. The address is the list's own query, read as the page reads it
 * (`listAddressOf`, with the 404s and the 400), the rows
 * come from the same nine answers (`listDataFor`), and the channel carries
 * the page's gap sentences, and over several Länder why one is never read
 * (`gaps` in `listNotesOf`).
 *
 * - 503: the half that carries the page failed (the page then shows its
 *   failure and no row), or every source the list asked failed and there
 *   is no row; the reader keeps what it has and asks again.
 * - Rows and a gap: 200, the gap in the channel's description. Every
 *   source answered and no row: a valid empty feed.
 */
import type { H3Event } from 'h3'
import { listFeedFilterLabelsDe, listFeedListPath, listFeedNameDe, queryStringOf, withOpenSpan } from '#shared/utils/draftList/listFeed'
import { draftCountFailedDe } from '#shared/utils/draftList/countLine'
import { listNotesOf } from '#shared/utils/draftList/listNotes'
import { listLevelOf } from '#shared/utils/draftList/facets'
import { buildListRssFeed } from '../listFeedRss'
import { merkeAbo } from '../zaehlung/abos'
import { filterVokabularOf, merkeFilter } from '../zaehlung/filter'
import { LIST_ANSWERS } from './answers'
import { listAddressOf, listMinistryNameOf } from './listAddress'
import { listDataFor } from './listData'

export async function listFeedResponse(event: H3Event): Promise<string> {
  const { liste, sources, filters, query, currentGp, today } = await listAddressOf(event)
  merkeAbo(event, 'feed', { quelle: 'liste', liste })

  const { filters: settled, data, list } = await listDataFor(filters, sources, LIST_ANSWERS)
  /* The half that carries the page (`useDraftHalves`' gate): where it
   * failed the page shows no row, only its failure, and so does the feed. */
  const lead = list.requests.drafts.wanted ? data.drafts : list.requests.ris.wanted ? data.ris : list.requests.laender.wanted ? data.laender : null
  const asked = Object.values(data).filter((a) => a.state !== 'off')
  const allFailed = !list.rows.length && asked.length > 0 && asked.every((a) => a.state === 'failed')
  if (lead?.state === 'failed' || allFailed) {
    throw createError({ statusCode: 503, statusMessage: 'Die Quellen der Liste sind gerade nicht abrufbar' })
  }
  /* Each filter value once more (`filter.ts`), from the filters the list
   * settled on and named against what its answers hold. After the 503: a
   * failed answer has no vocabulary, and every topic would read „andere". */
  merkeFilter(event, liste, settled, filterVokabularOf(data))
  const { gaps } = listNotesOf(list, settled, sources, data)

  const siteUrl = useRuntimeConfig(event).public.siteUrl
  const body = buildListRssFeed({
    siteUrl,
    name: listFeedNameDe(liste),
    /* The filters the rows were read with (a write-back may have dropped
     * one the address named), the running span unnamed as the address
     * leaves it. */
    labels: listFeedFilterLabelsDe(liste, withOpenSpan(liste, settled, currentGp, today), undefined, listMinistryNameOf(settled.ministry, data)),
    selfPath: `/feed.xml${queryStringOf(query)}`,
    listPath: listFeedListPath(liste, query),
    gp: list.selectedGp || currentGp,
    station: settled.stations[0] ?? null,
    level: listLevelOf(sources.bund),
    rows: list.rows,
    gaps,
    countFailed: draftCountFailedDe(list.countInput),
  })
  return respondWithEtag(event, body, 'application/rss+xml; charset=utf-8')
}
