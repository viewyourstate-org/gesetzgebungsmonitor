/**
 * The Textgegenüberstellung's rows counted in §§: grouped by law, filtered by
 * the search and the legend, each § given its one pill. Out of
 * `app/utils/annexGroups.ts` and `app/utils/diffBadges.ts` on 28.12.2026,
 * which re-export it: the motion's page draws its legend and its law headers
 * from it, and a decided motion's row in the list says the same counts
 * (`annexAsMovedCounts`, used by the live count and by the script,
 * `server/utils/parliament/antragAfterMovingLive.ts`). One function for both,
 * because the row's whole claim is „the same as on the page".
 *
 * Pure: no Vue, no Nitro global.
 */
import type { LawUnitChange, TextComparisonRow } from '../types'
import type { AsMovedCounts } from './antragAfterMoving'
import { explanationParaId } from './explanationKey'

/** What a pill can say: the four changes, plus the editorial class. */
export type DiffBadge = LawUnitChange | 'editorial'

/**
 * What one § is, from the pills of its rows — so a group header can count
 * §§ instead of rows (02.10.2026).
 *
 * The Textgegenüberstellung prints a § over as many rows as it has Absätze,
 * and its header counted rows: one new § with fourteen Absätze read „14 neu"
 * (§ 8a, 115/ME XXVIII), while the check beside it counts §§ — so the pills
 * did not add up to anything the line above them said.
 *
 * Not the strongest change: an existing § with one changed and four new
 * Absätze is a changed §, not a new one (§ 8 of the same draft). A § is new
 * only if all of it is new, gone only if all of it is gone; anything mixed
 * is „geändert".
 */
export function paragraphBadge(rows: ReadonlySet<DiffBadge>): DiffBadge {
  if (rows.size === 1) return [...rows][0]!
  if ([...rows].every((b) => b === 'unchanged' || b === 'editorial')) return 'editorial'
  return 'changed'
}

/**
 * A row whose two columns are nothing but the annex's elision notation, reaching
 * differently far („(1) bis (54) …" against „(1) bis (55) …"), is not the § changing
 * — it is the ressort leaving one Absatz more out. 13 such rows in the corpus
 * (26.09.2026). „redaktionell" is the pill this section already has for a
 * difference that is not one of substance, so it gets no sixth word; the line
 * below the pill says which case it is.
 */
export function annexBadge(row: TextComparisonRow): DiffBadge {
  return row.editorial || row.elisionRange ? 'editorial' : row.change
}

export interface AnnexGroup {
  /** Stable identity for the open/expanded state — the law, not its label */
  key: string
  article: string
  rows: TextComparisonRow[]
  /** The header's pills, in §§ (`paragraphBadge`). */
  counts: Record<DiffBadge, number>
  /** §§ the check withheld — a pill of their own, so a collapsed group says
   *  itself that something is missing. */
  withheld: number
  /** §§ shown with a change the check could not reach (`nicht geprüft`). */
  unchecked: number
  /** §§ shown whose new text the word-for-word check did not confirm (`nicht bestätigt`, `check: 'unconfirmed'`). */
  unconfirmed: number
  /** Why, as the server worded it — distinct, first seen first. */
  uncheckedReasons: Set<string>
  /** Whether a counted row came without a reason, so its law's line says the monitor has none (`annexUncheckedNote`). */
  uncheckedWithoutReason: boolean
  /**
   * Per row the pills of its whole §: of the rows a search left out too, and
   * „unverändert" for standing text the annex leaves out
   * (`keepsStandingText`). What a § is does not hang on what is shown of it.
   */
  kinds: ReadonlyMap<TextComparisonRow, ReadonlySet<DiffBadge>>
}

/**
 * The § a row belongs to, as the check keys it (`gateRows`: `gld ?? para`).
 * A row without one is a unit of its own — counting it into a „§ null"
 * would merge unrelated rows.
 */
function paragraphKeyOf(row: TextComparisonRow, index: number): string {
  return row.gld ?? row.para ?? `#${index}`
}

/** One § per law: the key both the legend and the filter count by. */
function paragraphIdOf(row: TextComparisonRow, index: number): string {
  return `${row.law ?? ''}|${paragraphKeyOf(row, index)}`
}

/** Owed a check and did not get one — „nicht geprüft". Whether a check is
 *  owed is the server's call (`owesCheck`, `gateRows`), never re-derived here.
 *  Exported for the § blocks of the page (`annexParas`). */
export function isUnchecked(row: TextComparisonRow): boolean {
  return row.check === 'unchecked' && row.owesCheck
}

/** A count for every kind, at zero. */
export function noBadgeCounts(): Record<DiffBadge, number> {
  return { unchanged: 0, changed: 0, editorial: 0, inserted: 0, removed: 0 }
}

/** A division of the law, which an elision line may name instead of a part of its §. */
const DIVISION_RE = /^\s*(?:Art(?:ikel)?\b|Anlage|Anhang|Teil\b|Abschnitt|Unterabschnitt|Hauptstück|Kapitel|\d+[a-z]*\.\s*(?:Teil|Abschnitt|Unterabschnitt|Hauptstück|Kapitel)\b)/i

/**
 * Whether an elided row says that ITS § has standing text the draft leaves
 * alone — „(1) bis (4) …", „2. bis 26b. …" under § 54, or the § opening with
 * its own elision („§ 54." and „(1) bis (3) …").
 *
 * Not a line that names other units: „§§ 21 bis 25 …" leaves out five §§ and
 * inherits its `para` from the § above without being part of it
 * (`elisionOpens` in server/utils/annex/elision.ts), and neither is an
 * Abschnitt left out.
 */
function keepsStandingText(row: TextComparisonRow): boolean {
  if (row.gld !== null) return true
  const named = explanationParaId(row.current)
  if (named !== null) return named === explanationParaId(row.para)
  return !DIVISION_RE.test(row.current)
}

export interface AnnexFilter {
  /** The search: whether a row matches it; null while nothing is searched. */
  matches: ((row: TextComparisonRow) => boolean) | null
  /** Kinds of change the legend switched off — whole §§ (`paragraphBadge`). */
  hidden: readonly DiffBadge[]
}

/**
 * One group per **law** of the package, not per heading the annex prints —
 * and the legend's counts, in §§ over the rows the search leaves.
 *
 * Grouping by heading made one group per Abschnitt, per Hauptstück and per
 * heading over a group of §§: one draft showed 38 groups for its 5 laws.
 * `row.law` is the law the draft itself names (`annexBoundaries.ts`), so a
 * heading that divides *one* law now stands over its rows instead of
 * splitting the comparison.
 *
 * Rows the ressort abbreviated to "2. bis 26b. …" carry no text and only
 * interrupt the read, so they drop out — the context line already says how
 * much is unchanged. Since 2026-09-10 a row is `elided` only when it consists
 * of nothing *but* that syntax (`isElidedPair`), so the skip drops exactly
 * what it means to: the 919 rows that carried a real change behind a trailing
 * "…" are no longer among them.
 *
 * Dropped from the rows, not from what the § is: an elided row is the
 * ressort saying the § has standing text it leaves alone, so a § whose only
 * printed row is a new Absatz is „geändert", not „neu" — StVO § 54 on 62/ME
 * XXVIII prints its new (4a) between „(1) bis (4) …" and „(5) bis (7) …"
 * (`keepsStandingText`). „neu" is a claim about all of the §
 * (`paragraphBadge`), and so is „unverändert": a search leaves out Absätze
 * and never changes what their § is.
 *
 * `rows`: the response's rows, or none where it is not `available`.
 */
export function groupAnnexRows(
  rows: readonly TextComparisonRow[],
  { matches, hidden }: AnnexFilter,
): { groups: AnnexGroup[]; kindCounts: Record<DiffBadge, number> } {
  // The query filters here rather than in a step of its own: an `article`
  // row is structural — it opens a group and carries the law's title — so it
  // always survives, and a group left without rows drops out below.
  const kept: { row: TextComparisonRow; index: number }[] = []
  const allKinds = new Map<TextComparisonRow, ReadonlySet<DiffBadge>>()
  /** One run of a §: a number printed twice, new and repealed, is two §§ (51/ME XXVIII § 5). */
  let run: { id: string; kinds: Set<DiffBadge> } | null = null
  for (const [index, row] of rows.entries()) {
    if (row.kind === 'article') {
      run = null
      kept.push({ row, index })
      continue
    }
    const id = paragraphIdOf(row, index)
    if (!run || run.id !== id) run = { id, kinds: new Set() }
    if (row.elided) {
      if (keepsStandingText(row)) run.kinds.add('unchanged')
      continue
    }
    if (row.check !== 'withheld') run.kinds.add(annexBadge(row))
    allKinds.set(row, run.kinds)
    if (!matches || matches(row)) kept.push({ row, index })
  }

  /*
   * The pill of each § the search leaves a row of — the same rule the group
   * headers apply below (`paragraphBadge`), and the same exclusion: a § the
   * check withheld is no kind of change on screen, so it is neither counted
   * nor ever hidden.
   */
  const byId = new Map<string, { badges: Set<DiffBadge>; withheld: boolean }>()
  for (const { row, index } of kept) {
    if (row.kind === 'article') continue
    const id = paragraphIdOf(row, index)
    let p = byId.get(id)
    if (!p) byId.set(id, (p = { badges: new Set(), withheld: false }))
    if (row.check === 'withheld') p.withheld = true
    for (const kind of allKinds.get(row) ?? []) p.badges.add(kind)
  }
  const kinds = new Map<string, DiffBadge>()
  for (const [id, p] of byId) if (!p.withheld && p.badges.size) kinds.set(id, paragraphBadge(p.badges))
  /** The legend's counts, in §§ over the whole comparison. */
  const kindCounts = noBadgeCounts()
  for (const badge of kinds.values()) kindCounts[badge]++

  const out: AnnexGroup[] = []
  const start = (row: TextComparisonRow): AnnexGroup => {
    const group: AnnexGroup = { key: row.law ?? `#${out.length}`, article: row.kind === 'article' ? (row.heading ?? '') : '', rows: [], counts: noBadgeCounts(), withheld: 0, unchecked: 0, unconfirmed: 0, uncheckedReasons: new Set(), uncheckedWithoutReason: false, kinds: allKinds }
    out.push(group)
    return group
  }
  let current: AnnexGroup | null = null
  /* Per group and §: the pills of its shown rows, and the check's state.
   * The verdict is per §, so a § is withheld or unchecked as a whole. */
  const paras = new Map<AnnexGroup, Map<string, { badges: Set<DiffBadge>; withheld: boolean; unchecked: boolean; unconfirmed: boolean }>>()
  for (const { row, index } of kept) {
    if (row.kind === 'article') {
      current = start(row)
      continue
    }
    if (hidden.length) {
      const kind = kinds.get(paragraphIdOf(row, index))
      if (kind && hidden.includes(kind)) continue
    }
    if (!current || (row.law !== null && current.key !== row.law)) current = start(row)
    current.rows.push(row)
    let byPara = paras.get(current)
    if (!byPara) paras.set(current, (byPara = new Map()))
    const key = paragraphKeyOf(row, index)
    let p = byPara.get(key)
    if (!p) byPara.set(key, (p = { badges: new Set(), withheld: false, unchecked: false, unconfirmed: false }))
    // A withheld row keeps its `change` but lost its text, so counting it
    // would put a change in the header pill that the block below says is not
    // shown — and `stats` already leaves those rows out. It is counted as
    // what it is: a § not shown.
    if (row.check === 'withheld') p.withheld = true
    for (const kind of allKinds.get(row) ?? []) p.badges.add(kind)
    // Rows without a § too, one unit each: they owe a check no verdict can
    // reach (they stood in the status line as „ohne Paragraphenangabe").
    if (isUnchecked(row)) {
      p.unchecked = true
      if (row.uncheckedReason) current.uncheckedReasons.add(row.uncheckedReason)
      else current.uncheckedWithoutReason = true
    }
    if (row.check === 'unconfirmed') p.unconfirmed = true
  }
  // In §§ since 02.10.2026, not rows: every pill counts the same unit, so a
  // law's pills add up to its §§ (`paragraphBadge`).
  for (const [group, byPara] of paras) {
    for (const p of byPara.values()) {
      if (p.withheld) group.withheld++
      else group.counts[paragraphBadge(p.badges)]++
      if (p.unchecked) group.unchecked++
      if (p.unconfirmed) group.unconfirmed++
    }
  }
  return { groups: out.filter((g) => g.rows.length > 0), kindCounts }
}

/** A Textgegenüberstellung as the page's legend and law headers count it, in §§; null where no § carries a kind of change. */
export function annexAsMovedCounts(rows: readonly TextComparisonRow[]): AsMovedCounts | null {
  const { groups, kindCounts } = groupAnnexRows(rows, { matches: null, hidden: [] })
  const { inserted, removed, changed, editorial } = kindCounts
  if (inserted + removed + changed + editorial === 0) return null
  const sum = (of: (g: AnnexGroup) => number) => groups.reduce((n, g) => n + of(g), 0)
  return {
    inserted,
    removed,
    changed,
    editorial,
    withheld: sum((g) => g.withheld),
    unchecked: sum((g) => g.unchecked),
    unconfirmed: sum((g) => g.unconfirmed),
  }
}
