import { describe, expect, it } from 'vitest'
import type { TextComparisonRow } from '#shared/types'
import { annexAsMovedCounts, groupAnnexRows } from '#shared/utils/annexRowGroups'

/**
 * A Textgegenüberstellung as one count (`annexAsMovedCounts`), line 1 of a
 * decided motion's row. The rules of the counting itself are held by
 * `tests/annexGroups.test.ts`, which reads the same function through the
 * page's module.
 */

/** A pair row of § `para`, changed and verified unless told otherwise (as in `annexGroups.test.ts`). */
function row(para: string | null, over: Partial<TextComparisonRow> = {}): TextComparisonRow {
  return {
    kind: 'pair',
    law: null,
    heading: null,
    gld: null,
    para,
    paraAfter: para,
    current: `alt ${para}`,
    proposed: `neu ${para}`,
    change: 'changed',
    elided: false,
    segments: null,
    editorial: false,
    elisionRange: false,
    check: 'verified',
    owesCheck: true,
    ...over,
  }
}

function article(law: string): TextComparisonRow {
  return row(null, { kind: 'article', law, heading: law, current: '', proposed: '', change: 'unchanged', check: 'unchecked', owesCheck: false })
}

const NONE = { inserted: 0, removed: 0, changed: 0, editorial: 0, withheld: 0, unchecked: 0, unconfirmed: 0 }

describe('annexAsMovedCounts', () => {
  it('counts the kinds in §§, not in rows, over every law', () => {
    expect(annexAsMovedCounts([
      article('A'),
      row('§ 1', { law: 'A' }),
      row('§ 1', { law: 'A', change: 'inserted' }),
      row('§ 2', { law: 'A', change: 'inserted' }),
      row('§ 2', { law: 'A', change: 'inserted' }),
      article('B'),
      row('§ 1', { law: 'B', change: 'removed' }),
      row('§ 3', { law: 'B', editorial: true }),
      row('§ 4', { law: 'B', change: 'unchanged' }),
    ])).toEqual({ ...NONE, inserted: 1, removed: 1, changed: 1, editorial: 1 })
  })

  it('sums the check\'s three marks over the laws, as their headers show them', () => {
    const rows = [
      article('A'),
      row('§ 1', { law: 'A', check: 'withheld' }),
      row('§ 1', { law: 'A', check: 'withheld' }),
      row('§ 2', { law: 'A', check: 'unchecked' }),
      row('§ 3', { law: 'A', check: 'unconfirmed' }),
      // Unchecked and owed no check: no mark.
      row('§ 4', { law: 'A', check: 'unchecked', owesCheck: false }),
      article('B'),
      row('§ 1', { law: 'B', check: 'withheld' }),
      row('§ 2', { law: 'B', check: 'unchecked' }),
      row('§ 5', { law: 'B', check: 'unconfirmed' }),
      row('§ 6', { law: 'B', check: 'unconfirmed' }),
    ]
    // A withheld § is no kind of change; the others count under theirs too.
    expect(annexAsMovedCounts(rows)).toEqual({ ...NONE, changed: 6, withheld: 2, unchecked: 2, unconfirmed: 3 })
    // The page's own two places: the legend and the headers.
    const { groups, kindCounts } = groupAnnexRows(rows, { matches: null, hidden: [] })
    expect(kindCounts.changed).toBe(6)
    expect(groups.map((g) => [g.withheld, g.unchecked, g.unconfirmed])).toEqual([[1, 1, 1], [1, 1, 2]])
  })

  it('gives none where no § carries a kind of change', () => {
    expect(annexAsMovedCounts([])).toBeNull()
    expect(annexAsMovedCounts([article('A'), row('§ 1', { law: 'A', change: 'unchanged' })])).toBeNull()
    expect(annexAsMovedCounts([row('§ 1', { check: 'withheld' })])).toBeNull()
  })
})
