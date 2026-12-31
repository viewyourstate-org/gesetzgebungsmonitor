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
 * @param o.unplaced Those that are not.
 * @param o.shown Whether the page has §§ to set them at; null while it does not know.
 */
export function reasonsNotShownDe(o: { placed: number; unplaced: number; shown: boolean | null }): string | null {
  if (o.placed > 0 && !o.shown) {
    return o.shown === null
      ? null
      : gapDe('outOfScope', 'die Begründungen zu den einzelnen Bestimmungen. Der Monitor zeigt sie nur neben einer Textgegenüberstellung, und hier zeigt er keine. Sie stehen im Dokument.')
  }
  if (!o.unplaced) return null
  return gapDe('outOfScope', o.unplaced === 1
    ? 'eine Begründung, die sich keinem einzelnen Paragraphen zuordnen ließ. Sie steht im Dokument.'
    : `${o.unplaced} Begründungen, die sich keinem einzelnen Paragraphen zuordnen ließen. Sie stehen im Dokument.`)
}
