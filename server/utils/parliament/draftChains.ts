/**
 * The budgeted read behind `DraftSummary.chain`: a period's station map, and
 * whether its rows may carry it. For every list whose rows draw the draft's
 * way: `/api/drafts` and, since 27.12.2026, `/api/dashboard`. Until then the
 * open drafts of `/bund` came without a chain, and the same draft had the
 * strip of its stations on `/bund/entwuerfe` and none on `/bund`.
 *
 * The construction of `topicsService.ts`, whose topics come from the same
 * cached build: the answer is complete without the map, a failure or a cold
 * map folds into `null` (`withinBudget`), the build runs on and fills the
 * cache for the next request.
 */
import type { ChainCoverage, DraftChain, DraftSummary } from '#shared/types'
import { chainCoverageOf, mayClaimOutcome } from '#shared/utils/draftStations'
import { withinBudget } from '../http/budget'

/** How long a list waits for the station map before answering without it.
 *  2,5 s: warm the map costs 8 ms, cold 35 s — there is nothing in between
 *  that a value in between would save, so this is an emergency brake and not
 *  a test of patience. */
export const STATION_MAP_BUDGET_MS = 2_500

/** A period's chains by `inr`, as the station map has them. */
export type ChainMap = Record<number, DraftChain>

/** Starts the budgeted read of `gp`'s station map NOW, so a caller can run it beside list 81. Never throws. */
export function readChains(gp: string): Promise<ChainMap | null> {
  /* `getStationMapForGp` is Nitro's auto-import from `./stationMap`, as in
   * `topicsService.ts`: that module builds a cached function at load. Called
   * inside `then`, so even a synchronous throw folds into `null`. */
  return withinBudget(Promise.resolve(gp).then((g) => getStationMapForGp(g)), STATION_MAP_BUDGET_MS)
}

/**
 * The chains a row of the period may carry: all of them, or null.
 *
 * A READABLE MAP IS NOT THE SAME AS A PERIOD ONE MAY SPEAK ABOUT. In the old
 * periods every draft's Verfahrensdatensatz ends at the Begutachtung — not
 * because nothing came of it, but because the link to the Regierungsvorlage
 * is missing from the archive: for GP XVI list 101 records 270
 * Regierungsvorlagen and not one of them is linked. A station on every row
 * would say „alle 297 Entwürfe blieben liegen" there — the claim this
 * product must never invent. So in such a period no row carries a station,
 * and the caller says why (`coverage`) instead of passing the gap off as a
 * finding.
 */
export function speakableChains(chains: ChainMap | null, gpEnded: boolean): { coverage: ChainCoverage; speakable: ChainMap | null } {
  const coverage = chainCoverageOf(chains ? Object.values(chains) : null, gpEnded)
  return { coverage, speakable: mayClaimOutcome(coverage) ? chains : null }
}

/**
 * Of `gp`'s chains those of `inrs` alone, for an answer with a few of the
 * period's rows (`/api/dashboard`, the open drafts): null where the map did
 * not come within the budget or the period's rows may carry no chain
 * (`speakableChains`, which is asked of the whole map).
 *
 * TAKEN OUT AS THE MAP ARRIVES, and asked for once the rows are known: an
 * answer that waits holds of a period's map only what it needs
 * (docs/decisions/foundations.md, „What fills the heap is copies of an
 * entry"). Read beside list 81 and picked from afterwards, the whole map
 * stood in every answer that waited for a slow list 81 (branch review,
 * 28.12.2026). Never throws.
 */
export function readChainsOf(gp: string, inrs: readonly number[], gpEnded: boolean): Promise<ChainMap | null> {
  const picked = Promise.resolve(gp).then((g) => getStationMapForGp(g)).then((chains): ChainMap | null => {
    const { speakable } = speakableChains(chains, gpEnded)
    return speakable && Object.fromEntries(inrs.flatMap((inr) => (speakable[inr] ? [[inr, speakable[inr]]] : [])))
  })
  return withinBudget(picked, STATION_MAP_BUDGET_MS)
}

/**
 * `rows` with the chains of `gp`, each through `enrich` where the caller adds
 * to it.
 *
 * THE MAP IS ITS OWN PERIOD'S ALONE. It is keyed by `inr`, and the numbers
 * start at 1 again in every period: a carried-over row would get the station
 * of another draft with the same number, an invented claim about its way.
 * It stays without a chain, which is the right and weakest claim for a
 * running Frist; a second station map for those few rows would be a cold run
 * of 35 seconds.
 */
export function withChains<T extends DraftSummary>(
  rows: readonly T[],
  gp: string,
  chains: ChainMap | null,
  enrich: (item: T, chain: DraftChain | undefined) => DraftChain | undefined = (_, chain) => chain,
): T[] {
  return rows.map((item) => (chains && item.gp === gp ? { ...item, chain: enrich(item, chains[item.inr]) } : item))
}
