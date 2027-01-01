/**
 * Reading one population of drafts into a fact store (`factStore.ts`) — the
 * map builders' loop.
 *
 * A fresh entry is kept, every other draft read with `limit` in flight. A
 * throw costs that draft, never the population; an incomplete answer
 * (`Gathered.complete: false`) is served on the page and not stored. Either
 * way an unchanged draft's last fact stands for some days (`heldOver`),
 * unless the incomplete answer claims what that fact does not: then a
 * document may have been replaced under its address.
 *
 * ALIGNED POPULATIONS (`runAligned`): the EU map and the Bund-zu-Land map
 * read the same Länder drafts, and both facts rest on one read of each
 * draft's PDFs (`laender/landDraftTexts.ts`), held only for minutes. So
 * the Länder run as one loop over the drafts, each draft's EU job and
 * Bund-zu-Land job one after the other — the second finds the first's read.
 */
import { heldOver, isFresh, type StoreFile } from './factStore'
import type { Gathered } from './gathered'

/** One population's line of a build report. */
export interface PopulationReport {
  total: number
  /** Read now and stored. */
  read: number
  /** Taken from the store, unread. */
  fromStore: number
  /** Not read, or only in part, and its last fact stands (`heldOver`): no gap. */
  heldOver: number
  /** Threw — not stored, the publisher is incomplete. */
  failed: number
  /** Read, but a part of it did not answer (`Gathered.complete: false`) — not stored either. */
  partial: number
  seconds: number
}

/** One draft to read: its key, what its fact rests on, whether its Begutachtung runs, and how to read it. */
export interface PopulationJob<F> {
  key: string
  fingerprint: string
  open: boolean
  read: () => Promise<Gathered<F>>
}

export const emptyReport = (): PopulationReport => ({ total: 0, read: 0, fromStore: 0, heldOver: 0, failed: 0, partial: 0, seconds: 0 })

/** One store and its jobs; in `runAligned` every population's job `k` is the same draft. */
export interface Population<F> {
  store: StoreFile<F>
  jobs: readonly PopulationJob<F>[]
  /** What a fact claims of its draft, a string each, so that two readings can be told apart. */
  claimsOf: (fact: F) => string[]
  /** The log's prefix for a draft that was not read, or only in part. */
  label: string
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Reads several populations over the same drafts, draft by draft: a worker
 * takes draft `k` and runs each population's job `k` in turn. One report
 * per population, in their order.
 */
export async function runAligned(populations: readonly Population<any>[], limit: number): Promise<PopulationReport[]> {
  const t0 = Date.now()
  const length = Math.max(0, ...populations.map((p) => p.jobs.length))
  const reports = populations.map((p) => ({ ...emptyReport(), total: p.jobs.length }))
  const now = Date.now()
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < length) {
      const k = next++
      for (const [i, p] of populations.entries()) {
        const job = p.jobs[k]
        if (!job) continue
        const report = reports[i]!
        /** The next build reads the draft again; until then its last fact stands, or none. `claims`: those of an answer read in part. */
        const unread = (how: 'failed' | 'partial', why: unknown, claims: readonly string[] = []) => {
          const last = heldOver(p.store.entries[job.key], job.fingerprint, now)
          const known = new Set<string>(last ? p.claimsOf(last.fact) : [])
          const held = claims.every((c) => known.has(c)) ? last : null
          if (held) p.store.entries[job.key] = held
          else Reflect.deleteProperty(p.store.entries, job.key)
          report[held ? 'heldOver' : how]++
          console.warn(`[${p.label}] ${job.key}${held ? ` (the fact of ${held.readAt} stands)` : ''}:`, why)
        }
        if (isFresh(p.store.entries[job.key], job.fingerprint, job.open, now)) {
          report.fromStore++
          continue
        }
        try {
          const g = await job.read()
          if (g.complete) {
            p.store.entries[job.key] = { fingerprint: job.fingerprint, readAt: new Date().toISOString(), fact: g.value }
            report.read++
          } else {
            unread('partial', 'read only in part', p.claimsOf(g.value))
          }
        } catch (err) {
          unread('failed', err instanceof Error ? err.message : err)
        }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, length) }, worker))
  const seconds = Math.round((Date.now() - t0) / 100) / 10
  for (const r of reports) r.seconds = seconds
  return reports
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** One population on its own. */
export async function runPopulation<F>(population: Population<F>, limit: number): Promise<PopulationReport> {
  return (await runAligned([population], limit))[0]!
}
