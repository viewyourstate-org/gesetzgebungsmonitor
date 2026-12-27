/**
 * Whether a source has gone silent — it takes every request and answers
 * none — and what a read does then (27.12.2026).
 *
 * WHY. Parliament was silent for an hour in the night to 27.12.2026. Each
 * read learns that for itself, in three attempts of 8 s, so a page waited 25
 * s for one read and 76 for three that follow each other, and the next page
 * began the same wait anew. What one read has learned holds for the next.
 *
 * HOW. The source counts as silent once `SILENT_AFTER_ATTEMPTS` attempts
 * went unanswered over `SILENT_AFTER_MS`, with no answer to anything in
 * between: as many and as long as one read's own attempts, so no read gives
 * up on a source that another would still have reached. Both, because a
 * document may take 20 to 30 s for one attempt: the time alone would let a
 * single slow PDF speak for the whole source.
 *
 * From then on no read waits it out: one request alone is under way at a
 * time (`knock`), and every read waits for ITS answer, `SIGN_OF_LIFE_MS`
 * after it was due at the most. It is always the same small request and
 * never the read's own, whose address may be the one thing that hangs. An
 * answer of any status ends the silence for all of them, and they go on as
 * if nothing had been. So the first page after the outage is a whole one,
 * and a source that hangs is asked once in 8 s, not by all.
 *
 * An answer that comes later than the sign of life was waited for still
 * ends the silence: `knock` has `KNOCK_TIMEOUT_MS`.
 *
 * Pure module: no Nitro, so vitest can execute it directly.
 */

/** From the first unanswered attempt to the last: one read's three attempts at Parliament take 24.6 s. */
export const SILENT_AFTER_MS = 20_000

/** Unanswered attempts, whoever's: those of one read at Parliament (`upstream/parliament.ts`). */
export const SILENT_AFTER_ATTEMPTS = 3

/** How long a read waits for a silent source to answer the one request under way. Parliament answers in 0.1 to 0.5 s. */
export const SIGN_OF_LIFE_MS = 2_000

/** How long the one request has: an attempt's time at Parliament. The next is sent only after it. */
export const KNOCK_TIMEOUT_MS = 8_000

export interface Silence {
  /** The source answered an attempt, whatever the status. */
  answered(): void
  /** An attempt sent at `sentAt` ran out its whole timeout without an answer. */
  timedOut(sentAt: number): void
  readonly silent: boolean
  /** Whether it was silent at any moment since `at`. */
  silentSince(at: number): boolean
  /**
   * Whether the source may be asked: at once while it is not silent.
   * Otherwise once `knock`, the one request under way, has been answered, and
   * false when it was not in time. It is sent only if none is under way.
   */
  signOfLife(): Promise<boolean>
}

/**
 * `name` is the host, for the two lines the log gets: when it went silent,
 * when it answered again. `knock` resolves with an answer of any status and
 * rejects without one.
 */
export function createSilence(name: string, knock: () => Promise<unknown>): Silence {
  /** The first unanswered attempt since the last answer, and how many there were. */
  let since: number | null = null
  let unanswered = 0
  let lastTimeout = 0
  let lastAnswer = 0
  /** When the last silence ended. */
  let ended = 0
  let underWay: { ended: Promise<void>; until: number } | null = null

  const isSilent = () => since !== null && unanswered >= SILENT_AFTER_ATTEMPTS && lastTimeout - since >= SILENT_AFTER_MS

  const answered = () => {
    lastAnswer = Date.now()
    if (isSilent()) {
      console.info(`[upstream] ${name} antwortet wieder, nach ${Math.round((lastAnswer - since!) / 1000)} s`)
      ended = lastAnswer
    }
    since = null
    unanswered = 0
  }

  return {
    get silent() {
      return isSilent()
    },
    silentSince: (at) => isSilent() || ended >= at,
    answered,
    timedOut(sentAt) {
      const before = isSilent()
      /* Hours may lie between two attempts on a quiet site: a lone failure
       * long before this one is no part of the same silence. */
      if (!before && sentAt - lastTimeout > SILENT_AFTER_MS) {
        since = null
        unanswered = 0
      }
      // An attempt sent before the last answer says nothing about the time before it.
      since ??= Math.max(sentAt, lastAnswer)
      unanswered++
      lastTimeout = Date.now()
      if (!before && isSilent()) console.warn(`[upstream] ${name} antwortet seit ${Math.round((lastTimeout - since) / 1000)} s auf keine Anfrage`)
    },
    async signOfLife() {
      if (!isSilent()) return true
      if (!underWay) {
        const over = knock().then(answered, () => {}).finally(() => {
          underWay = null
        })
        underWay = { ended: over, until: Date.now() + SIGN_OF_LIFE_MS }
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
