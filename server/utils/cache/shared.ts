/**
 * One read for all who ask in the same moment.
 *
 * WHY (01.01.2027). Nitro unpacks and parses a cache entry once per caller.
 * Callers that waited for the same answer go on in the same moment, and the
 * runtime takes them step by step together, so all their copies are alive at
 * once. After Parliament had been silent for 22 s, 121 waiting pages each
 * unpacked the RIS map of GP XXVII: 169 MB in one second, over a heap of 384,
 * and the app died (`FATAL ERROR: Reached heap limit`). A larger heap only
 * moves the number of pages it takes: the same moment asked for 655 MB at
 * twice the rate. So whoever asks while a read of the key runs gets that one.
 *
 * Nothing is held after it: the next caller reads the cache again. For a
 * value kept for minutes, `held.ts`.
 *
 * THE ANSWER IS SHARED: read it, never change it. That held already for
 * callers that wait for one refresh, whom Nitro hands the same object.
 *
 * Pure module, no Nitro globals.
 */
import { isWaitingForFresh } from './stale'

/**
 * The promise under `key` while it runs. Who waits for fresh values waits for
 * a rebuild, which a visitor must not, so the two are apart.
 */
export function sharedWhileRunning<T>(running: Map<string, Promise<T>>, key: string, read: () => Promise<T>): Promise<T> {
  const of = `${key}:${isWaitingForFresh() ? 'fresh' : 'stale'}`
  const shared = running.get(of) ?? read().finally(() => running.delete(of))
  running.set(of, shared)
  return shared
}

/** `read`, shared so by its key: for a cached function whose value is large and read by every page of a kind. */
export function sharedReads<T>(read: (key: string) => Promise<T>): (key: string) => Promise<T> {
  const running = new Map<string, Promise<T>>()
  return (key) => sharedWhileRunning(running, key, () => read(key))
}
