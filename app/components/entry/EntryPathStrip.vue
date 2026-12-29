<script setup lang="ts">
import { type EntryPath, dotShapeOf, entryPathDe, lineShapeOf } from '~/utils/entryPath'
import { RAIL_DOT_SMALL, RAIL_SEGMENT_SMALL } from '~/utils/railMarks'

/**
 * How far a row's item got and which way it took: the rail of its page
 * (`SpineRail`) lying down, 8 px a dot, without facts or links, and one
 * name: the marked dot's, which `EntryPathLine` sets beside the strip
 * (27.12.2026). The row is the link, and the box at its right says the
 * state in words (`EntryState`).
 *
 * The marks are the rail's in small, and what the size changes in them has
 * its reason there (`RAIL_DOT_SMALL`).
 *
 * No hue and no shape for how it ended: a law and a draft whose period ran
 * out are drawn with the same marks (`docs/decisions/framing.md`).
 */
const props = defineProps<{ path: EntryPath }>()

const marks = computed(() => props.path.map((dot, i) => {
  const next = props.path[i + 1]
  return { id: dot.id, dot: RAIL_DOT_SMALL[dotShapeOf(dot)], line: next ? RAIL_SEGMENT_SMALL[lineShapeOf(dot, next)] : null }
}))
</script>

<template>
  <!-- Where it stands on its line is the line's business (`EntryPathLine`). -->
  <div class="flex shrink-0">
    <span class="flex items-center" aria-hidden="true">
      <template v-for="m in marks" :key="m.id">
        <span class="size-2 shrink-0 rounded-full" :class="m.dot" />
        <span v-if="m.line" class="h-0.5 w-1.5 shrink-0" :class="m.line" />
      </template>
    </span>
    <span class="sr-only">{{ entryPathDe(path) }}</span>
  </div>
</template>
