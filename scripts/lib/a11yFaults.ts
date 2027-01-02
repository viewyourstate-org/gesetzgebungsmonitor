/**
 * One fault for each check of `pnpm ci:a11y`, put into a page in every whole
 * run: the check has to find it, or the run is red. axe brings some ninety
 * rules; here stand two of them and each that we switched on ourselves.
 *
 * `inject` runs in the browser and sees nothing of this module.
 */
/// <reference lib="dom" />
import type { Page } from 'playwright-core'
import { announcesPages, axe, AXE_ALSO, controlSize, type Finding, keyboard, layers, motion, reflow, textSpacing } from './a11yChecks'

export interface Fault {
  /** The checks that have to report it. */
  checks: readonly string[]
  what: string
  view?: 'handy' | 'schmal'
  inject: () => void
  run: (page: Page) => Promise<Finding[]>
}

export const A11Y_FAULTS: readonly Fault[] = [
  {
    checks: ['image-alt', 'color-contrast', ...AXE_ALSO],
    what: 'je eine Stelle für axe selbst und für jede Regel, die wir zuschalten',
    inject: () => {
      document.querySelector('main')!.insertAdjacentHTML('beforeend', `
        <img>
        <p style="color:#999;background:#fff">2,8:1, zu blass für AA</p>
        <p style="color:#666;background:#fff">5,7:1, zu blass für 7:1</p>
        <ul style="font-size:9px;line-height:12px"><li><a href="/a">eins</a></li><li><a href="/b">zwei</a></li></ul>
        <button type="button" aria-label="Schließen">Weiter zur Liste</button>
        <div tabindex="0">ein Halt ohne Rolle</div>
        <p style="font-size:24px;font-weight:700">Eine Überschrift, die keine ist</p><p>Darunter ein Absatz, der mehr als doppelt so lang ist wie die fette Zeile darüber und zu ihr gehört.</p>
        <table><tr><td colspan="4">Eine Überschrift in der Tabelle</td></tr>${'<tr><td>1</td><td>2</td><td>3</td><td>4</td></tr>'.repeat(4)}</table>`)
      document.head.insertAdjacentHTML('beforeend', `
        <meta http-equiv="refresh" content="80000">
        <style>@media (orientation: portrait) { main { transform: rotate(90deg) } }</style>`)
    },
    run: (page) => axe(page),
  },
  {
    checks: ['reflow'],
    what: 'ein Kasten von 500 px',
    view: 'schmal',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div style="width:500px">breit</div>'),
    run: (page) => reflow(page),
  },
  {
    checks: ['text-spacing'],
    what: 'ein Kasten, der bei größeren Textabständen abschneidet',
    view: 'schmal',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div style="height:24px;line-height:24px;font-size:16px;width:9em;overflow:hidden">Genau eine Zeile.</div>'),
    run: (page) => textSpacing(page),
  },
  {
    checks: ['reduced-motion'],
    what: 'eine Bewegung ohne Ende',
    inject: () => { document.querySelector('h1')!.animate([{ opacity: 1 }, { opacity: 0.9 }], { duration: 1000, iterations: Infinity }) },
    run: (page) => motion(page),
  },
  {
    checks: ['skip-link-first'],
    what: 'ein Link vor „Zum Inhalt springen“',
    inject: () => document.body.insertAdjacentHTML('afterbegin', '<a href="/">davor</a>'),
    run: (page) => keyboard(page),
  },
  {
    checks: ['keyboard-trap'],
    what: 'ein Feld, das die Tabulatortaste behält',
    inject: () => {
      const field = document.createElement('input')
      field.setAttribute('aria-label', 'Falle')
      field.addEventListener('keydown', (e) => e.preventDefault())
      document.querySelector('main')!.prepend(field)
    },
    run: (page) => keyboard(page),
  },
  {
    checks: ['keyboard-unreached'],
    what: 'ein Knopf, der den Fokus wieder abgibt',
    inject: () => {
      const button = document.createElement('button')
      button.textContent = 'Weg'
      button.addEventListener('focus', () => button.blur())
      document.querySelector('main')!.prepend(button)
    },
    run: (page) => keyboard(page),
  },
  {
    checks: ['focus-visible'],
    what: 'Links ohne Fokusring',
    inject: () => document.head.insertAdjacentHTML('beforeend', '<style>main a:focus-visible { outline: none !important }</style>'),
    run: (page) => keyboard(page),
  },
  {
    checks: ['focus-clipped'],
    what: 'ein Fokusring, den sein Kasten abschneidet',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<div style="overflow:hidden;width:max-content"><a href="/" style="display:block">im Kasten</a></div>'),
    run: (page) => keyboard(page),
  },
  {
    checks: ['focus-obscured'],
    what: 'eine feste Fläche über der ganzen Seite',
    inject: () => document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;background:#fff;z-index:9999"></div>'),
    run: (page) => keyboard(page),
  },
  {
    checks: ['focus-obscured-partly'],
    what: 'ein festes Band über der halben Breite',
    inject: () => {
      document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<button type="button" style="display:block;width:100%;height:60px">breit</button>')
      document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0 50% 0 0;background:#fff;z-index:9999"></div>')
    },
    run: (page) => keyboard(page),
  },
  {
    checks: ['focus-obscured-partly'],
    what: 'ein Knopf, der halb aus dem Schirm steht',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<button type="button" style="position:absolute;left:-100px;width:200px;height:60px">halb draußen</button>'),
    run: (page) => keyboard(page),
  },
  {
    checks: ['control-size'],
    what: 'ein Knopf von 30 px',
    view: 'handy',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" style="width:30px;height:30px">x</button>'),
    run: (page) => controlSize(page, 44),
  },
  {
    checks: ['layer-focus'],
    what: 'ein Dialog, der den Fokus nicht nimmt',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" aria-haspopup="dialog">Öffnet nichts</button>'),
    run: (page) => layers(page),
  },
  {
    checks: ['layer-return'],
    what: 'ein Dialog, der den Fokus nicht zurückgibt',
    inject: () => {
      document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" aria-haspopup="dialog">Auf</button><input aria-label="Im Dialog">')
      const button = document.querySelector<HTMLElement>('main [aria-haspopup]')!
      button.addEventListener('click', () => document.querySelector<HTMLElement>('main input[aria-label="Im Dialog"]')!.focus())
    },
    run: (page) => layers(page),
  },
  {
    checks: ['page-announced'],
    what: 'ein Seitenwechsel ohne Ansage',
    inject: () => {
      const silence = () => document.querySelectorAll('[aria-live], [role="alert"], [role="status"], nuxt-route-announcer, .nuxt-route-announcer').forEach((el) => el.remove())
      silence()
      new MutationObserver(silence).observe(document.documentElement, { childList: true, subtree: true })
    },
    run: (page) => announcesPages(page),
  },
]
