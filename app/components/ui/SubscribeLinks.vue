<script setup lang="ts">
/**
 * The ways to follow the corpus without an account, where a page shows
 * its list: a deadline calendar (Apple/Outlook, Google) and an RSS feed.
 *
 * Two forms, by what the page shows (11.12.2026, `app/utils/subscribe.ts`):
 * - a list: two lines, by kind, not by source (22.12.2026, maintainer: the
 *   links had grown to seven in three lines). The calendar's line, a label
 *   and its two links, then the feed's, a label and „RSS-Feed". Both follow
 *   what the list shows (`feed`, `listFeedOfferOf`; the calendar since
 *   27.12.2026, `listCalendarOfferOf`), so a reader never chooses between
 *   two of nearly the same content: with filters set „Fristen dieser
 *   gefilterten Liste abonnieren" and „Diese gefilterte Liste abonnieren",
 *   else the source's own („Fristen des Bundes", „Entwürfe des Bundes"),
 *   and of a ministry chosen alone (`ministry`) its calendar. Where the
 *   filtered list can hold no Frist, the calendar stays the source's and
 *   opens with „Alle". `/laender/alle` has no source of its own (one
 *   source, one subscription, 25.10.2026), so its lines are its list's,
 *   filtered or whole. A third, quiet line „Weitere Kalender und Feeds"
 *   leads to `/abonnieren`, at the list's own section there: it belongs to
 *   neither kind.
 * - neither line (the home page; a Land whose drafts are not read, while no
 *   filter is set): one link to `/abonnieren`. Several sources times three
 *   links do not fit a line, and the page says what a reader who has never
 *   subscribed to anything needs to know.
 * Before 11.12.2026, one fold with all eleven sources stood on every page:
 * its summary read as „Weiterlesen", black, and opened onto 33 links. A
 * fold of this page's links was weighed again on 22.12.2026 and rejected:
 * it hides the selection's feed in the moment a reader has just filtered.
 *
 * Where the list's span has ended, the feed's line says there is none
 * (`feed.kind === 'closed'`): nothing new would arrive. In the page's head,
 * not under the count line: subscribing belongs to the head (02.10.2026,
 * `DraftListView`), outside every live region. `/feed.xml?ressort=`, the
 * ministry's feed until 22.12.2026, still answers for those subscribed to
 * it and is offered nowhere.
 */
import { type SourceCode, sourceSlug } from '#shared/utils/laender'
import { listCalendarOfferOf, type ListFeedOffer } from '#shared/utils/draftList/feedOffer'
import { feedUrlsOf, listCalendarUrlsOf, listFeedUrlOf } from '~/composables/useFeedUrls'
import { SUBSCRIBE_DE, SUBSCRIBE_PATH, subscribeFeedLabelDe, subscribeLineLabelDe } from '~/utils/subscribe'

const props = defineProps<{
  source?: SourceCode
  ministry?: string
  feed?: ListFeedOffer
  /** The section of `/abonnieren` the page link lands on, where the list has no source of its own (`/laender/alle`). */
  anchor?: string
}>()

const { siteUrl } = useRuntimeConfig().public
/* The calendar's line: the list's own, else the source's, or on the Bund's
 * list the chosen ministry's (11.12.2026). None without a source where the
 * list has none, and none on the home page. */
const calendarLine = computed(() => {
  const ministry = props.source === 'bund' ? props.ministry || undefined : undefined
  const offer = listCalendarOfferOf(props.feed ?? { kind: 'none' }, ministry)
  if (offer.kind === 'list') {
    return { ...listCalendarUrlsOf(siteUrl, offer.query), label: offer.whole ? SUBSCRIBE_DE.listCalendarWhole : SUBSCRIBE_DE.listCalendar }
  }
  return props.source
    ? { ...feedUrlsOf(siteUrl, props.source, ministry), label: subscribeLineLabelDe(props.source, ministry, offer.all) }
    : null
})
const closed = computed(() => props.feed?.kind === 'closed')
/* The feed's line: the selection's feed where filters are set, else on a
 * source's list the source's own, on `/laender/alle` the whole list's.
 * None where the span has ended, and none on the home page. */
const feedLine = computed(() => {
  if (props.feed?.kind === 'link') {
    return { href: listFeedUrlOf(props.feed.query), label: props.feed.whole ? SUBSCRIBE_DE.listFeedWhole : SUBSCRIBE_DE.listFeed }
  }
  if (props.source && !closed.value) return { href: feedUrlsOf(siteUrl, props.source).feedUrl, label: subscribeFeedLabelDe(props.source) }
  return null
})
/** Where the page link lands: the source's row, else the page's own section, else the top. */
const pageLink = computed(() => {
  const anchor = props.source ? sourceSlug(props.source) : props.anchor
  return anchor ? { path: SUBSCRIBE_PATH, hash: `#${anchor}` } : SUBSCRIBE_PATH
})
</script>

<template>
  <div>
    <!-- One root, the comments inside it: a comment beside the root makes
         a fragment in dev, and the caller's class then reaches the client
         and not the server (a hydration mismatch). -->
    <!-- Links set apart by a gap, not a dot (29.11.2026): the underline
         already marks where a link ends (`docs/decisions/ui.md`); the last,
         „Weitere Kalender und Feeds →", is quiet and keeps the row's regular
         weight, set apart by the gap and its arrow (11.12.2026). The
         targets are layout, not `tap-target` (29.11.2026): its negative
         margins let a wrapped line's targets cover the lower half of the
         line above and take its clicks. -->
    <!-- Two columns, the icon and the line (22.12.2026): a line that
         wraps on a phone stays under its words, not under its icon. -->
    <div v-if="calendarLine || feedLine || closed" class="grid grid-cols-[auto_1fr] gap-x-2 text-sm">
      <template v-if="calendarLine">
        <span class="flex min-h-target items-center self-start">
          <UIcon name="i-lucide-calendar-plus" class="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
        </span>
        <p class="flex flex-wrap items-center gap-x-4">
          <span class="inline-flex min-h-target items-center font-medium text-ink">{{ calendarLine.label }}:</span>
          <!-- A plain <a>, not ExternalLink: `webcal://` opens no page. The
             operating system hands it to Apple Calendar or Outlook and the tab
             stays here, so `_blank` would only leave an empty tab behind
             (Chrome), and „neues Fenster" and the ↗ would announce a window
             that never opens. Google and RSS are pages. -->
          <a :href="calendarLine.webcalUrl" class="inline-flex min-h-target items-center link-inline">{{ SUBSCRIBE_DE.apple }}</a>
          <ExternalLink :href="calendarLine.googleCalUrl" class="inline-flex min-h-target items-center link-inline">{{ SUBSCRIBE_DE.google }}</ExternalLink>
        </p>
      </template>
      <!-- The feed's line: its label says what it follows, its link how. -->
      <span class="flex min-h-target items-center self-start">
        <UIcon name="i-lucide-rss" class="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
      </span>
      <p class="flex flex-wrap items-center gap-x-4">
        <template v-if="feedLine">
          <span class="inline-flex min-h-target items-center font-medium text-ink">{{ feedLine.label }}:</span>
          <ExternalLink :href="feedLine.href" class="inline-flex min-h-target items-center link-inline">{{ SUBSCRIBE_DE.feedLink }}</ExternalLink>
        </template>
        <!-- No link where nothing new can arrive, and no silence either. -->
        <span v-else class="py-2 text-ink-muted">{{ SUBSCRIBE_DE.listFeedClosed }}</span>
      </p>
      <!-- The way to every other subscription, in the column of the
           lines' words: it belongs to neither kind. -->
      <NuxtLink
        :to="pageLink"
        class="col-start-2 inline-flex min-h-target items-center justify-self-start link-quiet"
      >{{ SUBSCRIBE_DE.more }} →</NuxtLink>
    </div>
    <!-- Blue and standalone: subscribing is something to do (`docs/decisions/ui.md`, two hues). -->
    <NuxtLink
      v-else
      :to="pageLink"
      class="inline-flex min-h-target items-center gap-2 text-sm link-nav"
    >
      <UIcon name="i-lucide-calendar-plus" class="size-4 shrink-0" aria-hidden="true" />
      {{ SUBSCRIBE_DE.link }}
    </NuxtLink>
  </div>
</template>
