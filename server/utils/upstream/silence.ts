/**
 * Whether a source has gone silent — it takes every request and answers
 * none — and what a read does then (27.12.2026).
 *
 * WHY. Parliament was silent for an hour in the night to 27.12.2026. Each
 * read learns that for itself, in three attempts of 8 s, so a page waited 25
 * s for one read and 76 for three that follow each other, and the next page
 * began the same wait anew. What one read has learned holds for the next.
 *
 * HOW. The source counts as silent once `SILENT_AFTER_MS` have passed from
 * the first unanswered attempt to the last, with no answer to anything in
 * between: as long as one read's own attempts take, so no read gives up on
 * a source that another would still have reached. From then on no read
 * waits it out: one request alone is under way at a time (`knock`), and
 * every read waits for ITS answer, `SIGN_OF_LIFE_MS` after it was sent at
 * the most. An answer of any status ends the silence for all of them, and
 * they go on as if nothing had been. So the first page after the outage is
 * a whole one, and a source that hangs is asked once in 8 s, not by all.
 *
 * An answer that comes later than the sign of life was waited for still
 * ends the silence: `knock` has the whole timeout of an attempt.
 *
 * Pure module: no Nitro, so vitest can execute it directly.
 */

/** From the first unanswered attempt to the last: one read's three attempts at Parliament take 24.6 s. */
export const SILENT_AFTER_MS = 20_000

/** How long a read waits for a silent source to answer the one request under way. Parliament answers in 0.1 to 0.5 s. */
export const SIGN_OF_LIFE_MS = 2_000

export interface Silence {
  /** The source answered an attempt, whatever the status. */
  answered(): void
  /** An attempt sent at `sentAt` ran out its whole timeout without an answer. */
  timedOut(sentAt: number): void
  readonly silent: boolean
  /**
   * Whether the source may be asked: at once while it is not silent.
   * Otherwise once `knock`, the one request under way, has been answered, and
   * false when it was not in time. `knock` reports its end through `answered`
   * or `timedOut`; it is sent only if none is under way.
   */
  signOfLife(knock: () => Promise<unknown>): Promise<boolean>
}

/** `name` is the host, for the two lines the log gets: when it went silent, when it answered again. */
export function createSilence(name: string): Silence {
  /** The first unanswered attempt since the last answer. */
  let since: number | null = null
  let lastTimeout = 0
  let lastAnswer = 0
  let underWay: { ended: Promise<void>; until: number } | null = null

  const isSilent = () => since !== null && lastTimeout - since >= SILENT_AFTER_MS

  return {
    get silent() {
      return isSilent()
    },
    answered() {
      if (isSilent()) console.info(`[upstream] ${name} antwortet wieder, nach ${Math.round((Date.now() - since!) / 1000)} s`)
      since = null
      lastAnswer = Date.now()
    },
    timedOut(sentAt) {
      const before = isSilent()
      // An attempt sent before the last answer says nothing about the time before it.
      since ??= Math.max(sentAt, lastAnswer)
      lastTimeout = Date.now()
      if (!before && isSilent()) console.warn(`[upstream] ${name} antwortet seit ${Math.round((lastTimeout - since) / 1000)} s auf keine Anfrage`)
    },
    async signOfLife(knock) {
      if (!isSilent()) return true
      if (!underWay) {
        const ended = knock().then(() => {}, () => {}).finally(() => {
          underWay = null
        })
        underWay = { ended, until: Date.now() + SIGN_OF_LIFE_MS }
      }
      const left = underWay.until - Date.now()
      if (left > 0) {
        let timer: ReturnType<typeof setTimeout> | undefined
        await Promise.race([underWay.ended, new Promise<void>((resolve) => { timer = setTimeout(resolve, left) })])
        clearTimeout(timer)
      }
      return !isSilent()
    },
  }
}
