/**
 * The navigation beside a detail page's column (`ChapterNav`) does nothing on
 * a window that never shows it (28.12.2026): no observer, no listener, no
 * list. The two composables run as the component wires them, with real Vue
 * reactivity and the few things of a browser they touch stood in; the gate
 * itself is read from the component.
 */
import { readFileSync } from 'node:fs'
import { nextTick, ref, shallowRef, watch, type Ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

/* ------------------------------------------------------------------ *
 * The browser, stood in
 * ------------------------------------------------------------------ */

interface El { id: string; top: number; getBoundingClientRect(): { top: number }; contains(other: unknown): boolean }
const element = (id: string, top: number): El => {
  const el: El = { id, top, getBoundingClientRect: () => ({ top }), contains: (other) => other === el }
  return el
}

type Report = (entries: { isIntersecting: boolean }[]) => void
interface Listener { type: string; fn: unknown; capture: boolean }
const captureOf = (options: unknown): boolean => (typeof options === 'object' && options ? (options as { capture?: boolean }).capture === true : options === true)

const world = {
  mounted: [] as (() => void)[],
  unmounting: [] as (() => void)[],
  /** The observers that observe something now, each with its targets. */
  observing: new Map<object, { targets: Set<unknown>; report: Report }>(),
  listeners: [] as Listener[],
  elements: [] as El[],
}
const observed = () => [...world.observing.values()].flatMap((o) => [...o.targets])
const report = (isIntersecting = true) => { for (const o of world.observing.values()) o.report([{ isIntersecting }]) }

vi.stubGlobal('ref', ref)
vi.stubGlobal('shallowRef', shallowRef)
vi.stubGlobal('watch', watch)
vi.stubGlobal('onMounted', (fn: () => void) => world.mounted.push(fn))
vi.stubGlobal('onBeforeUnmount', (fn: () => void) => world.unmounting.push(fn))
vi.stubGlobal('IntersectionObserver', class {
  report: Report
  constructor(callback: Report) { this.report = callback }
  observe(target: unknown) {
    const own = world.observing.get(this) ?? { targets: new Set(), report: this.report }
    own.targets.add(target)
    world.observing.set(this, own)
  }

  disconnect() { world.observing.delete(this) }
})
vi.stubGlobal('addEventListener', (type: string, fn: unknown, options?: unknown) => world.listeners.push({ type, fn, capture: captureOf(options) }))
vi.stubGlobal('removeEventListener', (type: string, fn: unknown, options?: unknown) => {
  world.listeners = world.listeners.filter((l) => !(l.type === type && l.fn === fn && l.capture === captureOf(options)))
})
vi.stubGlobal('scrollY', 0)
vi.stubGlobal('location', { hash: '' })
vi.stubGlobal('document', {
  documentElement: { scrollHeight: 5000, clientHeight: 900 },
  getElementById: (id: string) => world.elements.find((e) => e.id === id) ?? null,
})

/* By a computed path, as in `draftListOracle.test.ts`: a literal import would pull the app into the tools' typecheck. */
const COMPOSABLES = '../app/composables/'
const UTILS = '../app/utils/'
const { USER_INPUT } = (await import(/* @vite-ignore */ `${UTILS}anchorHold`)) as { USER_INPUT: readonly string[] }
const { useChapterInView } = (await import(/* @vite-ignore */ `${COMPOSABLES}useChapterInView`)) as { useChapterInView: (chapters: Ref<readonly { id: string; el: El }[] | null>) => Ref<{ id: string } | null> }
const { useScrolledPast } = (await import(/* @vite-ignore */ `${COMPOSABLES}useScrolledPast`)) as { useScrolledPast: (target: () => El | null) => Ref<boolean> }

const mount = () => { for (const hook of world.mounted) hook() }
const unmount = () => { for (const hook of world.unmounting) hook() }

beforeEach(() => {
  Object.assign(world, { mounted: [], unmounting: [], observing: new Map(), listeners: [], elements: [] })
  vi.stubGlobal('location', { hash: '' })
})

/* ------------------------------------------------------------------ */

const chapter = (id: string, top: number) => {
  const el = element(id, top)
  world.elements.push(el)
  return { id, el }
}
/** `scroll`, `click`, and what counts as the reader moving on. */
const LISTENED = ['click', 'scroll', ...USER_INPUT].sort()

describe('the chapter in view', () => {
  it('is watched for only while there is a list, and everything goes with it', async () => {
    const chapters = shallowRef<ReturnType<typeof chapter>[] | null>(null)
    const current = useChapterInView(chapters)
    mount()
    expect(observed()).toEqual([])
    expect(world.listeners).toEqual([])

    const list = [chapter('entwurf', 0), chapter('begutachtung', 600)]
    chapters.value = list
    await nextTick()
    expect(observed()).toEqual(list.map((c) => c.el))
    expect(world.listeners.map((l) => l.type).sort()).toEqual(LISTENED)
    report()
    expect(current.value?.id).toBe('entwurf')

    // A chapter that comes later is observed too, and nothing is listened for twice.
    chapters.value = [...list, chapter('parlament', 1200)]
    await nextTick()
    expect(observed()).toHaveLength(3)
    expect(world.listeners).toHaveLength(LISTENED.length)

    chapters.value = null
    await nextTick()
    expect(observed()).toEqual([])
    expect(world.listeners).toEqual([])
    expect(current.value).toBeNull()

    chapters.value = list
    await nextTick()
    unmount()
    expect(observed()).toEqual([])
    expect(world.listeners).toEqual([])
  })

  it('is the one the address names from the start, and not once the window has grown wide later', async () => {
    vi.stubGlobal('location', { hash: '#begutachtung' })
    const list = [chapter('entwurf', 0), chapter('begutachtung', 600)]
    const fromTheStart = useChapterInView(shallowRef(list))
    const chapters = shallowRef<typeof list | null>(null)
    const later = useChapterInView(chapters)
    mount()
    report()
    expect(fromTheStart.value?.id).toBe('begutachtung')
    chapters.value = list
    await nextTick()
    report()
    expect(later.value?.id).toBe('entwurf')
  })
})

describe('the head scrolled past', () => {
  it('is observed only while there is an element, and forgotten without one', async () => {
    const target = shallowRef<El | null>(null)
    const past = useScrolledPast(() => target.value)
    mount()
    expect(world.observing.size).toBe(0)

    const head = element('head', -10)
    target.value = head
    await nextTick()
    expect(observed()).toEqual([head])
    report(false)
    expect(past.value).toBe(true)

    target.value = null
    await nextTick()
    expect(world.observing.size).toBe(0)
    expect(past.value).toBe(false)

    target.value = head
    await nextTick()
    unmount()
    expect(world.observing.size).toBe(0)
  })
})

describe('the gate in `ChapterNav`', () => {
  const nav = read('app/components/detail/ChapterNav.vue')

  it('opens at the width the box is shown from: Tailwind\'s `xl`, which the site does not redefine', () => {
    const xl = /--breakpoint-xl: ([^;]+);/.exec(read('node_modules/tailwindcss/theme.css'))?.[1]
    expect(/const WIDE = '\(min-width: ([^)]+)\)'/.exec(nav)?.[1]).toBe(xl)
    expect(nav).toMatch(/<div v-if="shown" class="[^"]*\bhidden\b[^"]*\bxl:block"/)
    for (const css of ['theme.css', 'main.css']) expect(read(`app/assets/css/${css}`), css).not.toContain('--breakpoint-')
  })

  it('hands neither chapters nor head on while it is closed, and asks the window in the browser only, before they are', () => {
    expect(nav).toContain('computed(() => (wide.value ? inPageOrder(props.chapters) : null))')
    expect(nav).toContain('useScrolledPast(() => (wide.value ? props.headEnd : null))')
    expect(nav).toMatch(/const wide = ref\(false\)[\s\S]*onMounted\(\(\) => \{\s*query = matchMedia\(WIDE\)[\s\S]*useChapterInView\(ordered\)/)
    expect(nav.match(/matchMedia\(/g)).toHaveLength(1)
    expect(nav).toContain('onBeforeUnmount(() => query?.removeEventListener(\'change\', onWidth))')
  })
})
