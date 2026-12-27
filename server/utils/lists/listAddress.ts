/**
 * The address of a list's feed or calendar (`/feed.xml?liste=…`,
 * `/kalender.ics?liste=…`), checked and read once for both (27.12.2026), so
 * the two subscriptions of one list agree on every address: the list, its
 * filters as the page reads them (`listFiltersOfQuery`), and the one
 * spelling of its query (`listFeedQuery`).
 *
 * - 404: `liste` beside `quelle`, `ressort` or `art` (one subscription, one
 *   address), an unknown list, or a span that does not run to today
 *   (`listFeedRunsToday`).
 * - 400: a search beyond `/api/drafts`' caps.
 */
import type { H3Event } from 'h3'
import { LIST_FEED_PARAM, type ListFeedListe, listFeedListeOf, listFeedQuery, listFeedSourcesOf } from '#shared/utils/draftList/listFeed'
import { listFiltersOfQuery } from '#shared/utils/draftList/pageFilters'
import type { ListSources } from '#shared/utils/draftList/requests'
import { todayIso } from '#shared/utils/format'
import { withinListSearchCaps } from '#shared/utils/searchHaystack'
import type { ListData } from './listData'

export interface ListAddress {
  liste: ListFeedListe
  sources: ListSources
  filters: ReturnType<typeof listFiltersOfQuery>
  /** The list and its filters as its one address writes them. */
  query: Record<string, string | string[]>
  currentGp: string
  today: string
}

/** The parameters of the source feeds, which a list's subscription does not take. */
const SOURCE_FEED_PARAMS = ['quelle', 'ressort', 'art'] as const

export async function listAddressOf(event: H3Event): Promise<ListAddress> {
  const asked = getQuery(event)
  if (SOURCE_FEED_PARAMS.some((p) => asked[p] !== undefined)) {
    throw createError({ statusCode: 404, statusMessage: 'Eine Liste oder eine Quelle, nicht beides' })
  }
  const liste = listFeedListeOf(firstQueryValue(asked[LIST_FEED_PARAM]))
  if (!liste) throw createError({ statusCode: 404, statusMessage: 'Unbekannte Liste' })

  const sources = listFeedSourcesOf(liste)
  const { [LIST_FEED_PARAM]: _liste, ...listQuery } = asked
  const filters = listFiltersOfQuery(listQuery, sources)
  // `/api/drafts`' caps on the search (`readListSearch`): every poll runs it over the period's rows.
  if (filters.q && !withinListSearchCaps(filters.q)) throw createError({ statusCode: 400, statusMessage: 'Die Suche ist zu lang' })
  const currentGp = await getCurrentGp()
  const today = todayIso()
  const query = listFeedQuery(liste, filters, currentGp, today)
  if (!query) throw createError({ statusCode: 404, statusMessage: 'Kein Abo für einen vergangenen Zeitraum' })
  return { liste, sources, filters, query, currentGp, today }
}

/** A ministry's name as the list's answers give it, for the subscription's name. */
export function listMinistryNameOf(code: string, data: ListData['data']): string | undefined {
  if (!code) return undefined
  const ministries = [data.drafts, data.ris].flatMap((a) => (a?.state === 'ok' ? a.value.ministries : []))
  return ministries.find((m) => m.code.toUpperCase() === code.toUpperCase())?.name || undefined
}
