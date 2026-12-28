import type { AfterMovingRow } from '#shared/utils/draftList/afterMoving'
import { BADGE_CLASS, CHECK_PILL_DE, PILL_CLASS, UNCHECKED_PILL, WITHHELD_PILL, badgeCounts, badgeLabels, type DiffBadge } from './diffBadges'

// Moved to `shared/utils/draftList/afterMoving.ts` so the server reads a list as the page does;
// re-exported here so the importers stay as they are.
export { AFTER_MOVING_DE, afterMovingRowDe, antragAfterMovingAdmits, afterMovingGapNotes, afterMovingAsOfDay, TRAEGERRAKETEN_SOURCE, afterMovingSources, AFTER_MOVING_PERIODS_DE } from '#shared/utils/draftList/afterMoving'
export type { AfterMovingRow } from '#shared/utils/draftList/afterMoving'

/**
 * The words on the pills, each line its comparison's own: the
 * Textgegenüberstellung says „entfällt" of a § the motion drops
 * (`TextComparisonSection`), the § comparison „entfallen" of a unit that is gone.
 */
const AS_MOVED_LABELS = badgeLabels('entfällt')
const SINCE_LABELS = badgeLabels('entfallen')

/** One pill, whole: its words and its look, since the check's pills bring a shape of their own. */
export interface AfterMovingPill {
  key: DiffBadge | keyof typeof CHECK_PILL_DE
  text: string
  class: string
}

/** A kind of change as the comparisons draw it. */
const kindClass = (badge: DiffBadge) => `${PILL_CLASS} tabular-nums ${BADGE_CLASS[badge]}`

/** The kinds of change as pills, in the comparison's order (`BADGE_ORDER`); a zero gets none. */
function kindPills(counts: AfterMovingRow['counts'], labels: Record<DiffBadge, string>): AfterMovingPill[] {
  return badgeCounts({ ...counts, unchanged: 0 }, labels).map((b) => ({ key: b.badge, text: `${b.count}\u00A0${b.label}`, class: kindClass(b.badge) }))
}

/**
 * Line 1's pills: the motion's Textgegenüberstellung as its page counts it.
 * The kinds of change as the legend, then the check's three marks as the law
 * header gives them, order and look (`DiffGroup`). „unverändert" is no pill
 * here: the line says what the motion changes, and the §§ the document prints
 * without a change are none of it.
 */
export function asMovedPills(m: NonNullable<AfterMovingRow['asMoved']>): AfterMovingPill[] {
  const checks = [
    { key: 'withheld', class: WITHHELD_PILL },
    { key: 'unchecked', class: UNCHECKED_PILL },
    { key: 'unconfirmed', class: UNCHECKED_PILL },
  ] as const
  return [
    ...kindPills(m.counts, AS_MOVED_LABELS),
    ...checks.filter((c) => m[c.key] > 0).map((c) => ({ key: c.key, text: `${m[c.key]}\u00A0${CHECK_PILL_DE[c.key]}`, class: c.class })),
  ]
}

/** Line 2's pills: what happened to the motion since; an unchanged text is the one word. */
export function afterMovingPills(row: Pick<AfterMovingRow, 'counts' | 'unchanged'>): AfterMovingPill[] {
  if (row.unchanged) return [{ key: 'unchanged', text: SINCE_LABELS.unchanged, class: kindClass('unchanged') }]
  return kindPills(row.counts, SINCE_LABELS)
}
