<script setup lang="ts">
/**
 * The page's chapters in the margin beside a detail page's column, in view
 * while the reader scrolls: the state card's rail is the overview and
 * scrolls away, and a chapter with a comparison is many screens long.
 * Navigation only, so a link says its chapter's heading and nothing else.
 *
 * `DetailPage` draws it and each `DetailSection` registers itself
 * (`DETAIL_CHAPTERS`), so no page writes a line for it and none can forget
 * a chapter. Below two chapters there is nothing to choose, and no nav.
 *
 * DRAWN IN THE BROWSER ONLY. It stands before the chapters, which are not
 * set up yet while the server writes this place; they register once they
 * are mounted. Nothing in the page moves when it appears, since it stands
 * outside the column, and without JavaScript the rail leads to the same
 * places.
 *
 * WHERE. From `xl` (1280 px) up, `display: none` below. The margin there is
 * 256 px, 247 beside a 17 px scrollbar; the box takes 224 of them, 32 of
 * which are the gap to the column, so 23 px stay free at the window's edge.
 * It sticks 24 px under the window's top, a chapter's scroll margin: after
 * a jump the label and the chapter's heading start at one height.
 *
 * The chapter in view is ink, medium and has a bar: selection is ink, never
 * colour alone (`docs/decisions/ui.md`). Contrast on the page's ground: ink
 * 17.0:1, ink-secondary 8.2:1.
 */
import { inPageOrder } from '~/utils/chapterNav'
import type { Chapter } from '~/utils/detailChapters'

const props = defineProps<{ chapters: ReadonlySet<Chapter> }>()

const LABEL_DE = 'Auf dieser Seite'

const ordered = computed(() => inPageOrder(props.chapters))
const current = useChapterInView(ordered)
</script>

<template>
  <div v-if="ordered.length > 1" class="absolute inset-y-0 right-full hidden w-56 pr-8 xl:block">
    <!-- `-m-1 p-1`: a box that scrolls clips, and the links' focus ring reaches 4 px past them. -->
    <nav :aria-label="LABEL_DE" class="sticky top-5 -m-1 max-h-[calc(100dvh-2.5rem)] overflow-y-auto p-1">
      <!-- The face of a label over a list (`ColumnHeader`). Hidden: the nav's name says it. -->
      <p aria-hidden="true" class="pb-1 pl-3 text-xs font-medium uppercase tracking-wide text-ink-muted">{{ LABEL_DE }}</p>
      <ol>
        <li v-for="chapter in ordered" :key="chapter.id" class="relative">
          <span v-if="chapter === current" class="absolute inset-y-1.5 left-0 w-0.5 bg-ink forced-colors:bg-[CanvasText]" aria-hidden="true" />
          <a
            :href="`#${chapter.id}`"
            :aria-current="chapter === current ? 'location' : undefined"
            class="flex min-h-target items-center rounded py-1.5 pl-3 text-sm leading-snug underline-offset-2 hover:underline hover:decoration-2"
            :class="chapter === current ? 'font-medium text-ink' : 'text-ink-secondary'"
          >{{ chapter.heading }}</a>
        </li>
      </ol>
    </nav>
  </div>
</template>
