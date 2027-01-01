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

/* ------------------------------------------------------------------ *
 * axe
 * ------------------------------------------------------------------ */

const AXE_SOURCE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')

/**
 * axe's rules that are off by default and hold here: the AA rule on target
 * size, the AAA rules, and the experimental ones that speak for an A or AA
 * criterion. Everything axe switches on by itself (A, AA, its best practices)
 * runs too, and every one of them fails the run: what the site meets today
 * it does not lose unseen tomorrow.
 */
const AXE_ALSO = [
  'target-size', // 2.5.8 AA
  'color-contrast-enhanced', // 1.4.6 AAA, our own rule
  'identical-links-same-purpose', // 2.4.9 AAA
  'meta-refresh-no-exceptions', // 2.2.4 AAA
  'label-content-name-mismatch', // 2.5.3 A
  'css-orientation-lock', // 1.3.4 AA
  'focus-order-semantics', // 4.1.2 A
  'p-as-heading', // 1.3.1 A
  'table-fake-caption', // 1.3.1 A
  'td-has-header', // 1.3.1 A
] as const

/** axe over the page as it stands, or over one part of it. */
export async function axe(page: Page, within?: string): Promise<Finding[]> {
  if (!(await page.evaluate(() => 'axe' in window))) await page.evaluate(AXE_SOURCE)
  const options: RunOptions = {
    resultTypes: ['violations'],
    rules: Object.fromEntries(AXE_ALSO.map((id) => [id, { enabled: true }])),
  }
  const result = await page.evaluate(
    ([scope, opts]) => (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<AxeResults> } }).axe.run(scope ?? document, opts),
    [within ?? null, options] as const,
  )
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
 * many it opened. Buttons that open a layer over the page
 * (`aria-haspopup`) are left to `layers`.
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

const openRequests = new WeakMap<Page, Set<Request>>()

/** Has to be called on a new page before it goes anywhere: `settle` waits for what is counted here. */
export function countRequests(page: Page): void {
  const open = new Set<Request>()
  openRequests.set(page, open)
  page.on('request', (r) => open.add(r))
  page.on('requestfinished', (r) => open.delete(r))
  page.on('requestfailed', (r) => open.delete(r))
}

/**
 * Until the page has come to rest: nothing asked of the server for a moment,
 * and the browser has drawn. Not Playwright's `networkidle`: it is reached
 * once per page load, so what a section asks for when it is opened would not
 * be waited for.
 */
export async function settle(page: Page): Promise<void> {
  const open = openRequests.get(page)
  if (!open) throw new Error('countRequests(page) fehlt.')
  const until = Date.now() + 30_000
  for (let quiet = 0; quiet < 3; quiet = open.size ? 0 : quiet + 1) {
    if (Date.now() > until) throw new Error(`Nach 30 s noch offen: ${[...open].map((r) => r.url()).slice(0, 3).join(', ')}`)
    await sleep(30)
  }
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
}

/** Scrolls once through the page and back: some sections load only when they come into sight. */
export async function walk(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight) {
      scrollTo({ top: y, behavior: 'instant' })
      await new Promise((done) => setTimeout(done, 15))
    }
    scrollTo({ top: 0, behavior: 'instant' })
  })
  await settle(page)
}

/* ------------------------------------------------------------------ *
 * Layers over the page, and the way from page to page
 * ------------------------------------------------------------------ */

/**
 * Every layer a button opens over the page (a calendar, a dialog): the focus
 * goes into it, axe finds nothing in it, Escape closes it and the focus is
 * back on the button.
 */
export async function layers(page: Page): Promise<Finding[]> {
  const buttons = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button[aria-haspopup]:not(:disabled)')]
    .filter((el) => el.checkVisibility())
    .map((el, i) => {
      el.dataset.a11yLayer = String(i)
      return { selector: `[data-a11y-layer="${i}"]`, tag: el.outerHTML.slice(0, 300) }
    }))
  const found: Finding[] = []
  for (const { selector, tag } of buttons) {
    const report = (check: string, criterion: string, detail: string) => found.push({ check, criterion, target: tag, detail })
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
  return found
}

/**
 * 4.1.3: a click on a link changes the page without loading it anew, which a
 * screen reader does not notice by itself. So the new page's title has to
 * stand in a live region.
 */
export async function announcesPages(page: Page): Promise<Finding[]> {
  const link = page.locator('header a[href^="/"]:not([aria-current]):visible, footer a[href^="/"]:not([aria-current]):visible').first()
  const tag = await link.evaluate((el) => el.outerHTML.slice(0, 300))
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
    return { width, page: document.documentElement.scrollWidth, tags: inner.slice(0, 5).map((el) => `${el.outerHTML.slice(0, 300)}`) }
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
      if (overX || overY) out.push(el.outerHTML.slice(0, 300))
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
    .map((a) => (a.effect as KeyframeEffect).target?.outerHTML.slice(0, 300) ?? '?'))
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
  ring: boolean
  ringCut: boolean
  hidden: 'nein' | 'teils' | 'ganz'
}

/**
 * The page walked with the Tab key from its top to its end.
 *
 * - 2.4.1: the first stop is the skip link, and it leads into `#main`.
 * - 2.1.1, 2.1.2: every element that should take the focus gets it, and the
 *   walk comes to an end.
 * - 2.4.7: each stop shows a ring, 2 px or more, that no box cuts off.
 * - 2.4.11, and 2.4.12 (AAA): nothing lies over the element with the focus.
 */
export async function keyboard(page: Page): Promise<Finding[]> {
  const found: Finding[] = []
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur()
    scrollTo({ top: 0, behavior: 'instant' })
  })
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
    ;(window as unknown as { a11yStops: Element[] }).a11yStops = all
    return all.map((el) => el.outerHTML.slice(0, 300))
  })
  const reached = new Set<number>()
  let first = true
  let last = -2
  for (let presses = 0; presses < expected.length + 20; presses++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(stopNow)
    if (!stop) break
    if (first) {
      first = false
      const skips = await page.evaluate(() => document.activeElement?.getAttribute('href') === '#main')
      if (!skips) found.push({ check: 'skip-link-first', criterion: 'WCAG 2.4.1 (A)', target: stop.tag, detail: 'Der erste Halt ist nicht „Zum Inhalt springen“.' })
    }
    if (stop.index === last) {
      found.push({ check: 'keyboard-trap', criterion: 'WCAG 2.1.2 (A)', target: stop.tag, detail: 'Die Tabulatortaste führt hier nicht weiter.' })
      break
    }
    last = stop.index
    if (stop.index >= 0) reached.add(stop.index)
    if (!stop.ring) found.push({ check: 'focus-visible', criterion: 'WCAG 2.4.7 (AA)', target: stop.tag, detail: 'Kein sichtbarer Fokusring.' })
    else if (stop.ringCut) found.push({ check: 'focus-clipped', criterion: 'WCAG 2.4.7 (AA)', target: stop.tag, detail: 'Der Fokusring ist abgeschnitten.' })
    if (stop.hidden !== 'nein') {
      found.push({
        check: stop.hidden === 'ganz' ? 'focus-obscured' : 'focus-obscured-partly',
        criterion: stop.hidden === 'ganz' ? 'WCAG 2.4.11 (AA)' : 'WCAG 2.4.12 (AAA)',
        target: stop.tag,
        detail: stop.hidden === 'ganz' ? 'Verdeckt, während es den Fokus hat.' : 'Teilweise verdeckt, während es den Fokus hat.',
      })
    }
  }
  for (const [i, tag] of expected.entries()) {
    if (!reached.has(i)) found.push({ check: 'keyboard-unreached', criterion: 'WCAG 2.1.1 (A)', target: tag, detail: 'Mit der Tabulatortaste nicht erreicht.' })
  }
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
  // The ring is the element's own, or its `::after` covers the row, or the
  // label around a hidden box draws it.
  const label = el.closest('label')
  const holder: [Element, CSSStyleDeclaration | null] = outlined(el)
    ? [el, outlined(el)]
    : outlined(el, '::after') ? [el, null] : label && outlined(label) ? [label, outlined(label)] : [el, null]
  const ring = !!(outlined(el) ?? outlined(el, '::after') ?? (label && outlined(label)))
  const box = holder[0].getBoundingClientRect()
  let ringCut = false
  if (ring && holder[1]) {
    const grow = Number.parseFloat(holder[1].outlineWidth) + Number.parseFloat(holder[1].outlineOffset)
    for (let up = holder[0].parentElement; up && up !== document.body; up = up.parentElement) {
      const s = getComputedStyle(up)
      const r = up.getBoundingClientRect()
      const room = s.overflowClipMargin ? Number.parseFloat(s.overflowClipMargin) || 0 : 0
      if (/hidden|clip|auto|scroll/.test(s.overflowX) && (box.left - grow < r.left - room - 0.5 || box.right + grow > r.right + room + 0.5)) ringCut = true
      if (/hidden|clip|auto|scroll/.test(s.overflowY) && (box.top - grow < r.top - room - 0.5 || box.bottom + grow > r.bottom + room + 0.5)) ringCut = true
      if (s.position === 'fixed') break
    }
  }
  // Each line box of a link that wraps; five points of each that are on the screen.
  const shown = el.getClientRects().length && el.offsetWidth > 1 ? [...el.getClientRects()] : [box]
  let seen = 0
  let covered = 0
  for (const r of shown) {
    for (const [px, py] of [[0.5, 0.5], [0.05, 0.2], [0.95, 0.2], [0.05, 0.8], [0.95, 0.8]] as const) {
      const x = r.left + r.width * px
      const y = r.top + r.height * py
      seen++
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
        covered++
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
  return {
    index: (window as unknown as { a11yStops: Element[] }).a11yStops.indexOf(el),
    tag: el.outerHTML.slice(0, 300),
    ring,
    ringCut,
    hidden: covered === 0 ? 'nein' : covered === seen ? 'ganz' : 'teils',
  }
}

/* ------------------------------------------------------------------ *
 * Our own target size
 * ------------------------------------------------------------------ */

/**
 * The decided size of a control (`docs/decisions/ui.md`): 44 px where a finger
 * points, 36 px where a mouse does. Measured is the area that answers, which
 * may be larger than what is drawn (`tap-target`), by asking the page what
 * lies above and below the control.
 */
export async function controlSize(page: Page, least: number): Promise<Finding[]> {
  const small = await page.evaluate((min) => {
    const out: { tag: string; size: string }[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, select, summary, input:not([type="hidden"]), textarea')) {
      if (!el.checkVisibility({ visibilityProperty: true }) || (el as HTMLButtonElement).disabled) continue
      const target = el.offsetWidth <= 1 ? el.closest('label') : el
      if (!target) continue
      const r = target.getBoundingClientRect()
      if (r.height >= min - 0.5 && r.width >= min - 0.5) continue
      out.push({ tag: target.outerHTML.slice(0, 300), size: `${Math.round(r.width)} × ${Math.round(r.height)}` })
    }
    return out
  }, least)
  return small.map(({ tag, size }) => ({ check: 'control-size', criterion: `${least} px (docs/decisions/ui.md)`, target: tag, detail: `${size} px` }))
}
