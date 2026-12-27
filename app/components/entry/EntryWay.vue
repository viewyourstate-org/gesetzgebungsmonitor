<script setup lang="ts">
import { type NewMark, standLineOf } from '~/utils/entryNew'
import type { EntryPath } from '~/utils/entryPath'

/**
 * The way a list's row took, at the row's top left above its title
 * (27.12.2026, maintainer): the strip of dots (`EntryPathStrip`), the name
 * of the station its yellow dot marks, and „Neu" behind that name. On the
 * row's own ground; the box at the row's right says the state
 * (`EntryState`). Nothing at all where the row has neither a way nor news.
 *
 * THE STRIP OPENS THE LINE, AT THE TITLE'S EDGE, so the strips of a list
 * start under each other. „Neu" in front of it would push in exactly the new
 * rows' strips.
 *
 * „NEU" STANDS BEHIND THE STATION IT IS ABOUT (27.12.2026, maintainer), on a
 * row whose current station was reached inside the last week. The rule of
 * 03.10.2026, that „Neu" always names its station, is kept by the name beside
 * it, seen („Begutachtung", then „Neu") and heard („Neu: Begutachtung").
 * Every station, not only a Begutachtung that began: what arrived as a
 * Vorlage or became law this week is the same question, and a win is as
 * visible as a shelving (framing rule). What the chip says and beside which
 * name is decided in `standLineOf`, not here; a row without a strip has the
 * word of what is new and the chip.
 *
 * WHY A MARKER AND NOT A LIST: „was ist seit meinem letzten Besuch
 * dazugekommen" is a real question, but its rows are the rows the open list
 * already holds — a second list would show them twice. The marker travels
 * with the row, so it works in every list that renders one. Colour without a
 * word would break the design rule, and the date alone is not scannable.
 *
 * THE CHIP WEARS THE MARKED DOT'S YELLOW AND NO EDGE (27.12.2026,
 * maintainer): `mark`, the highlighter, because „Neu" says „look at this"
 * (theme.css); not blue, which means „you can do something here", and the
 * chip is no target. The word says it, at 13:1 on the yellow
 * (`tests/entryStateBox.test.ts` computes it); the fill is a highlight and
 * no boundary a reader has to make out, so it owes no 3:1 against the row.
 * Rejected: an ink edge around it, which read as a button and was the
 * loudest thing in the row; `mark-wash`, the pale yellow, on which three
 * letters barely part from the white row (1.1:1) and whose fill has the
 * hovered row's own lightness.
 */
const props = defineProps<{
  path?: EntryPath | null
  /** What the row reached this week (`EntryView.newMark`). */
  newMark?: NewMark | null
}>()

const line = computed(() => standLineOf(props.path, props.newMark))
</script>

<template>
  <!-- To the eye: strip, name, chip. In the DOM: chip, name, strip, so that a
       screen reader hears „Neu: Begutachtung." before the way's description.
       A name too long for the line wraps; the dots never shrink. -->
  <div v-if="line" class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-tight text-ink">
    <span v-if="line.chip" class="order-last rounded-sm bg-mark px-1 py-px text-[11px] font-medium">{{ line.chip }}<span class="sr-only">{{ line.chip === 'Neu' ? ': ' : '. ' }}</span></span>
    <span v-if="line.name">{{ line.name }}<span class="sr-only">. </span></span>
    <EntryPathStrip v-if="path" :path="path" class="order-first" />
  </div>
</template>
