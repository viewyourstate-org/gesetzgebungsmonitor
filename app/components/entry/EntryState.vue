<script setup lang="ts">
import { deadlineGroundClass } from '~/utils/deadlines'
import { type NewMark, standLineOf } from '~/utils/entryNew'
import type { EntryPath } from '~/utils/entryPath'
import type { EntryState } from '~/utils/entryView'

/**
 * Zone 4 — „wo steht es", as ONE box: the state, and beneath it what pins it
 * down; one more line where a citation carries its day (18.12.2026). Above
 * them the way to it: a strip of dots (`path`, `EntryPathStrip`) and beside
 * it the name of the station its yellow dot marks (27.12.2026, maintainer),
 * on every row whose page has a station bar; what the row cannot prove is
 * drawn as unknown. Without a way, and without news, the box starts with
 * the state.
 *
 * „NEU" STANDS HERE, BESIDE THE STATION IT IS ABOUT (27.12.2026, maintainer),
 * on a row whose current station was reached inside the last week. Until
 * then it was a chip in zone 2 at the left that named the station itself
 * („Neu: Begutachtung"), the one thing about a row's state that did not
 * stand in this box. The rule of 03.10.2026, that „Neu" always names its
 * station, is kept by the name beside it, seen and heard („Neu:
 * Begutachtung"). Every station since that day, not only a Begutachtung that
 * began: what arrived as a Vorlage or became law this week is the same
 * question, and a win is as visible as a shelving (framing rule). What the
 * chip says and beside which name is decided in `standLineOf`, not here; a
 * row without a strip has the chip and the word of what is new.
 *
 * WHY A MARKER AND NOT A LIST: „was ist seit meinem letzten Besuch
 * dazugekommen" is a real question, but its rows are the rows the open list
 * already holds — a second list would show them twice. The marker travels
 * with the row, so it works in every list that renders one. Colour without a
 * word would break the design rule, and the date alone is not scannable.
 *
 * THE CHIP IS THE MARKED DOT WITH A WORD IN IT: `mark` inside an ink edge,
 * so the two read as one sign. The highlighter, because „Neu" says „look at
 * this" (theme.css); not blue, which means „you can do something here", and
 * the chip is no target. The ink edge carries it on all four grounds, where
 * the yellow alone stays under 3:1 (`tests/entryStateBox.test.ts` computes
 * both); `mark-wash` without an edge, the chip's look in zone 2, was made
 * for the white row.
 *
 * ONE COMPONENT FOR EVERY STATE. It replaces `DeadlineBlock`, `StationBlock`
 * and `OutcomeChip`, all three of which claimed to share "the same two-line
 * anatomy" and did not.
 *
 * THE BOX ALWAYS STANDS (correction of 18.09.2026): only the FILLING varies,
 * never the form — the silhouette is the same over all 336 rows, and it
 * encloses EVERY line, because „Kundgemacht" and „BGBl. I Nr. 69/2026" are
 * one statement and its Fundstelle.
 *
 * THE FILLING: urgency gets colour (red ≤3 days, orange ≤7, pale blue for an
 * open window without haste — blue being "you can do something here",
 * main.css), everything closed gets the same grey —
 * highlighting success or muting silence would both be a verdict (framing
 * rule). Rejected: `mark-wash` (yellow), the highlighter, whose
 * job in lists is „Neu", and which would be 84 yellow boxes on
 * `/entwuerfe?station=bgbl`; a larger size for the running countdown, a
 * second carrier of what the colour already says; a dot beside the label, a
 * third one (the strip's dots carry the way, never the urgency).
 * „Noch 3 Tage" says the urgency in words, so meaning never rides on colour
 * alone (WCAG 1.4.1).
 *
 * EVERY LINE IN `text-ink`, not `ink-secondary`: on a wash only ink stays AAA
 * — secondary lands at 6,0:1, muted at 5,6:1 (tokens in `main.css`). The
 * hierarchy between the lines is carried by SIZE instead.
 *
 * `actionable` stays in the model although this component no longer reads it:
 * it is the semantic fact („hier geht noch etwas") and does not coincide with
 * `tone` — a Frist still carried as active upstream but expired arrives as
 * `inactive` AND actionable (`deadlineTone`'s stale-data guard).
 */
const props = defineProps<{
  state: EntryState
  path?: EntryPath | null
  /** What the row reached this week (`EntryView.newMark`). */
  newMark?: NewMark | null
}>()

const line = computed(() => standLineOf(props.path, props.newMark))
</script>

<template>
  <!-- NO alignment of its own: `text-align` is inherited from the caller.
       Below `sm` the card is left-aligned, above it right, and the dense row
       always right — an `align` prop would have to name each of those cases
       again where inheritance already knows it. The first line's order is
       inherited the same way (`stand-flow`, main.css). -->
  <div class="rounded-lg px-2.5 py-1.5" :class="deadlineGroundClass[state.tone]">
    <!-- The strip at the box's aligned edge, the name beside it, the chip on
         the name's far side. Too long for the column, the line wraps and the
         strip stays on top: it is last in the DOM, so that the name is heard
         before the way, and `wrap-reverse` lays the last line uppermost. -->
    <div v-if="line" class="mb-1 stand-flow flex-wrap-reverse items-center gap-x-1.5 gap-y-1 text-xs leading-tight text-ink">
      <div v-if="line.name" class="stand-flow flex-wrap items-center gap-1">
        <span v-if="line.chip" class="rounded-sm border border-ink bg-mark px-1 text-[11px] font-medium">{{ line.chip }}<span class="sr-only">{{ line.chip === 'Neu' ? ': ' : '. ' }}</span></span>
        <span>{{ line.name }}<span class="sr-only">. </span></span>
      </div>
      <EntryPathStrip v-if="path" :path="path" />
    </div>
    <!-- Wrapping is allowed since the pill went: „Bisher keine
         Regierungsvorlage" and „Stellungnahme möglich" run onto two lines in
         the md column and stay whole. The short forms they used to need
         („Bisher keine Vorlage", „Im Parlament") were owed to
         `whitespace-nowrap` — and „Vorlage" alone is ambiguous in a list that
         also carries Regierungsvorlagen. -->
    <p class="text-sm font-medium leading-tight tabular-nums text-ink">
      {{ state.label }}
    </p>
    <p v-if="state.detail" class="mt-0.5 text-xs leading-tight text-ink">
      {{ state.detail }}
    </p>
    <!-- The citation's day, a line of its own and no dot (maintainer,
         18.12.2026): „BGBl. I Nr. 41/2025" over „24.07.2025". -->
    <p v-if="state.day" class="mt-0.5 text-xs leading-tight tabular-nums text-ink">
      {{ state.day }}
    </p>
  </div>
</template>
