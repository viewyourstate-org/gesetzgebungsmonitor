<!--
  „Gesetzestext seit der Einbringung" (18.12.2026, maintainer's decision;
  a committee's motion's too since 22.12.2026;
  `shared/utils/draftList/afterMoving.ts`): what is compared, what a count cannot tell,
  why there is no threshold, and the word „Trägerrakete" only as the
  Parliament's own, with its source. One entry of a `<dl>`: in the list's
  Methode (`MethodEntwurfsliste`, with the select's sentences, `list`) and
  under the decided Anträge on `/bund` (branch review, 19.12.2026), so the
  lines' method stands wherever the lines do.
-->
<script setup lang="ts">
import { AFTER_MOVING_PERIODS_DE, TRAEGERRAKETEN_SOURCE } from '~/utils/afterMoving'

defineProps<{
  /** In the list, with its select: say what stands under no value. */
  list?: boolean
}>()
</script>

<template>
  <div>
    <dt>„Gesetzestext seit der Einbringung“: was Ausschuss und Nationalrat am Gesetzestext eines Antrags geändert haben</dt>
    <dd>
      Bei einem beschlossenen oder kundgemachten Initiativantrag oder
      Ausschussantrag vergleicht der Monitor den Gesetzestext, wie der
      Antrag eingebracht wurde, mit dem letzten Text, den es dazu gibt: dem Bundesgesetzblatt, sonst dem Text,
      den der Nationalrat beschlossen hat, sonst dem des Ausschusses. Gezählt
      wird wie im Vergleich auf der Seite des Antrags.
      Die erste Zeile sagt, was der Antrag bei der Einbringung am geltenden
      Recht ändert: Sie zählt die Paragraphen der Textgegenüberstellung, die
      das Parlament zum Antrag veröffentlicht, mit denselben Vermerken wie
      unter „Was ändert der Entwurf?“ auf der Seite des Antrags, auch „nicht
      geprüft“, „nicht bestätigt“ und „nicht gezeigt“; was sie bedeuten,
      steht dort. Hat der Monitor zu einem Antrag keine Textgegenüberstellung
      gezählt, etwa weil er unter den Dokumenten des Parlaments keine fand
      oder weil sie sich nicht auslesen ließ, nennt die erste Zeile stattdessen, wie viele
      Änderungsanweisungen oder Paragraphen der Antrag bei der Einbringung
      hatte. Die zweite Zeile sagt mit den Vermerken des Vergleichs, was
      seither am Antrag geschah, gezählt in seinen Änderungsanweisungen oder
      Paragraphen: wie viele neu sind, also nicht im Antrag standen, wie
      viele entfallen sind und wie viele geändert oder nur redaktionell
      geändert wurden. Blieb der Text, wie er war, steht
      dort „unverändert“. Fiel ein ganzes Gesetz weg oder kam eines dazu,
      nennt die Zeile es in Worten; seine Anweisungen zählen die Vermerke
      nicht mit. Welche Anweisungen es im Einzelnen sind, und ob im
      Ausschuss oder im Nationalrat, zeigt der Vergleich auf der Seite des
      Antrags.
      Ob eine Änderung eine neue Regel bringt oder etwas Formales wie ein
      Zitat oder das Inkrafttreten, sagen die Zahlen nicht; das zeigt der
      Text. Ein Ausschussantrag ist schon der Text des Ausschusses: Was
      sich bei ihm geändert hat, geschah im Nationalrat oder erst mit dem
      Bundesgesetzblatt.
      Eine Schwelle setzt der Monitor nicht, denn einen Maßstab eines
      offiziellen Gremiums dafür kennt er nicht; die Zahlen stehen in jeder
      Zeile. Der Rechts-, Legislativ- und Wissenschaftliche Dienst des
      Parlaments nennt kurze Anträge, die erst im Ausschuss ihren Inhalt
      bekommen, „Trägerraketen“ (<ExternalLink :href="TRAEGERRAKETEN_SOURCE.href" class="link-inline">{{ TRAEGERRAKETEN_SOURCE.label }}</ExternalLink>).
      Gezählt ist für {{ AFTER_MOVING_PERIODS_DE }}. Die
      Textgegenüberstellungen sind bisher für die XXVIII. GP gezählt. Wurde ein Antrag nach
      der letzten gespeicherten Zählung beschlossen oder kundgemacht, zählt
      der Monitor ihn beim Aufruf. Die Seite jedes Antrags vergleicht die
      Texte jederzeit.
      <template v-if="list">
        Unter „geändert“ steht jeder Antrag, dessen zweite Zeile mindestens
        eine Änderung nennt, unter „unverändert“ jeder, dessen Text blieb,
        wie er war.
        Unter keiner Auswahl steht ein Antrag, dessen Texte sich nicht
        vergleichen ließen, etwa weil einer nur als PDF vorliegt; die Liste
        sagt, wie viele das sind. Auch ein Antrag, der beschlossen und noch
        nicht kundgemacht ist und zu dem kein geänderter Text veröffentlicht
        wurde, steht unter keiner Auswahl: Ob sein Text unverändert blieb,
        belegt erst die Kundmachung.
      </template>
    </dd>
  </div>
</template>
