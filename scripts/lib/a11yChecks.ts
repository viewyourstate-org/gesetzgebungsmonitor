/// <reference lib="dom" />
/// <reference lib="dom.iterable" />
/**
 * The checks of `pnpm ci:a11y`, each on a page that is already open in the
 * browser. What they cover of WCAG 2.2 and what none of them sees:
 * `docs/accessibility.md`.
 *
 * NO LIST OF COMPONENTS ANYWHERE: a check finds what it works on from the
 * markup (what opens, what takes the focus, what moves), so a component
 * written tomorrow is checked without anyone naming it here.
 *
 * A function handed to `page.evaluate` runs in the browser and sees nothing
 * of this module: what it needs is passed in or stands inside it.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { AxeResults, NodeResult, RunOptions } from 'axe-core'
import type { Page, Request } from 'playwright-core'
import { sleep } from './async'

export interface Finding {
  /** The rule, or the check where no rule names it. Faults and known gaps name it too. */
  check: string
  /** What of WCAG it breaks, in words a reader of the report knows. */
  criterion: string
  /** The element, as its opening tag. */
  target: string
  detail: string
}

/** How much of an element's markup names it in a finding. */
const TAG_LENGTH = 300

declare global {
  interface Window {
    axe: { run: (context: unknown, options: unknown) => Promise<AxeResults> }
    a11yStops: Element[]
    a11yLast: Element | null
    a11yTag: (el: Element) => string
    a11yStretched: (el: Element) => { box: DOMRect; holder: Element } | null
  }
}

/** Has to be called on a new page before it goes anywhere: the checks count its requests and bring two helpers along. */
export async function prepare(page: Page): Promise<void> {
  const open = new Set<Request>()
  openRequests.set(page, open)
  page.on('request', (r) => open.add(r))
  page.on('requestfinished', (r) => open.delete(r))
  page.on('requestfailed', (r) => open.delete(r))
  await page.addInitScript((length) => {
    window.a11yTag = (el) => el.outerHTML.slice(0, length)
    // The area of a control that reaches past its own box by an `::after`
    // laid over the row, and the element that one is placed in.
    window.a11yStretched = (el) => {
      const after = getComputedStyle(el, '::after')
      if (after.content === 'none' || after.position !== 'absolute') return null
      let holder = el
      while (getComputedStyle(holder).position === 'static' && holder.parentElement) holder = holder.parentElement
      const at = holder.getBoundingClientRect()
      const px = Number.parseFloat
      return { holder, box: new DOMRect(at.left + holder.clientLeft + px(after.left), at.top + holder.clientTop + px(after.top), px(after.width), px(after.height)) }
    }
  }, TAG_LENGTH)
}

/* ------------------------------------------------------------------ *
 * axe
 * ------------------------------------------------------------------ */

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')

/**
 * axe's rules that are off by default and hold here: the AA rule on target
 * size, the AAA rules, and the experimental ones that speak for an A or AA
 * criterion. Everything axe switches on by itself (A, AA, its best practices)
 * runs too, and every one of them fails the run: what the site meets today
 * it does not lose unseen tomorrow. Each has its fault in `a11yFaults.ts`.
 */
export const AXE_ALSO = [
  'target-size', // 2.5.8 AA
  'color-contrast-enhanced', // 1.4.6 AAA, our own rule
  'meta-refresh-no-exceptions', // 2.2.4 AAA
  'label-content-name-mismatch', // 2.5.3 A
  'css-orientation-lock', // 1.3.4 AA
  'focus-order-semantics', // 4.1.2 A
  'p-as-heading', // 1.3.1 A
  'table-fake-caption', // 1.3.1 A
  'td-has-header', // 1.3.1 A
] as const

/** axe over the page as it stands. */
export async function axe(page: Page): Promise<Finding[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(AXE_SOURCE)
  const options: RunOptions = {
    resultTypes: ['violations'],
    rules: Object.fromEntries(AXE_ALSO.map((id) => [id, { enabled: true }])),
  }
  const result = await page.evaluate((opts) => window.axe.run(document, opts), options)
  const spoken = result.violations.find((v) => v.id === 'label-content-name-mismatch')
  if (spoken) spoken.nodes = await wrongWords(page, spoken.nodes)
  return result.violations.flatMap((v) => v.nodes.map((node) => ({
    check: v.id,
    criterion: criterionOf(v.tags),
    target: node.html.slice(0, TAG_LENGTH),
    detail: [...node.any, ...node.all, ...node.none].map((c) => c.message).join(' ') || v.help,
  })))
}

/**
 * 2.5.3 is for whoever says a button's words to press it. axe compares
 * characters, and „Z 3 → Z 4" is read out as „Z 3 wird zu Z 4": the sign
 * nobody says is missing, the words are all there. Left are the elements
 * whose name lacks a word, or has them in another order.
 */
async function wrongWords(page: Page, nodes: NodeResult[]): Promise<NodeResult[]> {
  const wrong = await page.evaluate((selectors) => selectors.map((selector) => {
    const el = document.querySelector<HTMLElement>(selector)
    if (!el) return true
    const ids = el.getAttribute('aria-labelledby')?.split(' ')
    const name = ids ? ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : el.getAttribute('aria-label') ?? ''
    const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{N}§]+/gu) ?? []
    const said = words(name)
    let at = -1
    return words(el.innerText).some((word) => (at = said.indexOf(word, at + 1)) < 0)
  }), nodes.map((node) => node.target.join(' ')))
  return nodes.filter((_, i) => wrong[i])
}

/** `['wcag2aa', 'wcag143']` → „WCAG 1.4.3 (AA)"; axe's own advice has no criterion. */
function criterionOf(tags: readonly string[]): string {
  const level = tags.find((t) => /^wcag2\d?a{1,3}$/.test(t))?.replace(/^wcag2\d?/, '').toUpperCase()
  const numbers = tags.flatMap((t) => /^wcag(\d)(\d)(\d+)$/.exec(t)?.slice(1).join('.') ?? [])
  return numbers.length ? `WCAG ${numbers.join(', ')}${level ? ` (${level})` : ''}` : 'Best Practice'
}

/* ------------------------------------------------------------------ *
 * Opening what opens
 * ------------------------------------------------------------------ */

/**
 * Opens everything that opens in place: every `<details>` and every button
 * with `aria-expanded="false"`, and again what that brought up. Gives back how
 * many it opened. What opens a layer over the page (`aria-haspopup`) is left
 * to `layers`, and a row that opens by its address (a link) to an address in
 * `a11yPages.ts`.
 */
export async function openAll(page: Page): Promise<number> {
  let opened = 0
  for (let round = 0; round < 4; round++) {
    const now = await page.evaluate(() => {
      let n = 0
      for (const el of document.querySelectorAll<HTMLDetailsElement>('details:not([open])')) {
        el.open = true
        n++
      }
      for (const el of document.querySelectorAll<HTMLButtonElement>('button[aria-expanded="false"]:not([aria-haspopup]):not(:disabled)')) {
        if (!el.checkVisibility()) continue
        el.click()
        n++
      }
      return n
    })
    if (!now) break
    opened += now
    await settle(page)
  }
  return opened
}

/** What `prepare` counts and `settle` waits for. */
const openRequests = new WeakMap<Page, Set<Request>>()

/**
 * Until the page has come to rest: nothing asked of the server for a moment,
 * and the browser has drawn and has nothing left to do, which on a busy
 * machine may bring the next request. Not Playwright's `networkidle`: it is reached
 * once per page load, so what a section asks for when it is opened would not
 * be waited for. Two minutes at the most: a comparison nobody has asked for
 * yet reads its documents first, and the first run of a cassette is slow, not
 * broken.
 */
export async function settle(page: Page): Promise<void> {
  const open = openRequests.get(page)
  if (!open) throw new Error('prepare(page) fehlt.')
  const until = Date.now() + 120_000
  do {
    for (let quiet = 0; quiet < 3; quiet = open.size ? 0 : quiet + 1) {
      if (Date.now() > until) throw new Error(`Nach 120 s noch offen: ${[...open].map((r) => r.url()).slice(0, 3).join(', ')}`)
      await sleep(30)
    }
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestIdleCallback(() => done(), { timeout: 2_000 })))))
  } while (open.size)
}

/** To one end of the page, and until what follows the scrolling is drawn: a heading that sticks, the chapter one is in. */
async function scrollToEnd(page: Page, end: 'top' | 'bottom'): Promise<void> {
  await page.evaluate((to) => scrollTo({ top: to === 'top' ? 0 : document.body.scrollHeight, behavior: 'instant' }), end)
  await settle(page)
}

/** Scrolls once through the page and back: some sections load only when they come into sight. */
export async function walk(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
      scrollTo({ top: y, behavior: 'instant' })
      // Two drawn frames, not a time: a busy machine draws none in 15 ms, and what waits to come into sight never does.
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    }
  })
  await scrollToEnd(page, 'top')
}

/* ------------------------------------------------------------------ *
 * Layers over the page, and the way from page to page
 * ------------------------------------------------------------------ */

/**
 * Every layer that opens over the page (a calendar, a dialog): the focus
 * goes into it, axe finds nothing in it, Escape closes it and the focus is
 * back on what opened it.
 */
export async function layers(page: Page): Promise<Finding[]> {
  // From the page's end: the feedback button is there only once one has scrolled.
  await scrollToEnd(page, 'bottom')
  const buttons = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[aria-haspopup]:not(:disabled)')]
    .filter((el) => el.checkVisibility({ visibilityProperty: true }))
    .map((el, i) => {
      el.dataset.a11yLayer = String(i)
      return { selector: `[data-a11y-layer="${i}"]`, tag: window.a11yTag(el) }
    }))
  const found: Finding[] = []
  for (const { selector, tag } of buttons) {
    const report = (check: string, criterion: string, detail: string) => found.push({ check, criterion, target: tag, detail })
    await scrollToEnd(page, 'bottom')
    await page.focus(selector)
    await page.keyboard.press('Enter')
    const inLayer = await page.waitForFunction((button) => {
      const at = document.activeElement
      return !!at && at !== document.body && at !== document.querySelector(button)
    }, selector, { timeout: 2_000 }).then(() => true, () => false)
    if (!inLayer) report('layer-focus', 'WCAG 2.4.3 (A)', 'Der Fokus geht nicht in das, was der Knopf öffnet.')
    await settle(page)
    found.push(...await axe(page))
    await page.keyboard.press('Escape')
    const back = await page.waitForFunction((button) => document.activeElement === document.querySelector(button), selector, { timeout: 2_000 }).then(() => true, () => false)
    if (!back) report('layer-return', 'WCAG 2.1.2, 2.4.3 (A)', 'Nach Escape ist der Fokus nicht wieder auf dem Knopf.')
  }
  await scrollToEnd(page, 'top')
  return found
}

/**
 * 4.1.3: a click on a link changes the page without loading it anew, which a
 * screen reader does not notice by itself. So the new page's title has to
 * stand in a live region.
 */
export async function announcesPages(page: Page): Promise<Finding[]> {
  const link = page.locator('header a[href^="/"]:not([aria-current]):visible, footer a[href^="/"]:not([aria-current]):visible').first()
  const tag = await link.evaluate((el) => window.a11yTag(el))
  const before = page.url()
  await link.click()
  await page.waitForURL((url) => url.href !== before)
  await settle(page)
  const said = await page.waitForFunction(() => {
    // The announcer may keep its region in a shadow root.
    const roots = [document, ...[...document.querySelectorAll('*')].flatMap((el) => el.shadowRoot ?? [])]
    return roots.some((root) => [...root.querySelectorAll('[aria-live]:not([aria-live="off"]), [role="alert"], [role="status"]')]
      .some((el) => document.title !== '' && el.textContent?.includes(document.title)))
  }, null, { timeout: 2_000 }).then(() => true, () => false)
  return said ? [] : [{ check: 'page-announced', criterion: 'WCAG 4.1.3 (AA)', target: tag, detail: 'Die neue Seite wird einem Screenreader nicht angesagt.' }]
}

/* ------------------------------------------------------------------ *
 * Reflow and text spacing
 * ------------------------------------------------------------------ */

/** 1.4.10: at this width the page does not scroll sideways. What is wider than the screen is named. */
export async function reflow(page: Page, check = 'reflow', criterion = 'WCAG 1.4.10 (AA)'): Promise<Finding[]> {
  const wide = await page.evaluate(() => {
    const width = document.documentElement.clientWidth
    if (document.documentElement.scrollWidth <= width) return null
    const scrolls = (el: Element | null): boolean => !!el && el !== document.body && el !== document.documentElement &&
      (/auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement))
    const out = [...document.querySelectorAll('body *')]
      .filter((el) => el.getBoundingClientRect().right > width + 1 && !scrolls(el.parentElement))
    // The innermost ones: an outer element is only as wide as what it holds.
    const inner = out.filter((el) => !out.some((other) => other !== el && el.contains(other)))
    return { width, page: document.documentElement.scrollWidth, tags: inner.slice(0, 5).map((el) => window.a11yTag(el)) }
  })
  return (wide?.tags.length ? wide.tags : wide ? ['(kein einzelnes Element)'] : [])
    .map((target) => ({ check, criterion, target, detail: `Die Seite ist ${wide!.page} px breit, der Schirm ${wide!.width} px.` }))
}

/** 1.4.12's four distances, as a reader's own style sheet sets them. */
const SPACING_CSS = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }
`

/** 1.4.12: with wider text spacing nothing is cut off that was whole before, and the page does not grow sideways. */
export async function textSpacing(page: Page): Promise<Finding[]> {
  const cut = () => page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('body *')) {
      const style = getComputedStyle(el)
      if (!/hidden|clip/.test(style.overflowX + style.overflowY) || !el.checkVisibility()) continue
      // Hidden from sight on purpose, for a screen reader alone.
      if (el.clientWidth <= 1 || el.clientHeight <= 1) continue
      if (!el.innerText?.trim()) continue
      const overX = /hidden|clip/.test(style.overflowX) && el.scrollWidth > el.clientWidth + 1
      const overY = /hidden|clip/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 1
      if (overX || overY) out.push(window.a11yTag(el))
    }
    return out
  })
  const before = new Set(await cut())
  const style = await page.addStyleTag({ content: SPACING_CSS })
  await settle(page)
  const after = (await cut()).filter((tag) => !before.has(tag))
  const wide = await reflow(page, 'text-spacing', 'WCAG 1.4.12 (AA)')
  await style.evaluate((el) => (el as Element).remove())
  await settle(page)
  return [...after.map((target) => ({ check: 'text-spacing', criterion: 'WCAG 1.4.12 (AA)', target, detail: 'Mit größeren Textabständen abgeschnitten.' })), ...wide]
}

/* ------------------------------------------------------------------ *
 * Motion
 * ------------------------------------------------------------------ */

/** 2.3.3 (AAA): with reduced motion asked for, nothing runs on its own. The run's browser always asks for it. */
export async function motion(page: Page): Promise<Finding[]> {
  const moving = await page.evaluate(() => document.getAnimations()
    .filter((a) => a.playState === 'running' && a.timeline instanceof DocumentTimeline && Number(a.effect?.getComputedTiming().duration) > 50)
    .map((a) => (a.effect as KeyframeEffect).target).map((el) => el ? window.a11yTag(el) : '?'))
  const smooth = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior === 'smooth')
  return [...moving, ...(smooth ? ['html { scroll-behavior: smooth }'] : [])]
    .map((target) => ({ check: 'reduced-motion', criterion: 'WCAG 2.3.3 (AAA)', target, detail: 'Bewegt sich, obwohl weniger Bewegung verlangt ist.' }))
}

/* ------------------------------------------------------------------ *
 * Keyboard
 * ------------------------------------------------------------------ */

/** What the browser says about the element that has the focus. */
interface Stop {
  index: number
  tag: string
  /** The same element as after the key before. */
  same: boolean
  ring: boolean
  /** The box that cuts the ring off, null where none does. */
  cutBy: string | null
  covered: 'no' | 'partly' | 'whole'
}

/**
 * The page walked with the Tab key from its top to its end.
 *
 * - 2.4.1: the first stop is the skip link, and it leads into `#main`.
 * - 2.1.1, 2.1.2: every element that should take the focus gets it, and the
 *   walk comes to an end.
 * - 2.4.7: each stop shows a ring, 2 px or more, that no box cuts off. Its
 *   colour is `tests/contrast.test.ts`'s.
 * - 2.4.11, and 2.4.12 (AAA): nothing lies over the element with the focus.
 */
export async function keyboard(page: Page): Promise<Finding[]> {
  const found: Finding[] = []
  // The browser goes on from where the focus was last, so that has to be the top.
  await page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus({ preventScroll: true })
    document.body.blur()
    document.body.removeAttribute('tabindex')
  })
  await scrollToEnd(page, 'top')
  // What a Tab can reach, numbered in the page's order: the browser's own rule
  // (`tabIndex`), one stop per group of radio buttons.
  const expected = await page.evaluate(() => {
    const radios = new Set<string>()
    const all = [...document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable]')].filter((el) => {
      if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled || el.closest('[inert]')) return false
      if (!el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: false })) return false
      if (el instanceof HTMLInputElement && el.type === 'hidden') return false
      if (el.tagName === 'SUMMARY' && el.parentElement?.querySelector(':scope > summary') !== el) return false
      if (el instanceof HTMLInputElement && el.type === 'radio') {
        if (radios.has(el.name)) return false
        radios.add(el.name)
      }
      return true
    })
    window.a11yStops = all
    window.a11yLast = null
    return all.map((el) => window.a11yTag(el))
  })
  const reached = new Set<number>()
  let first = true
  // What appears on the way is a stop more; the walk ends by itself.
  for (let presses = 0; presses < 2 * expected.length + 100; presses++) {
    await page.keyboard.press('Tab')
    let stop = await page.evaluate(stopNow)
    // Once at rest: a heading that shrinks as it sticks moves what stands below it.
    if (stop && !stop.same && (stop.covered !== 'no' || stop.cutBy)) {
      await settle(page)
      const atRest = await page.evaluate(stopNow)
      stop = atRest && { ...atRest, same: false }
    }
    // The page's end: the focus leaves it, or is back at the first stop.
    if (!stop || (stop.index === 0 && reached.has(0))) break
    if (first) {
      first = false
      const skips = await page.evaluate(() => document.activeElement?.getAttribute('href') === '#main')
      if (!skips) found.push({ check: 'skip-link-first', criterion: 'WCAG 2.4.1 (A)', target: stop.tag, detail: 'Der erste Halt ist nicht „Zum Inhalt springen“.' })
    }
    if (stop.same || reached.has(stop.index)) {
      found.push({ check: 'keyboard-trap', criterion: 'WCAG 2.1.2 (A)', target: stop.tag, detail: 'Die Tabulatortaste führt hier nicht weiter.' })
      break
    }
    if (stop.index >= 0) reached.add(stop.index)
    if (!stop.ring) found.push({ check: 'focus-visible', criterion: 'WCAG 2.4.7 (AA)', target: stop.tag, detail: 'Kein sichtbarer Fokusring.' })
    else if (stop.cutBy) found.push({ check: 'focus-clipped', criterion: 'WCAG 2.4.7 (AA)', target: stop.tag, detail: `Der Fokusring ist abgeschnitten, von ${stop.cutBy}` })
    if (stop.covered !== 'no') {
      found.push({
        check: stop.covered === 'whole' ? 'focus-obscured' : 'focus-obscured-partly',
        criterion: stop.covered === 'whole' ? 'WCAG 2.4.11 (AA)' : 'WCAG 2.4.12 (AAA)',
        target: stop.tag,
        detail: stop.covered === 'whole' ? 'Verdeckt, während es den Fokus hat.' : 'Teilweise verdeckt, während es den Fokus hat.',
      })
    }
  }
  for (const [i, tag] of expected.entries()) {
    if (!reached.has(i)) found.push({ check: 'keyboard-unreached', criterion: 'WCAG 2.1.1 (A)', target: tag, detail: 'Mit der Tabulatortaste nicht erreicht.' })
  }
  await scrollToEnd(page, 'top')
  return found
}

/** Runs in the browser: the element with the focus, its ring and what lies over it. Null at the page's end. */
function stopNow(): Stop | null {
  const el = document.activeElement as HTMLElement | null
  if (!el || el === document.body || el === document.documentElement) return null
  // The global rule for reduced motion lets every property change within
  // 0.01 ms instead of at once, so a style read right after the key press is
  // the one before it (`main.css`, „MEASURING IT").
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish()
  const outlined = (node: Element, pseudo?: string): CSSStyleDeclaration | null => {
    const s = getComputedStyle(node, pseudo)
    if (pseudo && s.content === 'none') return null
    return s.outlineStyle !== 'none' && Number.parseFloat(s.outlineWidth) >= 2 && !/, 0\)$|^transparent$/.test(s.outlineColor) ? s : null
  }
  // The ring is the element's own, or its `::after`'s, which covers the row,
  // or the label's around a hidden box.
  const label = el.closest('label')
  const over = window.a11yStretched(el)
  const drawn = [
    { style: outlined(el), box: el.getBoundingClientRect(), within: el.parentElement },
    { style: over && outlined(el, '::after'), box: over?.box, within: over?.holder },
    { style: label && outlined(label), box: label?.getBoundingClientRect(), within: label?.parentElement },
  ].find((d) => d.style)
  let cutBy: string | null = null
  if (drawn?.style && drawn.box) {
    const { style, box } = drawn
    const grow = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset)
    for (let up = drawn.within; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up)
      const r = up.getBoundingClientRect()
      const room = s.overflowClipMargin ? Number.parseFloat(s.overflowClipMargin) || 0 : 0
      const beyond = [
        ...(/hidden|clip|auto|scroll/.test(s.overflowX) ? [r.left - room - box.left + grow, box.right + grow - r.right - room] : []),
        ...(/hidden|clip|auto|scroll/.test(s.overflowY) ? [r.top - room - box.top + grow, box.bottom + grow - r.bottom - room] : []),
      ]
      if (beyond.some((px) => px > 0.5)) cutBy = `${window.a11yTag(up).slice(0, 80)} (${beyond.map((px) => Math.round(px)).join(', ')} px)`
      if (s.position === 'fixed') break
    }
  }
  // Five points of each line box of a link that wraps. One off the screen hides
  // the element only together with the rest: the criteria are about what lies
  // over it, and Chrome scrolls to a text field no further than its caret.
  const shown = el.offsetWidth > 1 ? [...el.getClientRects()] : [(label ?? el).getBoundingClientRect()]
  let seen = 0
  let covered = 0
  let outside = 0
  for (const r of shown) {
    for (const [px, py] of [[0.5, 0.5], [0.05, 0.2], [0.95, 0.2], [0.05, 0.8], [0.95, 0.8]] as const) {
      const x = r.left + r.width * px
      const y = r.top + r.height * py
      seen++
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
        outside++
        continue
      }
      // What lies over it and is painted there. A neighbour's transparent
      // padding hides nothing, nor does the icon inside a search field.
      for (const top of document.elementsFromPoint(x, y)) {
        if (top === el || el.contains(top) || top.contains(el) || label?.contains(top)) break
        const s = getComputedStyle(top)
        const t = top.getBoundingClientRect()
        const within = t.left >= r.left && t.right <= r.right && t.top >= r.top && t.bottom <= r.bottom
        const painted = s.backgroundImage !== 'none' || !/^transparent$|, 0\)$/.test(s.backgroundColor) || /^(?:IMG|VIDEO|CANVAS|IFRAME|svg)$/.test(top.tagName)
        if (within || !painted) continue
        covered++
        break
      }
    }
  }
  const same = window.a11yLast === el
  window.a11yLast = el
  return {
    index: window.a11yStops.indexOf(el),
    same,
    tag: window.a11yTag(el),
    ring: !!drawn,
    cutBy,
    covered: covered + outside === seen ? 'whole' : covered ? 'partly' : 'no',
  }
}

/* ------------------------------------------------------------------ *
 * Our own target size
 * ------------------------------------------------------------------ */

/**
 * The decided size of a control (`docs/decisions/ui.md`): 44 px where a finger
 * points, 36 px where a mouse does. Measured is the area that answers: the
 * control's own box, or the larger one its `::after` lays over the row.
 */
export async function controlSize(page: Page, least: number): Promise<Finding[]> {
  const small = await page.evaluate((min) => {
    const out: { tag: string; size: string }[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, select, summary, input:not([type="hidden"]), textarea')) {
      if (!el.checkVisibility({ visibilityProperty: true }) || (el as HTMLButtonElement).disabled) continue
      const target = el.offsetWidth <= 1 ? el.closest('label') : el
      if (!target) continue
      const r = window.a11yStretched(target)?.box ?? target.getBoundingClientRect()
      if (r.height >= min - 0.5 && r.width >= min - 0.5) continue
      out.push({ tag: window.a11yTag(target), size: `${Math.round(r.width)} × ${Math.round(r.height)}` })
    }
    return out
  }, least)
  return small.map(({ tag, size }) => ({ check: 'control-size', criterion: `${least} px (docs/decisions/ui.md)`, target: tag, detail: `${size} px` }))
}
