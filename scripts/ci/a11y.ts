#!/usr/bin/env vite-node
/// <reference lib="dom" />
/**
 * The accessibility check: every page of the built site in a real browser.
 *
 * Usage:  pnpm ci:a11y                                  the whole site (needs `pnpm build`)
 *         pnpm ci:a11y --page=/bund,/ueber              some pages
 *         pnpm ci:a11y --base=http://localhost:3000 --page=/bund    a running server, while building
 *         [--report=<file>] [--cache=<folder>] [--port=3101]
 *
 * It holds the promise of `/ueber#a11y`, WCAG 2.2 AA, as far as a program
 * can, and the parts of AAA the site meets. What is checked where, and what
 * only a person can check: `docs/accessibility.md`.
 *
 * THREE WIDTHS PER PAGE. 1280 px with a mouse and 390 px with a finger: axe as
 * the page loads and again with everything open, the layers, motion, the size
 * of the controls. 320 px, which is 1280 px at a zoom of 400 %: no scrolling
 * sideways. The Tab key walks the page at 1280 and at 320 px.
 *
 * EVERY WHOLE RUN PROVES ITS CHECKS. A check that finds nothing proves nothing
 * until it is shown to find something: each fault of `a11yFaults.ts` is put
 * into a page, and the check it is meant for has to report it. So an update of
 * axe or of Chrome that blinds a check turns the run red.
 *
 * A finding turns the run red. One that cannot be fixed at once stands in
 * `A11Y_KNOWN` with its day and reason, never as a rule switched off; an entry
 * that no longer matches anything turns a whole run red too.
 *
 * Chrome is the one installed (`channel: 'chrome'`); nothing is downloaded.
 */
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { availableParallelism, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core'
import { argAssigned } from '../lib/args'
import { limiter, sleep } from '../lib/async'
import { announcesPages, axe, controlSize, countRequests, type Finding, keyboard, layers, motion, openAll, reflow, settle, textSpacing, walk } from '../lib/a11yChecks'
import { A11Y_FAULTS } from '../lib/a11yFaults'
import { A11Y_KNOWN, type KnownGap } from '../lib/a11yKnown'
import { A11Y_PAGES, type A11yAddress, type PageAddress } from '../lib/a11yPages'
import { recordedAnswer, seedOverviews } from '../lib/a11yRecordings'
import { startBuiltServer } from '../lib/builtServer'

/**
 * Browser tabs at once: one per core, and beyond ten they wait for the one
 * process that serves the pages. A dev server hands out hundreds of modules
 * per page, so it gets three.
 */
const tab = limiter(argAssigned('base') ? 3 : Math.min(10, availableParallelism()))

type View = 'desktop' | 'handy' | 'schmal'
const VIEWS: Record<View, BrowserContextOptions> = {
  desktop: { viewport: { width: 1280, height: 800 } },
  handy: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  schmal: { viewport: { width: 320, height: 640 } },
}

interface PlacedFinding extends Finding {
  page: string
  view: View
}

interface Site {
  base: string
  /** For our own pages: the cassette is not under it. */
  drive: typeof fetch
  browser: Browser
}

const only = argAssigned('page')?.split(',')
const started = Date.now()

// The server under test catches every rejection in this process and goes on,
// so an error of our own would leave the run hanging instead of red.
let green = false
try {
  green = await run()
} catch (error) {
  console.error(error)
}
// The server's listener keeps the process alive; everything is said.
process.exit(green ? 0 : 1)

/** The whole run; true when nothing is open. */
async function run(): Promise<boolean> {
  const file = argAssigned('report')
  // So that a run that breaks off leaves no older report to be read as its own.
  if (file) writeFileSync(file, '')
  const server = await startServer()
  const browser = await chromium.launch({ channel: 'chrome' })
  const site: Site = { ...server, browser }
  try {
    const proven = only ? [] : unprovenChecks(site)
    const addresses = await addressesToCheck(site)
    const findings = (await Promise.all(addresses.map(async (address) => {
      await ready(site, address)
      return Promise.all((Object.keys(VIEWS) as View[]).map((view) => tab(() => check(site, address, view))))
    }))).flat(2)
    // Going from page to page is the layout's doing, the same on every page: asked once.
    const home = addresses[0]!.path
    findings.push(...(await withPage(site, home, 'desktop', announcesPages)).map((f) => ({ ...f, page: home, view: 'desktop' as const })))
    const blind = await proven
    const open = findings.filter((f) => !knownGap(f))
    const stale = only ? [] : A11Y_KNOWN.filter((k) => !findings.some((f) => knownGap(f) === k))
    const report = reportOf({ open, stale, blind, pages: addresses.length })
    console.log(report)
    if (file) writeFileSync(file, report)
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
    return !open.length && !stale.length && !blind.length
  } finally {
    await browser.close()
    server.stop()
  }
}

function knownGap(f: Finding & { page?: string }): KnownGap | undefined {
  return A11Y_KNOWN.find((k) => k.check === f.check && k.target.test(f.target) && (!k.page || k.page === f.page))
}

/** The server to ask: a running one (`--base`), or the build with its recordings and a state folder of its own. */
async function startServer(): Promise<Omit<Site, 'browser'> & { stop: () => void }> {
  const running = argAssigned('base')
  if (running) return { base: running.replace(/\/$/, ''), drive: fetch, stop: () => {} }
  const state = mkdtempSync(join(tmpdir(), 'a11y-state-'))
  process.env.BM_STATE_DIR = state
  // The feedback form is part of the live site, and off without this.
  process.env.NUXT_PUBLIC_SITE_FEEDBACK = 'true'
  await seedOverviews()
  const { base, drive } = await startBuiltServer({
    port: Number(argAssigned('port') ?? 3101),
    cache: argAssigned('cache') ?? undefined,
    answer: recordedAnswer,
  })
  return { base, drive, stop: () => rmSync(state, { recursive: true, force: true }) }
}

/** The addresses of `a11yPages.ts`, or those of `--page`: an address, a route of the table, or a page not listed yet. */
async function addressesToCheck({ base, drive }: Site): Promise<PageAddress[]> {
  const all = Object.entries(A11Y_PAGES).flatMap(([route, list]) => list.map((address) => ({ route, address })))
  const wanted = (only ?? []).flatMap((name): A11yAddress[] => {
    const listed = all.filter(({ route, address }) => route === name || address === name || (typeof address === 'object' && 'path' in address && address.path === name))
    return listed.length ? listed.map((l) => l.address) : [name]
  })
  let sitemap: string[] | null = null
  const out: PageAddress[] = []
  for (const address of only ? wanted : all.map((a) => a.address)) {
    if (typeof address === 'string') out.push({ path: address })
    else if ('path' in address) out.push(address)
    else {
      sitemap ??= [...(await (await drive(`${base}/sitemap.xml`)).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname)
      const path = sitemap.find((p) => address.newest.test(p))
      if (!path) throw new Error(`Die Sitemap nennt keine Seite wie ${address.newest}.`)
      out.push({ path })
    }
  }
  return out
}

/**
 * Until the server can answer a page in full: asked once without a browser.
 * The pauses a reader keeps between two requests to a Land hold for its
 * recordings too, so such a page shows „Gerade nicht abrufbar" at first and
 * its content when it is asked again. No tab waits for that.
 */
async function ready({ base, drive }: Site, { path, shows }: PageAddress): Promise<void> {
  const begun = Date.now()
  const until = begun + 40_000
  do {
    const body = await (await drive(`${base}${path}`)).text()
    if (!shows || body.includes(shows)) break
    await sleep(2_000)
  } while (Date.now() < until)
  if (Date.now() - begun > 5_000) console.log(`  ${path}: nach ${Math.round((Date.now() - begun) / 1000)} s da`)
}

/** One page, loaded and at rest, in a browser profile of its own. */
async function withPage<T>({ base, browser }: Site, path: string, view: View, use: (page: Page, status: number) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ ...VIEWS[view], locale: 'de-AT', reducedMotion: 'reduce' })
  context.setDefaultTimeout(60_000)
  const page = await context.newPage()
  countRequests(page)
  try {
    const answer = await page.goto(`${base}${path}`)
    await walk(page)
    // A dev server puts its own tools on the page.
    await page.evaluate(() => document.querySelectorAll('nuxt-devtools-frame, #nuxt-devtools-container').forEach((el) => el.remove()))
    return await use(page, answer?.status() ?? 0)
  } finally {
    await context.close()
  }
}

/** Everything one page is held against at one width. */
async function check(site: Site, address: PageAddress, view: View): Promise<PlacedFinding[]> {
  const begun = Date.now()
  const found = await withPage(site, address.path, view, async (page, status) => {
    const out: Finding[] = []
    const wrong = status !== (address.status ?? 200)
      ? `HTTP ${status}`
      : address.shows && !(await page.locator('main').innerText()).includes(address.shows) ? `„${address.shows}“ steht nicht auf der Seite` : null
    if (wrong) return [{ check: 'page', criterion: 'Die Seite selbst', target: address.path, detail: wrong }]
    if (view === 'schmal') {
      out.push(...await reflow(page), ...await keyboard(page), ...await textSpacing(page))
      if (await openAll(page)) out.push(...await reflow(page))
      return out
    }
    out.push(...await axe(page))
    if (view === 'desktop') out.push(...await keyboard(page), ...await layers(page))
    if (await openAll(page)) out.push(...await axe(page))
    out.push(...await motion(page), ...await controlSize(page, view === 'handy' ? 44 : 36))
    if (view === 'desktop') out.push(...await textSpacing(page))
    await settle(page)
    return out
  }).catch((error: unknown): Finding[] => [{ check: 'page', criterion: 'Die Seite selbst', target: address.path, detail: String(error).slice(0, 300) }])
  console.log(`${found.length ? '✘' : '✔'} ${address.path}  ${view}  (${Date.now() - begun} ms${found.length ? `, ${found.length} Stellen` : ''})`)
  return found.map((f) => ({ ...f, page: address.path, view }))
}

/** The checks that did not see the fault meant for them; none on a sound run. */
async function unprovenChecks(site: Site): Promise<string[]> {
  const unseen = await Promise.all(A11Y_FAULTS.map((fault) => tab(() => withPage(site, '/impressum', fault.view ?? 'desktop', async (page) => {
    const before = await fault.run(page)
    await page.evaluate(fault.inject)
    await settle(page)
    const seen = (await fault.run(page)).filter((f) => f.check === fault.check).length > before.filter((f) => f.check === fault.check).length
    console.log(`${seen ? '✔' : '✘'} erkennt den eingesetzten Fehler: ${fault.check} (${fault.what})`)
    return seen ? [] : [fault.check]
  }))))
  return unseen.flat()
}

/** An element's name and classes, without what differs from one to the next: the same component on forty pages is one finding. */
function kindOf(tag: string): string {
  return `${/^<([\w-]+)/.exec(tag)?.[1]} ${/ class="([^"]*)/.exec(tag)?.[1] ?? ''} ${/ type="([^"]*)/.exec(tag)?.[1] ?? ''}`
}

/** The findings as Markdown: one entry per element, however many pages show it. */
function reportOf({ open: list, stale, blind, pages }: { open: PlacedFinding[]; stale: KnownGap[]; blind: string[]; pages: number }): string {
  const lines = ['# Barrierefreiheit', '']
  if (blind.length) lines.push(`**Prüfungen, die ihren eingesetzten Fehler nicht gesehen haben:** ${blind.join(', ')}`, '')
  for (const k of stale) lines.push(`**Bekannte Lücke trifft nichts mehr** (\`a11yKnown.ts\`): ${k.check}, ${k.target}`, '')
  const groups = Map.groupBy(list, (f) => `${f.check}|${kindOf(f.target)}`)
  for (const same of [...groups.values()].sort((a, b) => a[0]!.check.localeCompare(b[0]!.check))) {
    const f = same[0]!
    const where = [...new Set(same.map((s) => `${s.page} (${s.view})`))]
    lines.push(`- **${f.check}**, ${f.criterion}: ${f.detail.replace(/\s+/g, ' ')}`, `  - \`${f.target.replace(/\s+/g, ' ')}\``, `  - ${where.slice(0, 4).join(', ')}${where.length > 4 ? ` und ${where.length - 4} weitere` : ''}`)
  }
  const sound = !list.length && !blind.length && !stale.length
  lines.push('', `${pages} Seiten in drei Breiten, ${Math.round((Date.now() - started) / 1000)} s: ${sound ? 'nichts gefunden' : `${groups.size} Befunde`}.`, '')
  return lines.join('\n')
}
