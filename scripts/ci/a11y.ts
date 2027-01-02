#!/usr/bin/env vite-node
/// <reference lib="dom" />
/**
 * The accessibility check: every page of the built site in a real browser.
 *
 * Usage:  pnpm ci:a11y                                  the whole site (needs `pnpm build`)
 *         pnpm ci:a11y --page=/bund,/ueber              some pages
 *         pnpm ci:a11y --base=http://localhost:3000 --page=/bund    a running server, while building
 *         [--report=<file>] [--cache=<folder>] [--port=<a free one>]
 *
 * It holds the promise of `/ueber#a11y`, WCAG 2.2 AA, as far as a program
 * can, and the parts of AAA the site meets. What is checked where, and what
 * only a person can check: `docs/accessibility.md`.
 *
 * THREE WIDTHS PER PAGE. 1280 px with a mouse and 390 px with a finger: axe as
 * the page loads and again with everything open, the layers, motion, the size
 * of the controls. 320 px, which is 1280 px at a zoom of 400 %: no scrolling
 * sideways. The Tab key walks the page at 1280 and at 320 px, at 1280 px once
 * more with everything open.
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
import { announcesPages, axe, controlSize, type Finding, keyboard, layers, motion, openAll, prepare, reflow, settle, textSpacing, walk } from '../lib/a11yChecks'
import { A11Y_FAULTS } from '../lib/a11yFaults'
import { A11Y_KNOWN } from '../lib/a11yKnown'
import { A11Y_PAGES, type A11yAddress, type PageAddress } from '../lib/a11yPages'
import { type A11yRun, isSound, knownGap, type PlacedFinding, reportOf, type View } from '../lib/a11yReport'
import { startBuiltServer } from '../lib/builtServer'
import { seedOverviews } from '../lib/pageRecordings'
import type { DraftsResponse } from '../../shared/types'
import { draftPath } from '../../shared/utils/procedureRoot'

/**
 * Browser tabs at once: one per core, and beyond ten they wait for the one
 * process that serves the pages. A dev server hands out hundreds of modules
 * per page, so it gets three.
 */
const tab = limiter(argAssigned('base') ? 3 : Math.min(10, availableParallelism()))
/** Pages asked at once before a tab opens them: each may read a procedure's documents first. */
const warmUp = limiter(5)

const VIEWS: Record<View, BrowserContextOptions> = {
  desktop: { viewport: { width: 1280, height: 800 } },
  handy: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  schmal: { viewport: { width: 320, height: 640 } },
}

/**
 * The site takes the reader's own system font (`--font-sans`), and they differ
 * in width: what fits with a Mac's runs off a 320 px screen with the one of a
 * Linux machine (three places on 02.01.2027, all green on the Mac). So the narrow
 * screen is checked with a wide one on every machine: Verdana on a Mac and on
 * Windows, and on Linux DejaVu Sans, which is drawn to the same widths.
 */
const WIDE_FONT = ':root { --font-sans: Verdana, "DejaVu Sans", sans-serif !important; }'
/** „Regierungsvorlage" at 16 px: 149 px wide in Verdana, 135 in a Mac's system font, 134 in Arial. */
const WIDE_WORD_PX = 145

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
    const { addresses, notes } = await addressesToCheck(site)
    const findings = (await Promise.all(addresses.map(async (address) => {
      await warmUp(() => ready(site, address))
      return Promise.all((Object.keys(VIEWS) as View[]).map((view) => tab(() => check(site, address, view))))
    }))).flat(2)
    // Going from page to page is the layout's doing, the same on every page: asked once.
    const home = addresses[0]!.path
    findings.push(...await placed(home, 'desktop', withPage(site, home, 'desktop', announcesPages)))
    const result: A11yRun = {
      open: findings.filter((f) => !knownGap(f)),
      stale: only ? [] : A11Y_KNOWN.filter((k) => !findings.some((f) => knownGap(f) === k)),
      blind: await proven,
      notes,
      pages: addresses.length,
      seconds: Math.round((Date.now() - started) / 1000),
    }
    const report = reportOf(result)
    console.log(report)
    if (file) writeFileSync(file, report)
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
    return isSound(result)
  } finally {
    await browser.close()
    server.stop()
  }
}

/** A check's findings with their page. One that breaks off is a finding too, not the end of the report. */
async function placed(page: string, view: View, findings: Promise<Finding[]>): Promise<PlacedFinding[]> {
  const found = await findings.catch((error: unknown): Finding[] => [{ check: 'page', criterion: 'Die Seite selbst', target: page, detail: String(error).slice(0, 300) }])
  return found.map((f) => ({ ...f, page, view }))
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
  const { base, drive } = await startBuiltServer({ port: Number(argAssigned('port') ?? 0), cache: argAssigned('cache') ?? undefined })
  return { base, drive, stop: () => rmSync(state, { recursive: true, force: true }) }
}

/** The addresses of `a11yPages.ts`, or those of `--page`: an address, a route of the table, or a page not listed yet. */
async function addressesToCheck({ base, drive }: Site): Promise<{ addresses: PageAddress[]; notes: string[] }> {
  const all = Object.entries(A11Y_PAGES).flatMap(([route, list]) => list.map((address) => ({ route, address })))
  const wanted = (only ?? []).flatMap((name): A11yAddress[] => {
    const listed = all.filter(({ route, address }) => route === name || address === name || (typeof address === 'object' && 'path' in address && address.path === name))
    return listed.length ? listed.map((l) => l.address) : [name]
  })
  const notes: string[] = []
  const addresses: PageAddress[] = []
  for (const address of only ? wanted : all.map((a) => a.address)) {
    if (typeof address === 'string') addresses.push({ path: address })
    else if ('path' in address) addresses.push(address)
    else {
      const { items } = (await (await drive(`${base}/api/drafts?status=open`)).json()) as DraftsResponse
      if (items[0]) addresses.push({ path: draftPath(items[0].gp, items[0].inr), shows: address.openDraft.shows })
      // There are such weeks, in summer above all.
      else notes.push('die Seite eines Entwurfs mit laufender Frist, weil gerade keine läuft.')
    }
  }
  return { addresses, notes }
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

/** Sets `WIDE_FONT`, and throws where the page is not wider for it: another name in `theme.css`, or a machine without the font. */
async function wideFont(page: Page): Promise<void> {
  await page.addStyleTag({ content: WIDE_FONT })
  const width = await page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d')!
    pen.font = `16px ${getComputedStyle(document.body).fontFamily}`
    return Math.round(pen.measureText('Regierungsvorlage').width)
  })
  if (width < WIDE_WORD_PX) throw new Error(`Die breite Schrift greift nicht: „Regierungsvorlage“ ist ${width} px breit statt mindestens ${WIDE_WORD_PX}.`)
}

/** One page, loaded and at rest, in a browser profile of its own. */
async function withPage<T>({ base, browser }: Site, path: string, view: View, use: (page: Page, status: number) => Promise<T>): Promise<T> {
  const context = await browser.newContext({ ...VIEWS[view], locale: 'de-AT', reducedMotion: 'reduce' })
  context.setDefaultTimeout(60_000)
  const page = await context.newPage()
  await prepare(page)
  try {
    const answer = await page.goto(`${base}${path}`)
    if (view === 'schmal') await wideFont(page)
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
  const found = await placed(address.path, view, withPage(site, address.path, view, async (page, status) => {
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
    if (await openAll(page)) {
      out.push(...await axe(page))
      if (view === 'desktop') out.push(...await keyboard(page))
    }
    out.push(...await motion(page), ...await controlSize(page, view === 'handy' ? 44 : 36))
    if (view === 'desktop') out.push(...await textSpacing(page))
    await settle(page)
    return out
  }))
  console.log(`${found.length ? '✘' : '✔'} ${address.path}  ${view}  (${Date.now() - begun} ms${found.length ? `, ${found.length} Stellen` : ''})`)
  return found
}

/** The checks that did not see the fault meant for them; none on a sound run. */
async function unprovenChecks(site: Site): Promise<string[]> {
  const unseen = await Promise.all(A11Y_FAULTS.map((fault) => tab(async () => {
    const missed = await withPage(site, '/impressum', fault.view ?? 'desktop', async (page) => {
      const before = await fault.run(page)
      await page.evaluate(fault.inject)
      await settle(page)
      const after = await fault.run(page)
      const times = (found: Finding[], check: string) => found.filter((f) => f.check === check).length
      return fault.checks.filter((check) => times(after, check) <= times(before, check))
    }).catch((error: unknown) => fault.checks.map((check) => `${check} (${String(error).slice(0, 200)})`))
    console.log(`${missed.length ? '✘' : '✔'} erkennt den eingesetzten Fehler: ${(missed.length ? missed : fault.checks).join(', ')} (${fault.what})`)
    return missed
  })))
  return unseen.flat()
}
