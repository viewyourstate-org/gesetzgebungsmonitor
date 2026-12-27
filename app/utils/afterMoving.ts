import type { AfterMovingRow } from '#shared/utils/draftList/afterMoving'
import { badgeCounts, badgeLabels, type DiffBadge } from './diffBadges'

// Moved to `shared/utils/draftList/afterMoving.ts` so the server reads a list as the page does;
// re-exported here so the importers stay as they are.
export { AFTER_MOVING_DE, afterMovingRowDe, antragAfterMovingAdmits, afterMovingGapNotes, afterMovingAsOfDay, TRAEGERRAKETEN_SOURCE, AFTER_MOVING_SOURCES, AFTER_MOVING_PERIODS_DE } from '#shared/utils/draftList/afterMoving'
export type { AfterMovingRow } from '#shared/utils/draftList/afterMoving'

/** The words on the row's pills: the § comparison's, whose removed unit is „entfallen". */
const PILL_LABELS = badgeLabels('entfallen')

export interface AfterMovingPill {
  badge: DiffBadge
  text: string
}

/** Line 2's pills, in the comparison's order (`BADGE_ORDER`); a zero gets none, and an unchanged text the one word. */
export function afterMovingPills(row: Pick<AfterMovingRow, 'counts' | 'unchanged'>): AfterMovingPill[] {
  if (row.unchanged) return [{ badge: 'unchanged', text: PILL_LABELS.unchanged }]
  return badgeCounts({ ...row.counts, unchanged: 0 }, PILL_LABELS).map((b) => ({ badge: b.badge, text: `${b.count}\u00A0${b.label}` }))
}
