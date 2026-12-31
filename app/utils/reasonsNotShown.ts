/**
 * The sentence under „Was das Ministerium begründet" and „Was das Land
 * begründet" on the Begründungen the page shows nowhere (maintainer,
 * 31.12.2026). A Begründung stands at the § it explains, so one that names
 * none — an Anlage's, the Inhaltsverzeichnis's, a whole Artikel's — stands
 * nowhere, and without a comparison none does. Over 398 drafts of the Bund,
 * 161 lost some that way and up to 81 all of them, and no page said so.
 *
 * Pure: no Vue, no Nuxt.
 */
import { gapDe } from '#shared/utils/gaps'

/**
 * Null where every Begründung has its place, or where that is still open.
 *
 * @param o.placed Begründungen resolved to a § at all.
 * @param o.unplaced Those that are not; null where the draft's text could not be fetched, so nobody tried.
 * @param o.shown Whether the page has §§ to set them at; null while it does not know.
 */
export function reasonsNotShownDe(o: { placed: number; unplaced: number | null; shown: boolean | null }): string | null {
  if (o.placed > 0 && !o.shown) {
    return o.shown === null
      ? null
      : gapDe('outOfScope', 'die Begründungen zu den einzelnen Bestimmungen. Der Monitor zeigt sie nur neben einer Textgegenüberstellung oder am Text eines neuen Gesetzes, und hier zeigt er beides nicht. Sie stehen im Dokument.')
  }
  if (o.unplaced === null) {
    return gapDe('unavailable', 'der Text des Entwurfs, nach dem der Monitor die Begründungen den Paragraphen zuordnet. Sie stehen im Dokument.')
  }
  if (!o.unplaced) return null
  return gapDe('outOfScope', o.unplaced === 1
    ? 'eine Begründung, die sich keinem einzelnen Paragraphen zuordnen ließ. Sie steht im Dokument.'
    : `${o.unplaced} Begründungen, die sich keinem einzelnen Paragraphen zuordnen ließen. Sie stehen im Dokument.`)
}

/**
 * Under a Textgegenüberstellung that exists and could not be shown: what
 * stands at its §§ goes with it. Said there, because only the comparison
 * knows its own answer — the Erläuterungen's section takes them as shown. A
 * consequence of the gap above it, so no lead word of its own (`gaps.ts`).
 */
export const REASONS_GONE_WITH_COMPARISON_DE = 'Auch die Begründungen zu den einzelnen Bestimmungen zeigt der Monitor deshalb nicht. Sie stehen in den Erläuterungen.'
