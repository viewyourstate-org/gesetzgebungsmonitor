<script setup lang="ts">
/**
 * „Warum das alle angeht" (27.12.2026): three thoughts, each a row with its
 * name beside its text, as the rows of „Was kann ich tun?" stand
 * (`VisionMitmachen`), on the page's own ground because there is nothing to
 * do here.
 */
import { VISION_ANGEHT_DE as DE } from '~/utils/visionTexte'
</script>

<template>
  <!-- The wrapper keeps the prose section's list style off the box. -->
  <div>
    <div class="mt-6 divide-y divide-hairline rounded-xl border border-hairline bg-surface">
      <section v-for="p in DE.punkte" :key="p.heading" class="grid gap-x-6 gap-y-1 px-5 py-4 leading-relaxed sm:grid-cols-[14rem_minmax(0,1fr)]">
        <h3 class="card-heading">{{ p.heading }}</h3>
        <p class="text-ink-secondary"><VisionText :text="p.text" /></p>
      </section>
    </div>
  </div>
</template>
