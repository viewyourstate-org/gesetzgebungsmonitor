// The built server as production starts it (plain node, its heap flags on the command line), with the harness's
// fetch cache under the server's one fetch: what a harness fetched once is replayed from disk, the rest is fetched
// and kept. For measuring the heap of the deploy sequence and of the comparisons before a deploy.
// usage (cwd = a worktree after pnpm build):
//   HARNESS_CACHE=<dir> PORT=3111 node --max-old-space-size=384 --trace-gc <this file>
// VISITORS=1 (visitors.sh, 26.12.2026) adds what readers at expired caches need: a clock that can be set forward,
// an upstream as slow as the real one, both set over port + 1000 (/?age=<hours>&lag=<ms>), and no request to a host
// other than Parliament's and RIS's — a Land is never asked for a measurement, what the cache lacks of it fails and is
// logged („NOT IN THE CACHE <host>"). The port answers how many requests to a source are open.
// OFFLINE=1 (bots.sh, 27.12.2026) is VISITORS=1 that asks nobody at all: what the cache lacks is answered as a 404 and logged with its
// address. `down=1` over the same port makes every source take the request and never answer, `down=<part of a host
// name>` the ones it names, `down=0` none.
import { existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import v8 from 'node:v8'
import { createServer } from 'node:http'

const WT = process.cwd()
const OUTPUT = `${WT}/.output/server/index.mjs`
if (!existsSync(OUTPUT)) {
  console.error(`${OUTPUT} is missing: pnpm build first`)
  process.exit(2)
}
if (!process.env.HARNESS_CACHE) {
  console.error('HARNESS_CACHE is not set')
  process.exit(2)
}
// Node strips the types of this module itself: it imports node built-ins only.
const { installFetchCache } = await import(pathToFileURL(`${WT}/scripts/lib/harnessCache.ts`).href)
const port = Number(process.env.PORT ?? 3111)
const OFFLINE = process.env.OFFLINE === '1'
const VISITORS = OFFLINE || process.env.VISITORS === '1'
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
/** A source that takes the request and never answers: it ends when the caller gives up. */
const silent = (signal) => new Promise((_, reject) => {
  if (!signal) return
  const giveUp = () => reject(signal.reason)
  if (signal.aborted) giveUp()
  else signal.addEventListener('abort', giveUp, { once: true })
})
const urlOf = (input) => String(typeof input === 'string' || input instanceof URL ? input : input.url)
if (VISITORS) {
  const net = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    const { hostname } = new URL(urlOf(input))
    if (!OFFLINE && /(?:^|\.)(?:parlament|bka)\.gv\.at$/.test(hostname)) return net(input, init)
    console.log(`NOT IN THE CACHE ${hostname}${OFFLINE ? ` ${urlOf(input)} ${String(init?.body ?? '').slice(0, 160)}` : ''}`)
    if (OFFLINE) return new Response('', { status: 404 })
    await later(1000)
    throw new TypeError('fetch failed')
  }
}
installFetchCache(process.env.HARNESS_CACHE)
if (VISITORS) {
  let aheadMs = 0
  let lagMs = 0
  let down = ''
  let open = 0
  const RealDate = Date
  globalThis.Date = class extends RealDate {
    constructor(...args) {
      if (args.length) super(...args)
      else super(RealDate.now() + aheadMs)
    }

    static now() {
      return RealDate.now() + aheadMs
    }
  }
  const cached = globalThis.fetch
  globalThis.fetch = async (input, init) => {
    open++
    try {
      if (down && (down === '1' || new URL(urlOf(input)).hostname.includes(down))) await silent(init?.signal)
      await later(lagMs)
      return await cached(input, init)
    } finally {
      open--
    }
  }
  createServer((req, res) => {
    const set = new URL(req.url, 'http://localhost').searchParams
    if (set.has('age')) aheadMs += Number(set.get('age')) * 3_600_000
    if (set.has('lag')) lagMs = Number(set.get('lag'))
    if (set.has('down')) down = set.get('down') === '0' ? '' : set.get('down')
    res.end(String(open))
  }).listen(port + 1000, '127.0.0.1')
}
process.env.NITRO_PORT = String(port)
process.env.PORT = String(port)
console.log(`HEAP LIMIT ${Math.round(v8.getHeapStatistics().heap_size_limit / 1048576)} MB, node ${process.version}`)
// The built server starts its listener on import.
await import(pathToFileURL(OUTPUT).href)
console.log(`built server of ${WT} on http://127.0.0.1:${port}`)
