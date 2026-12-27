<script setup lang="ts">
import { type EntryPath, dotShapeOf, entryPathDe, lineShapeOf } from '~/utils/entryPath'

/**
 * How far a row's item got and which way it took: the rail of its page
 * (`SpineRail`) lying down, 8 px a dot, without names, facts or links. The
 * row is the link, and the label under the strip says the state in words.
 *
 * TWO RINGS OF THE RAIL ARE CHANGED FOR THE GROUND. The rail stands on
 * white, the strip on the Stand box's washes, where the rail's `baseline`
 * ring falls under 3:1 (`tests/entryPath.test.ts` computes it). So a hollow
 * dot has an ink ring, half as thick as the marked dot's: yellow against
 * white alone would not part the two.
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
  <!-- `inline-flex` in a line of fixed height: the strip follows the box's
       inherited `text-align`, as the words under it do. -->
  <div class="mb-1.5 h-2 leading-none">
    <span class="inline-flex items-center align-top" aria-hidden="true">
      <template v-for="m in marks" :key="m.id">
        <span class="size-2 shrink-0 rounded-full" :class="m.dot" />
        <span v-if="m.line" class="h-0.5 w-1.5 shrink-0" :class="m.line" />
      </template>
    </span>
    <span class="sr-only">{{ entryPathDe(path) }}</span>
  </div>
</template>
