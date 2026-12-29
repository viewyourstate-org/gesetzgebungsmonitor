/**
 * Time budget for optional enrichment.
 *
 * PURE MODULE — no Nuxt auto-imports, only relative imports, so vitest can
 * execute it directly.
 */

/**
 * How long a page or list waits for the period's RIS ↔ ME map
 * (`getRisMapForGp`) before answering without it: 2 s. Why this value and
 * not more: the comment above its first use in `parliament/draftDetail.ts`.
 * Shared since 28.11.2026, when the lists began reading the same map for
 * the Frist's start (`ris/fristStartService.ts`).
 */
export const RIS_JOIN_BUDGET_MS = 2_000

/**
 * How long a list waits for the period's station map (`getStationMapForGp`)
 * before answering without it: 2,5 s. Warm the map costs 8 ms, cold 35 s
 * (GP XXVII); there is nothing in between that a value in between would
 * save, so this is an emergency brake and not a test of patience. The build
 * carries on and fills the cache for the next request.
 *
 * Here since 29.12.2026: the lists of drafts, of Anträge and of the laws
 * without a draft each kept a copy, because the first home
 * (`parliament/draftChains.ts`) reads Nitro's auto-imports, which the tools'
 * typecheck does not know. A draft's page waits its own, shorter time for
 * the same map (`PAGE_STATION_MAP_BUDGET_MS`, `parliament/draftDetail.ts`).
 */
export const STATION_MAP_BUDGET_MS = 2_500

/**
 * Waits at most `ms` for `promise`, then answers `null`.
 *
 * The promise is deliberately NOT aborted when the budget runs out: it is
 * the call that fills the cache behind it, so letting it finish is the whole
 * point — the request that arrived first pays nothing and the next one finds
 * the value warm. Rejections resolve to `null` too, which is also what makes
 * dropping the await safe: nothing can surface later as an unhandled
 * rejection.
 *
 * Consequence for callers: `null` means "no answer in time OR no answer at
 * all". Only use this where those two are the same thing for the reader —
 * enrichment that is absent either way, never a fact the page asserts.
 */
export function withinBudget<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  const settled: Promise<T | null> = promise.catch(() => null)
  let timer: ReturnType<typeof setTimeout> | undefined
  const budget = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([settled, budget]).finally(() => {
    if (timer) clearTimeout(timer)
  })
}

/** What `answerWithinBudget` saw: an answer — null included —, or none in time. */
export type Budgeted<T> = { answered: true; value: T } | { answered: false }

/**
 * `withinBudget` for a caller to whom „no answer in time" and „the answer is
 * null" are NOT the same: the station map, which keeps a chain six hours when
 * its reads answered and ten minutes when one did not (`stationMap.ts`). A
 * Kundmachung RIS has no date for is a stable answer; a date lookup past its
 * budget is a gap, and the chain that lacks it must be asked again soon.
 * The promise runs on and fills its cache, as with `withinBudget`.
 */
export async function answerWithinBudget<T>(promise: Promise<T>, ms: number): Promise<Budgeted<T>> {
  return (await withinBudget(promise.then((value) => ({ answered: true as const, value })), ms)) ?? { answered: false }
}

/** What `settleWithinBudget` saw: an answer, a rejection with its error, or neither yet. */
export type Settled<T> = { state: 'answered'; value: T } | { state: 'failed'; error: unknown } | { state: 'pending' }

/**
 * `answerWithinBudget` for a caller to whom „not yet" and „failed" are NOT
 * the same either (09.11.2026): the list of laws without a Begutachtung
 * keeps an answer that waited for a station map still being built for
 * seconds, and one whose map failed for ten minutes
 * (`skippedLawsService.ts`). Both of the other helpers fold a rejection
 * into „no answer in time". The promise runs on and fills its cache. A
 * rejection keeps its error, for a caller that tells its kinds apart (the
 * Landtag motions: „Nicht lesbar" or „Gerade nicht abrufbar",
 * `antraegeService.ts`).
 */
export async function settleWithinBudget<T>(promise: Promise<T>, ms: number): Promise<Settled<T>> {
  const settled = promise.then(
    (value): Settled<T> => ({ state: 'answered', value }),
    (error: unknown): Settled<T> => ({ state: 'failed', error }),
  )
  return (await withinBudget(settled, ms)) ?? { state: 'pending' }
}
