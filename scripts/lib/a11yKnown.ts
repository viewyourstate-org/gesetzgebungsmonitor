/**
 * What `pnpm ci:a11y` finds and what stays open for now, each with its day and
 * its reason. An entry covers one element and not a rule: a rule switched off
 * would miss the next place too. Once an entry matches nothing any more, the
 * whole run turns red until it is taken out.
 *
 * `/ueber#a11y` promises AA. An AA gap that stays open for longer than a few
 * days has to be named there.
 */
export interface KnownGap {
  check: string
  /** Matched against the finding's element. */
  target: RegExp
  /** The address, where the gap is on one page alone. */
  page?: string
  since: `${number}-${number}-${number}`
  reason: string
}

export const A11Y_KNOWN: readonly KnownGap[] = []
