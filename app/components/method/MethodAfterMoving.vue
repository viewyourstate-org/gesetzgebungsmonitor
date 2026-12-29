<!--
  „Bei der Einbringung" and „Seit der Einbringung", the two lines of a
  motion's row (18.12.2026, maintainer's decision; a committee's motion's
  too since 22.12.2026; `shared/utils/draftList/afterMoving.ts`): what is
  compared, what a count cannot tell, why there is no threshold, the word
  „Trägerrakete" only as the Parliament's own, with its source, and which
  motions stand without the lines. Five entries of a `<dl>`, each term its
  answer (`docs/decisions/ui.md`, „A method text … is scanned, not read";
  one entry with one long text until 29.12.2026): in the list's Methode
  (`MethodEntwurfsliste`) and under the decided Anträge on `/bund` (branch
  review, 19.12.2026), so the lines' method stands wherever the lines do.
-->
<script setup lang="ts">
import { AFTER_MOVING_PERIODS_DE, AS_MOVED_PERIODS_DE, TRAEGERRAKETEN_SOURCE } from '~/utils/afterMoving'
</script>

<template>
  <div>
    <dt>„Bei der Einbringung“: was ein Antrag am geltenden Recht ändert</dt>
    <dd>
      Die erste Zeile zählt die Paragraphen der Textgegenüberstellung, die
      das Parlament zum Antrag veröffentlicht, mit denselben Vermerken wie
      unter „Was ändert der Entwurf?“ auf der Seite des Antrags, auch „nicht
      geprüft“, „nicht bestätigt“ und „nicht gezeigt“; was sie bedeuten,
      steht dort. Paragraphen, die die Textgegenüberstellung unverändert
      anführt, zählt die Zeile nicht. Hat der Monitor zu einem Antrag keine
      Textgegenüberstellung gezählt, etwa weil er unter den Dokumenten des
      Parlaments keine fand oder weil sie sich nicht auslesen ließ, nennt
      die Zeile stattdessen, wie viele Änderungsanweisungen oder Paragraphen
      der Antrag bei der Einbringung hatte.
    </dd>
  </div>
  <div>
    <dt>„Seit der Einbringung“: was Ausschuss und Nationalrat seither am Gesetzestext des Antrags geändert haben</dt>
    <dd>
      Bei einem beschlossenen oder kundgemachten Initiativantrag oder
      Ausschussantrag vergleicht der Monitor den Gesetzestext, wie der
      Antrag eingebracht wurde, mit dem letzten Text, den es dazu gibt: dem
      Bundesgesetzblatt, sonst dem Text, den der Nationalrat beschlossen
      hat, sonst dem des Ausschusses. Gezählt wird wie im Vergleich auf der
      Seite des Antrags. Die zweite Zeile sagt mit den Vermerken des
      Vergleichs, was seither am Antrag geschah, gezählt in seinen
      Änderungsanweisungen oder Paragraphen: wie viele neu sind, also nicht
      im Antrag standen, wie viele entfallen sind und wie viele geändert
      oder nur redaktionell geändert wurden. Blieb der Text, wie er war,
      steht dort „unverändert“. Fiel ein ganzes Gesetz weg oder kam eines
      dazu, nennt die Zeile es in Worten; seine Anweisungen zählen die
      Vermerke nicht mit. Welche Anweisungen es im Einzelnen sind, und ob
      im Ausschuss oder im Nationalrat, zeigt der Vergleich auf der Seite
      des Antrags. Ein Ausschussantrag ist schon der Text des Ausschusses:
      Was sich bei ihm geändert hat, geschah im Nationalrat oder erst mit
      dem Bundesgesetzblatt.
    </dd>
  </div>
  <div>
    <dt>Ob eine Änderung eine neue Regel bringt, sagen die Zahlen nicht</dt>
    <dd>
      Eine Änderung kann auch etwas Formales sein, wie ein Zitat oder das
      Inkrafttreten; das zeigt der Text. Eine Schwelle setzt der Monitor
      nicht, denn einen Maßstab eines offiziellen Gremiums dafür kennt er
      nicht; die Zahlen stehen in jeder Zeile. Der Rechts-, Legislativ- und
      Wissenschaftliche Dienst des Parlaments nennt kurze Anträge, die erst
      im Ausschuss ihren Inhalt bekommen, „Trägerraketen“ (<ExternalLink :href="TRAEGERRAKETEN_SOURCE.href" class="link-inline">{{ TRAEGERRAKETEN_SOURCE.label }}</ExternalLink>).
    </dd>
  </div>
  <div>
    <dt>Gezählt ist für {{ AFTER_MOVING_PERIODS_DE }}</dt>
    <dd>
      Die Textgegenüberstellungen sind bisher für {{ AS_MOVED_PERIODS_DE }}
      gezählt. Wurde ein Antrag nach der letzten gespeicherten Zählung
      beschlossen oder kundgemacht, zählt der Monitor ihn beim Aufruf. Die
      Seite jedes Antrags vergleicht die Texte jederzeit.
    </dd>
  </div>
  <div>
    <dt>Nicht jeder beschlossene Antrag hat die zwei Zeilen</dt>
    <dd>
      Ohne die zwei Zeilen steht ein Antrag, dessen Texte sich nicht
      vergleichen ließen, etwa weil einer nur als PDF vorliegt; die Seite
      des Antrags nennt den Grund. Auch ein Antrag, der beschlossen und
      noch nicht kundgemacht ist und zu dem kein geänderter Text
      veröffentlicht wurde, hat sie nicht: Ob sein Text unverändert blieb,
      belegt erst die Kundmachung.
    </dd>
  </div>
</template>
