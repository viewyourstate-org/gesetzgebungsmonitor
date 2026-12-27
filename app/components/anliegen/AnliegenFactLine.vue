<script setup lang="ts">
/**
 * The facts of one row of a step's section as one line, with their links;
 * the rail's line is plain and takes `FactLine` itself. FactLine's grammar:
 * each fact breaks whole, and the dot opens the fact after it, so no line
 * ends on one (29.11.2026).
 */
import type { AnliegenFact } from '~/utils/anliegenView'

defineProps<{ facts: readonly AnliegenFact[] }>()
</script>

<template>
  <span>
    <template v-for="(fact, i) in facts" :key="i">
      <span class="inline-block"><template v-if="i > 0">·&nbsp;</template><AnliegenFactText :fact="fact" /></span>{{ ' ' }}
    </template>
  </span>
</template>
