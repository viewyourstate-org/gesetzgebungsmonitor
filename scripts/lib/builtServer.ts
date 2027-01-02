/**
 * The built server (`.output/`, after `pnpm build`) in this process, with the
 * cassette under its one `fetch`: for the two checks that ask the pages
 * themselves, `scripts/ci/ssrSmoke.ts` and `scripts/ci/a11y.ts`. Why the
 * bundle and not a dev server or `@nuxt/test-utils`: the smoke test's header.
 *
 * No Land and no EU site is asked, and no answer that names private persons
 * is written down: both hold for every check that starts its server here.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { sleep } from './async'
import { installFetchCache, isBegutSearch, isFilterList } from './harnessCache'
import { namesPersons } from './namedPersons'
import { recordedAnswer } from './pageRecordings'

const OUTPUT = '.output/server/index.mjs'

/**
 * How old a list on the disk may be. A document stays what it was; a list
 * held for good is the day it was fetched: the newest draft of the cassette
 * was the same one from September to January, its Frist long over, and the
 * page with the door to take part was never opened (02.01.2027).
 */
const LIST_DAYS = 7

export interface BuiltServer {
  base: string
  /**
   * The real `fetch`, taken before the cassette. Our own pages are asked with
   * it: through the cassette a rendered page would lie on the disk as an
   * „upstream answer", and the next run would check its own print.
   */
  drive: typeof fetch
}

export interface BuiltServerOptions {
  /** Without one any that is free. */
  port?: number
  /** The cassette's folder; without one the main checkout's. */
  cache?: string
}

/**
 * The main checkout's cassette, whichever working copy asks: a fresh copy has
 * none, and would ask Parliament and the RIS for everything once more.
 */
function mainCassette(): string {
  const git = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
  return join(git, '..', '.cache', 'ssr-cassette')
}

/**
 * The port, held for a moment to see that nobody has it. The server only logs
 * that its port is taken, and the run would then ask whoever has it: the
 * build of another working copy, reported as this one's.
 */
function freePort(wanted = 0): Promise<number> {
  return new Promise((found, failed) => {
    const probe = createServer().once('error', failed).listen(wanted, () => {
      const address = probe.address()
      probe.close(() => found(typeof address === 'object' && address ? address.port : wanted))
    })
  })
}

/** Starts the server and waits until it answers. Without a build the process ends with 2. */
export async function startBuiltServer({ port: wanted, cache = mainCassette() }: BuiltServerOptions): Promise<BuiltServer> {
  if (!existsSync(OUTPUT)) {
    console.error(`${OUTPUT} fehlt — dieser Test prüft das gebaute Artefakt. Zuerst: pnpm build`)
    process.exit(2)
  }
  const port = await freePort(wanted)
  const drive = globalThis.fetch
  const listsFrom = new Date(Date.now() - LIST_DAYS * 86_400_000)
  installFetchCache(cache, {
    fresh: (url) => (isFilterList(url) || isBegutSearch(url)) && listsFrom,
    never: namesPersons,
  })
  const replayed = globalThis.fetch
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
    recordedAnswer(typeof input === 'string' ? input : 'url' in input ? input.url : String(input)) ?? replayed(input, init)) as typeof fetch
  process.env.NITRO_PORT = String(port)
  process.env.PORT = String(port)
  // The built server starts its listener on import, and the import returns before it is bound.
  await import(pathToFileURL(OUTPUT).href)
  const base = `http://127.0.0.1:${port}`
  for (let i = 0; i < 60; i++) {
    try {
      await drive(`${base}/api/dashboard`, { signal: AbortSignal.timeout(2_000) })
      return { base, drive }
    } catch {
      await sleep(500)
    }
  }
  throw new Error(`Der gebaute Server antwortet nach 30 s nicht auf ${base}`)
}
