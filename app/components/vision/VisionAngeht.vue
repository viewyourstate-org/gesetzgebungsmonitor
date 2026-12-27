<script setup lang="ts">
/**
 * „Warum das alle angeht" (27.12.2026): three thoughts, each a row with its
 * name beside its text, as the rows of „Was kann ich tun?" stand
 * (`VisionMitmachen`), on a white sheet and not on blue, because there is
 * nothing to do here.
 */
import { VISION_ANGEHT_DE as DE } from '~/utils/visionTexte'
import { VISION_ZEILE_CLASS } from '~/utils/visionZeilen'
</script>

<template>
  <div class="mt-6 divide-y divide-hairline rounded-xl border border-hairline bg-surface">
    <section v-for="p in DE.punkte" :key="p.heading" :class="VISION_ZEILE_CLASS">
      <h3 class="card-heading">{{ p.heading }}</h3>
      <p class="text-ink-secondary"><VisionText :text="p.text" /></p>
    </section>
  </div>
</template>
