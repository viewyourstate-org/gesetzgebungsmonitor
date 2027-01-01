/**
 * The built server (`.output/`, after `pnpm build`) in this process, with the
 * cassette under its one `fetch`: for the two checks that ask the pages
 * themselves, `scripts/ci/ssrSmoke.ts` and `scripts/ci/a11y.ts`. Why the
 * bundle and not a dev server or `@nuxt/test-utils`: the smoke test's header.
 */
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { installFetchCache } from './harnessCache'

const OUTPUT = '.output/server/index.mjs'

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
  port: number
  /** The cassette's folder; without one the main checkout's. */
  cache?: string
  /** Asked before the cassette and the network; null lets a request through to them. */
  answer?: (url: string) => Response | null
}

/**
 * The main checkout's cassette, whichever working copy asks: a fresh copy has
 * none, and would ask Parliament and the RIS for everything once more.
 */
function mainCassette(): string {
  const git = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
  return join(git, '..', '.cache', 'ssr-cassette')
}

/** Starts the server and waits until it answers. Without a build the process ends with 2. */
export async function startBuiltServer({ port, cache = mainCassette(), answer }: BuiltServerOptions): Promise<BuiltServer> {
  if (!existsSync(OUTPUT)) {
    console.error(`${OUTPUT} fehlt — dieser Test prüft das gebaute Artefakt. Zuerst: pnpm build`)
    process.exit(2)
  }
  const drive = globalThis.fetch
  installFetchCache(cache)
  if (answer) {
    const recorded = globalThis.fetch
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) =>
      answer(typeof input === 'string' ? input : 'url' in input ? input.url : String(input)) ?? recorded(input, init)) as typeof fetch
  }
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
      await new Promise((r) => setTimeout(r, 500))
    }
  }
  throw new Error(`Der gebaute Server antwortet nach 30 s nicht auf ${base}`)
}
