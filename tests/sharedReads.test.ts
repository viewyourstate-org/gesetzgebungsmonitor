/**
 * One read for all who ask in the same moment (`server/utils/cache/shared.ts`,
 * 01.01.2027).
 *
 * After Parliament had been silent for 22 s, 121 waiting pages went on in the
 * same moment, and each unpacked its own copy of a period's RIS map: the heap
 * was full in a second.
 *
 * Runs nitropack's own `defineCachedFunction` over a storage that counts what
 * it hands out, so the test sees how many copies there are.
 */
import { describe, expect, it, vi } from 'vitest'
import { sharedReads } from '../server/utils/cache/shared'
import { waitingForFresh } from '../server/utils/cache/stale'
import { nitroDefineCachedFunction } from './helpers/nitropack'

const PAGES = 121

/** A cached function with its entry in place, and how often the entry was unpacked since. */
async function filled(value: unknown) {
  const stored = new Map<string, string>()
  const storage = {
    unpacked: 0,
    getItem: async (key: string) => {
      const raw = stored.get(key)
      if (raw === undefined) return null
      storage.unpacked++
      return JSON.parse(raw) as unknown
    },
    setItem: async (key: string, entry: unknown) => void stored.set(key, JSON.stringify(entry)),
  }
  const read = nitroDefineCachedFunction(storage)(async (_gp: string) => value, { name: 'map', getKey: (gp: string) => gp, maxAge: 60, swr: false })
  await read('XXVII')
  storage.unpacked = 0
  return { storage, read }
}

describe('a cached map many pages ask for at once', () => {
  it('is unpacked once per page without the shared read', async () => {
    const { storage, read } = await filled({ rows: [1] })
    await Promise.all(Array.from({ length: PAGES }, () => read('XXVII')))
    expect(storage.unpacked).toBe(PAGES)
  })

  it('is unpacked once for all of them with it', async () => {
    const { storage, read } = await filled({ rows: [1] })
    const shared = sharedReads(read)
    const got = await Promise.all(Array.from({ length: PAGES }, () => shared('XXVII')))
    expect(storage.unpacked).toBe(1)
    expect(got).toHaveLength(PAGES)
    expect(new Set(got).size).toBe(1)
    expect(got[0]).toEqual({ rows: [1] })
  })
})

describe('sharedReads', () => {
  it('holds nothing once the read is over', async () => {
    const read = vi.fn(async (key: string) => ({ key }))
    const shared = sharedReads(read)
    const first = await shared('a')
    expect(await shared('a')).not.toBe(first)
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('keeps the keys apart', async () => {
    const shared = sharedReads(async (key: string) => key)
    expect(await Promise.all([shared('a'), shared('b'), shared('a')])).toEqual(['a', 'b', 'a'])
  })

  it('never lets a visitor wait for the rebuild a direct request waits for', async () => {
    let rebuilt: (value: string) => void = () => {}
    const read = vi.fn()
      .mockImplementationOnce(() => new Promise<string>((resolve) => { rebuilt = resolve }))
      .mockImplementationOnce(async () => 'stale')
    const shared = sharedReads<string>(read)
    const direct = waitingForFresh(() => shared('a'))
    expect(await shared('a')).toBe('stale')
    rebuilt('fresh')
    expect(await direct).toBe('fresh')
  })

  it('gives a failure to everyone who waited, and the next caller asks again', async () => {
    const read = vi.fn<(key: string) => Promise<string>>().mockRejectedValueOnce(new Error('502')).mockResolvedValueOnce('ok')
    const shared = sharedReads(read)
    const both = await Promise.allSettled([shared('a'), shared('a')])
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected'])
    expect(await shared('a')).toBe('ok')
    expect(read).toHaveBeenCalledTimes(2)
  })
})
