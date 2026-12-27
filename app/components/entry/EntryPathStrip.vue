<script setup lang="ts">
import { type EntryPath, dotShapeOf, entryPathDe, lineShapeOf } from '~/utils/entryPath'

/**
 * How far a row's item got and which way it took: the rail of its page
 * (`SpineRail`) lying down, 8 px a dot, without facts or links, and one
 * name: the marked dot's, which `EntryWay` sets beside the strip
 * (27.12.2026). The row is the link, and the box at its right says the
 * state in words (`EntryState`).
 *
 * TWO RINGS OF THE RAIL ARE CHANGED FOR THE SIZE. The strip lies on the
 * row's own ground, white or the page's, at rest and hovered, and the rail's
 * `baseline` ring stays under 3:1 on each of them
 * (`tests/entryPath.test.ts` computes it): at 8 px a dot's ring is all that
 * sets it off. So a hollow dot has an ink ring, half as thick as the marked
 * dot's: yellow against white alone would not part the two.
 *
 * No hue and no shape for how it ended: a law and a draft whose period ran
 * out are drawn with the same marks (`docs/decisions/framing.md`).
 */
const props = defineProps<{ path: EntryPath }>()

const DOT = {
  marked: 'border-2 border-ink bg-mark',
  reached: 'bg-ink',
  hollow: 'border border-ink bg-surface',
} as const
/** A dashed line is a border: the same 2 px high box as the other two. */
const LINE = {
  reached: 'bg-ink',
  pale: 'bg-baseline',
  unknown: 'border-t-2 border-dotted border-ink-muted',
} as const

const marks = computed(() => props.path.map((dot, i) => {
  const next = props.path[i + 1]
  return { id: dot.id, dot: DOT[dotShapeOf(dot)], line: next ? LINE[lineShapeOf(dot, next)] : null }
}))
</script>

<template>
  <!-- Where it stands on its line is the line's business (`EntryWay`). -->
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
