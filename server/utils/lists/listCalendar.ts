/**
 * `/kalender.ics?liste=…` (27.12.2026, maintainer): the calendar of a list
 * of drafts under its filters, one topic of the Bund's drafts for example.
 * The address is the filtered feed's own (`listAddressOf`), and its events
 * are the list's rows that carry a Frist, running and past, each under the
 * identity it has in the source calendars; and of a Land also a draft from
 * before its Landtag's period whose Frist still runs (`everyFrist`), as in
 * the Land's own calendar. Why a calendar beside the feed:
 * a feed reader keeps the first text it saw, so an extended Frist never
 * reaches it, and here it moves by itself.
 *
 * Only the drafts are asked for (`FRIST_SOURCES`): no law, motion or treaty
 * publishes a Frist.
 *
 * A CALENDAR APP REPLACES ITS EVENTS with each answer. What a feed may say
 * in a sentence, a calendar must not: with a source missing the app would
 * delete that source's events, and with a filter that could not be applied
 * it would take in every other draft's. Both are a 503, on which the app
 * keeps what it has (`landFeedItems`' rule). So is a running draft whose
 * topics did not read (`topicUnread`): under a topic it would fall out. A
 * Land the monitor does not read, and an entry past its Frist that did not
 * read, stand in the description.
 *
 * 404 besides `listAddressOf`'s: filters that leave no row with a Frist
 * (`listHoldsFristen`), as `/kalender.ics?quelle=parlament`.
 */
import type { H3Event } from 'h3'
import type { DraftSummary } from '#shared/types'
import { listCalendarNameDe, listFeedFilterLabelsDe, listHoldsFristen, withOpenSpan } from '#shared/utils/draftList/listFeed'
import { listNotesOf } from '#shared/utils/draftList/listNotes'
import type { ListRequestSet } from '#shared/utils/draftList/requests'
import { daysUntil } from '#shared/utils/format'
import { mergeGapNotes } from '#shared/utils/mergeGaps'
import { buildIcsCalendar, landWithoutNumberEntry } from '../feeds'
import { feedGapText } from '../listFeedRss'
import { merkeAbo } from '../zaehlung/abos'
import { LIST_ANSWERS } from './answers'
import { listAddressOf, listMinistryNameOf } from './listAddress'
import { listDataFor } from './listData'

/** The answers whose rows can carry a Frist. */
const FRIST_SOURCES = ['drafts', 'ris', 'laender'] as const satisfies readonly (keyof ListRequestSet)[]
/** Under a topic without RIS, none of whose records carries one (`halvesShown`, `rows.ts`): it would be waited for, and its failure would cost the calendar, for no event. */
const TOPIC_SOURCES = FRIST_SOURCES.filter((name) => name !== 'ris')

/**
 * A running draft whose record the station map could not read: its topics
 * are unknown, so no topic holds it. Not one the map read without topics it
 * understands (`chain`), which would hold every topic's calendar back for as
 * long as its Frist runs; and not one younger than two days, which the map,
 * at most a day old (`DAY_STALE_S`), may simply not know yet and which was
 * in no calendar before.
 */
function topicUnread(d: DraftSummary): boolean {
  return d.active && d.topics === undefined && !d.chain && (daysUntil(d.arrivedAt) ?? 0) <= -2
}

export async function listCalendarResponse(event: H3Event): Promise<string> {
  const { liste, sources, filters, currentGp, today } = await listAddressOf(event)
  if (!listHoldsFristen(filters, sources)) throw createError({ statusCode: 404, statusMessage: 'Keine Fristen in dieser Liste' })
  merkeAbo(event, 'kalender', { quelle: 'liste', liste })

  const { filters: settled, data, list } = await listDataFor(filters, sources, LIST_ANSWERS, { only: filters.thema.length ? TOPIC_SOURCES : FRIST_SOURCES, everyFrist: true })
  /* An entry a Land's list names without a number is an event here, as in
   * the Land's own calendar, and so none of the gaps. */
  const notes = listNotesOf({ ...list, landEntriesWithoutNumber: [] }, settled, sources, data)
  const sourceMissing = FRIST_SOURCES.some((name) => data[name].state === 'failed') || notes.unreadableLaender.some((s) => s.state !== 'outOfScope')
  const filterNotApplied = notes.topicsUnavailable || notes.euUnavailable !== null || notes.stationsUnavailable ||
    (list.topicChosen && list.meBeforeTopic.some(topicUnread))
  if (sourceMissing || filterNotApplied) throw createError({ statusCode: 503, statusMessage: 'Gerade nicht abrufbar' })

  const labels = listFeedFilterLabelsDe(liste, withOpenSpan(liste, settled, currentGp, today), undefined, listMinistryNameOf(settled.ministry, data))
  const body = buildIcsCalendar(
    useRuntimeConfig(event).public.siteUrl,
    list.rows.flatMap((r) => (r.kind === 'me' ? [r.draft] : [])),
    list.rows.flatMap((r) => (r.kind === 'ris' ? [r.item] : [])),
    list.rows.flatMap((r) => (r.kind === 'land' ? [r.item] : [])),
    listCalendarNameDe(liste, labels),
    list.landEntriesWithoutNumber.flatMap((s) => s.entries.map((e) => landWithoutNumberEntry(s.land, e, s.listUrl))),
    mergeGapNotes(notes.gaps.map(feedGapText)).join(' ') || null,
  )
  return respondWithEtag(event, body, 'text/calendar; charset=utf-8')
}
