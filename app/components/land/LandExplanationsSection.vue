<script setup lang="ts">
/**
 * „Was das Land begründet" — the general part of a Land's Erläuterungen
 * (23.10.2026), as „Was das Ministerium begründet" shows the ministry's on the
 * Ministerialentwurf's page (`ExplanationsSection`), and for the same reason:
 * a reader's relevance check starts with what the law is for.
 *
 * The Land's paragraphs in the Land's order, read from its PDF
 * (`laender/landExplanations.ts`); the monitor decides only where to fold.
 * The particular part stands at the §§ of „Was ändert der Entwurf?".
 *
 * Lazy and client-side like the comparisons: a PDF parse the page must not
 * wait for. The request is shared with the comparison above it.
 */
import type { LandCode, LandExplanationsResponse } from '#shared/types'
import { landExplanationsKey } from '#shared/utils/laender'
import { foldByBudget } from '~/utils/foldByBudget'
import { landReasonCounts } from '~/utils/landReasons'
import { reasonsNotShownDe } from '~/utils/reasonsNotShown'

const props = defineProps<{
  land: LandCode
  number: string
  /** Whether the page holds the Land's Textgegenüberstellung against the law in force, at whose §§ the particular part stands. */
  hasComparison: boolean
}>()

/* Keyed, so the Textgegenüberstellung's request is this one (`landExplanationsKey`). */
const { data, status } = useFetch<LandExplanationsResponse>(
  () => `/api/laender/${props.land}/${props.number}/erlaeuterungen`,
  { key: () => landExplanationsKey(props.land, props.number), lazy: true, server: false, dedupe: 'defer' },
)

interface Item {
  kind: 'heading' | 'text'
  text: string
}
const items = computed<Item[]>(() =>
  (data.value?.general ?? []).flatMap((p) => [
    ...(p.heading ? [{ kind: 'heading' as const, text: p.heading }] : []),
    ...p.text.map((t) => ({ kind: 'text' as const, text: t })),
  ]))

/* What of the particular part the page shows nowhere, in the words of the ministry's section. An entry that names a § always has a place at a comparison
   that is shown (`landReasonPlaces`); of one that is not, the comparison says it itself (`REASONS_GONE_WITH_COMPARISON_DE`). */
const notShown = computed(() => {
  if (!data.value?.available) return null
  const { placed, unplaced } = landReasonCounts(data.value.particular)
  return reasonsNotShownDe({ placed, unplaced: unplaced && data.value.draftUnread ? null : unplaced, shown: props.hasComparison })
})

/* The same budget as the ministry's: the first paragraphs shown, the rest one click away. */
const BUDGET = 1400
const fold = computed(() => foldByBudget(items.value, BUDGET))
const foldedParagraphs = computed(() => fold.value.folded.filter((i) => i.kind === 'text').length)
</script>

<template>
  <PageSubsection id="erlaeuterungen" heading="Was das Land begründet">
    <p v-if="status === 'pending' || status === 'idle'" class="text-sm text-ink-muted">
      Die Erläuterungen werden geladen …
    </p>
    <GapNote v-else-if="status === 'error' || !data" kind="unavailable" text="die Erläuterungen." class="text-sm text-ink-secondary" />
    <!-- What the monitor cannot read, a person can: the gap and the document looked in, one row (`ExplanationsGapRow`). -->
    <template v-else-if="!data.available || !items.length">
      <ExplanationsGapRow
        :reason="data.unavailableReason ?? 'Nicht lesbar: Einen allgemeinen Teil der Erläuterungen fand der Monitor nicht.'"
        :document="data.document"
      />
      <GapNote v-if="notShown" :text="notShown" class="mt-3 text-sm text-ink-secondary" />
    </template>
    <template v-else>
      <p v-if="!data.labelled" class="mb-3 text-sm text-ink-muted">
        Das Land gliedert diese Erläuterungen nicht selbst; wo der allgemeine Teil endet, haben wir abgegrenzt.
      </p>
      <template v-for="(item, i) in fold.visible" :key="i">
        <h4 v-if="item.kind === 'heading'" class="mt-5 text-sm font-semibold text-ink first:mt-0">{{ item.text }}</h4>
        <p v-else class="mt-3 leading-relaxed text-ink-secondary first:mt-0">{{ item.text }}</p>
      </template>
      <Disclosure v-if="fold.folded.length" size="sm" tone="ink" class="mt-3">
        <template #summary>
          <span class="group-open/disclosure:hidden">Weiterlesen – noch {{ foldedParagraphs }} {{ foldedParagraphs === 1 ? 'Absatz' : 'Absätze' }}</span>
          <span class="hidden group-open/disclosure:inline">Weniger anzeigen</span>
        </template>
        <div class="pb-2">
          <template v-for="(item, i) in fold.folded" :key="i">
            <h4 v-if="item.kind === 'heading'" class="mt-5 text-sm font-semibold text-ink">{{ item.text }}</h4>
            <p v-else class="mt-3 leading-relaxed text-ink-secondary">{{ item.text }}</p>
          </template>
        </div>
      </Disclosure>
      <GapNote v-if="notShown" :text="notShown" class="mt-4 text-sm text-ink-secondary" />
      <SectionCredits :sources="[]" :marked="false">
        <span>{{ data.publisher }}: <ExternalLink v-if="data.document" :href="data.document.url" class="link-muted">{{ data.document.label }}</ExternalLink></span>
      </SectionCredits>
    </template>
  </PageSubsection>
</template>
