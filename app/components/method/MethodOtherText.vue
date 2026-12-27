<!--
  The Vermerk „ersetzt" (27.12.2026, maintainer's decision;
  `pairOtherTexts` in `server/utils/diff/lawDiff.ts`), for the Bund's
  comparison and the Länder's: one entry of the caller's `<dl>`.
-->
<template>
  <div>
    <dt>„Ersetzt“ heißt: An derselben Stelle steht ein anderer Text</dt>
    <dd>
      Nennen eine entfallene und eine neue Anweisung genau dieselbe Stelle des
      Gesetzes, stehen beide nebeneinander in einem Block. In einem neuen
      Gesetz gilt das für zwei Paragraphen mit derselben Nummer, wenn die
      Paragraphen davor und danach ihre behalten haben. Ob der spätere Text
      dasselbe in anderen Worten sagt oder etwas anderes regelt, lässt der
      Monitor offen. Deshalb markiert er darin keine Wörter.
    </dd>
  </div>
</template>
