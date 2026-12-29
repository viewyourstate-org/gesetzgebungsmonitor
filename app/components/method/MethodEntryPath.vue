<!--
  What the dots over a row's title say (`EntryPathStrip`): the legend for
  everyone who sees them, since a screen reader hears each station's state in
  words (`entryPathDe`) and the eye had only the marks (branch review,
  28.12.2026: the dotted line meant „unbekannt" to the ear alone). One entry
  of a `<dl>`, in the Methode of every full list that draws the strip and of
  the decided Anträge on `/bund`, with the word that list has for its rows.
  A fold of rows on a detail page or behind a figure has none: its Methode
  explains a figure (maintainer, 29.12.2026). An unknown station is an
  empty dot too, so the sentence on the dotted line names the dot it means.
-->
<script setup lang="ts">
/** What a row is on its list, in the two cases the sentences need. */
const NOUN = {
  entwurf: { der: 'der Entwurf', des: 'des Entwurfs' },
  anliegen: { der: 'das Anliegen', des: 'des Anliegens' },
  vorhaben: { der: 'das Vorhaben', des: 'des Vorhabens' },
  initiative: { der: 'die Initiative', des: 'der Initiative' },
  richtlinie: { der: 'die Richtlinie', des: 'der Richtlinie' },
  rechtsakt: { der: 'der Rechtsakt', des: 'des Rechtsakts' },
} as const

const props = defineProps<{ item: keyof typeof NOUN }>()
const noun = computed(() => NOUN[props.item])
</script>

<template>
  <div>
    <dt>Die Punkte über dem Titel</dt>
    <dd>
      Jeder Punkt ist eine Station auf dem Weg {{ noun.des }}. Schwarz heißt
      erreicht. Gelb zeigt, wo {{ noun.der }} steht; der Name der Station
      steht daneben. Leer heißt nicht erreicht. Ein leerer Punkt an einer
      gepunkteten Linie heißt: Ob {{ noun.der }} an dieser Station war, kann
      der Monitor nicht belegen. Was an jeder Station geschah, zeigt die
      Seite {{ noun.des }}.
    </dd>
  </div>
</template>
