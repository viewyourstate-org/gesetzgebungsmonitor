<script setup lang="ts">
/**
 * The state card's rail in small, in the margin beside a detail page's
 * column, once the card has scrolled away: a chapter with a comparison is
 * many screens long, and the rail is the page's overview. Each station with
 * its dot, the line into the next and its name, linked where the card links
 * it; no day, no fact, no step of Parliament.
 *
 * It listed the chapters' headings for a few hours of 27.12.2026, from the
 * page's top on, beside a card that said nearly the same (maintainer).
 *
 * NO PAGE WRITES A LINE FOR IT. `DetailPage` draws it, the rail hands over
 * its marks (`useDetailRail`), each `DetailSection` registers itself
 * (`DETAIL_CHAPTERS`). The dots and segments are the card's own
 * (`railMarks.ts`), so the two cannot come apart. A card without a rail (a
 * RIS record that is no Verordnung) leaves the plain list of the chapters.
 *
 * TWO KINDS OF „HERE". The yellow dot says where the law stands and does not
 * move with the reader. Where the reader is, the name says: medium and ink.
 * The bar at the left that said it too stands on the plain list alone; it
 * would run along the stations' line.
 *
 * DARKER GREYS THAN THE CARD'S. The card stands on white and says every
 * state in words too; here the paper is darker and the dot is alone with it.
 * On paper the card's ring (`baseline`) has 1.6:1 and its pale line
 * (`hairline`) 1.2:1, under the 3:1 a mark with a meaning needs (WCAG
 * 1.4.11). So both greys are `fill-mid` here, 3.4:1; ink has 17.0:1. Text on
 * paper: ink 17.0:1, ink-secondary 8.5:1.
 *
 * SHOWN IN THE BROWSER ONLY, and hidden means not in the page: no tab stop,
 * nothing for a screen reader. Nothing in the page moves when it comes or
 * goes, since it stands outside the column, and without JavaScript the
 * card's rail leads to the same places.
 *
 * WHERE. From `xl` (1280 px) up, `display: none` below. The margin there is
 * 256 px, 247 beside a 17 px scrollbar; the box takes 224 of them, 32 of
 * which are the gap to the column, so 23 px stay free at the window's edge.
 * Below `xl` it does nothing either (`WIDE`, 28.12.2026): no list, no
 * observer, no listener. Until then a phone kept all of them for a box it
 * never shows.
 * It sticks 24 px under the window's top, a chapter's scroll margin: after
 * a jump the label and the chapter's heading start at one height.
 */
import { type NavRow, chapterNavRows, chapterNavShown, inPageOrder } from '~/utils/chapterNav'
import type { Chapter } from '~/utils/detailChapters'
import { RAIL_DOT, RAIL_SEGMENT, type RailMark } from '~/utils/railMarks'

const props = defineProps<{
  chapters: ReadonlySet<Chapter>
  /** The rail of the state card, asked for its marks here (`DetailPage`); null where it has none. */
  rail: (() => readonly RailMark[]) | null
  /** Stands where the page's head ends: the navigation shows once it has left the window. */
  headEnd: HTMLElement | null
}>()

const LABEL_DE = 'Auf dieser Seite'

/** Tailwind's `xl`, by which the box below is shown. In `rem` as there: a media query measures it by the browser's font size, not always 16 px. */
const WIDE = '(min-width: 80rem)'
/* Asked in the browser only, and before the two composables below start: their hooks run after this one. */
const wide = ref(false)
let query: MediaQueryList | null = null
const onWidth = () => { wide.value = query!.matches }
onMounted(() => {
  query = matchMedia(WIDE)
  onWidth()
  query.addEventListener('change', onWidth)
})
onBeforeUnmount(() => query?.removeEventListener('change', onWidth))

const ordered = computed(() => (wide.value ? inPageOrder(props.chapters) : null))
const current = useChapterInView(ordered)
const headPassed = useScrolledPast(() => (wide.value ? props.headEnd : null))
const shown = computed(() => chapterNavShown(ordered.value?.length ?? 0, headPassed.value))

const marks = computed(() => props.rail?.() ?? [])

/* Read once the page is drawn, not while it is: which chapter a station
   leads into is asked of the page, and the sub-section the rail links to can
   come with the very change that names it. */
const rows = shallowRef<NavRow<Chapter>[]>([])
watch([ordered, marks, shown, current], () => {
  rows.value = ordered.value ? chapterNavRows(marks.value, ordered.value, (chapter, id) => chapter.el.contains(document.getElementById(id))) : []
}, { flush: 'post' })

const plain = computed(() => marks.value.length === 0)
const inView = (row: NavRow<Chapter>) => row.chapter !== null && row.chapter === current.value
</script>

<template>
  <Transition
    enter-active-class="motion-safe:transition-opacity motion-safe:duration-150"
    enter-from-class="motion-safe:opacity-0"
    leave-active-class="motion-safe:transition-opacity motion-safe:duration-150"
    leave-to-class="motion-safe:opacity-0"
  >
    <div v-if="shown" class="absolute inset-y-0 right-full hidden w-56 pr-8 xl:block">
      <!-- `-m-1 p-1`: a box that scrolls clips, and the links' focus ring reaches 4 px past them. -->
      <nav :aria-label="LABEL_DE" class="sticky top-5 -m-1 max-h-[calc(100dvh-2.5rem)] overflow-y-auto p-1">
        <!-- The face of a label over a list (`ColumnHeader`). Hidden: the nav's name says it. -->
        <p aria-hidden="true" class="pb-1 text-xs font-medium uppercase tracking-wide text-ink-muted" :class="plain ? 'pl-3' : 'pl-1.5'">{{ LABEL_DE }}</p>
        <!-- `isolate`: a segment reaches over the next row, and a focused row lies over the segments. -->
        <ol class="isolate [--color-baseline:var(--color-fill-mid)] [--color-hairline:var(--color-fill-mid)]">
          <li v-for="(row, i) in rows" :key="row.key" class="relative" :class="!plain && i > 0 && !row.dot !== !rows[i - 1]!.dot ? 'mt-2' : undefined">
            <span v-if="plain && inView(row)" class="absolute inset-y-1.5 left-0 w-0.5 bg-ink forced-colors:bg-[CanvasText]" aria-hidden="true" />
            <!-- From this dot's lower edge to the next one's upper edge; both are constants of the row's top, so a name may wrap. -->
            <span v-if="row.segment" aria-hidden="true" class="pointer-events-none absolute top-5.75 -bottom-3.25 left-2.5 z-10 w-0.5" :class="RAIL_SEGMENT[row.segment]" />
            <component
              :is="row.href ? 'a' : 'span'"
              :href="row.href ?? undefined"
              :aria-current="row.href && inView(row) ? 'location' : undefined"
              class="relative flex min-h-target gap-2.5 rounded py-2 pr-1.5 text-sm leading-5"
              :class="[
                plain ? 'pl-3' : row.dot ? 'pl-1.5' : 'pl-6.5',
                row.href ? 'underline-offset-2 hover:underline hover:decoration-2 focus-visible:z-20' : undefined,
                inView(row) ? 'font-medium text-ink' : 'text-ink-secondary',
              ]"
            >
              <span v-if="row.dot" aria-hidden="true" class="mt-1.25 box-border size-2.5 shrink-0 rounded-full border-2" :class="RAIL_DOT[row.dot]" />
              <span class="min-w-0">{{ row.name }}</span>
            </component>
          </li>
        </ol>
      </nav>
    </div>
  </Transition>
</template>
