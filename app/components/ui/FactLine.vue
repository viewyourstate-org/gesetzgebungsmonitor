<script setup lang="ts">
/**
 * A line of facts joined by „ · ", which breaks between the facts rather
 * than inside one.
 *
 * As a joined string the browser broke wherever the line ran out, and on a
 * phone that was usually mid-fact: „noch vor Fristende · 9 / Stellungnahmen"
 * on the spine, and over the comparison when a status line stood there
 * (measured at 390 px, 30.09.2026). Each fact is an
 * `inline-block` now: one that does not fit the rest of the line moves to
 * the next one whole, and one longer than a whole line still wraps inside
 * itself — `nowrap` would have scrolled the page sideways there, and some of
 * these facts are sentences.
 *
 * The dot opens the fact after it (no-break space after it), so it moves to
 * the next line with that fact and no line ends on one (29.11.2026,
 * maintainer; until then it closed the fact before it, so that no line
 * started with one, and a wrapped line ended on a dangling „·"). A slot, if
 * given, stands after the last fact as one more — a link, typically — and
 * takes its dot the same way.
 *
 * `day`, on the rails (`RailLine`), stands before the first fact in the
 * facts' own ink and size, its digits of one width, so the days of lines
 * under each other end on one edge; the first fact then takes a dot too.
 * That first fact runs on behind the day and may wrap inside itself: as a
 * block of its own it moved down whole on a phone wherever it did not fit
 * the rest of the line, and the day stood alone on its line. Without a day
 * the line starts with its facts.
 */
defineProps<{
  parts: readonly string[]
  day?: string | null
}>()

const slots = defineSlots<{ default?: () => unknown }>()
</script>

<template>
  <template v-if="day"><span class="whitespace-nowrap tabular-nums">{{ day }}</span><template v-if="parts.length">&nbsp;·&nbsp;{{ parts[0] }}</template>{{ ' ' }}</template>
  <template v-for="(part, i) in parts" :key="i">
    <template v-if="!day || i > 0"><span class="inline-block"><template v-if="i > 0">·&nbsp;</template>{{ part }}</span>{{ ' ' }}</template>
  </template>
  <span v-if="slots.default" class="inline-block"><template v-if="day || parts.length">·&nbsp;</template><slot /></span>
</template>
