<!--
  Two other texts at one place (27.12.2026, maintainer's decision;
  `pairOtherTexts` in `server/utils/diff/lawDiff.ts`), for the Bund's
  comparison and the Länder's: one entry of the caller's `<dl>`.
-->
<template>
  <div>
    <dt>„Geändert“ ist auch eine Stelle, an der ein anderer Text steht</dt>
    <dd>
      Nennen eine entfallene und eine neue Anweisung genau dieselbe Stelle des
      Gesetzes, zeigt der Vergleich beide Texte zusammen: den früheren auf
      Rot, den neuen auf Grün. In einem neuen Gesetz gilt das für zwei
      Paragraphen mit derselben Nummer, wenn die Paragraphen davor und danach
      ihre behalten haben. Ob der neue Text dasselbe in anderen Worten sagt
      oder etwas anderes regelt, lässt der Monitor offen. Deshalb markiert er
      darin keine einzelnen Wörter.
    </dd>
  </div>
</template>
