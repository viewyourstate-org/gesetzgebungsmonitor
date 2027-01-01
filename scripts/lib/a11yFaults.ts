/**
 * One fault for each check of `pnpm ci:a11y`, put into a page at the start of
 * every run: the check has to find it, or the run is red. axe brings some
 * ninety rules; here stand one for each way we call it and those we switched
 * on ourselves, not all of them.
 *
 * `inject` runs in the browser and sees nothing of this module.
 */
/// <reference lib="dom" />
import type { Page } from 'playwright-core'
import { announcesPages, axe, controlSize, type Finding, keyboard, layers, motion, reflow, textSpacing } from './a11yChecks'

export interface Fault {
  /** The check that has to report it. */
  check: string
  what: string
  view?: 'handy' | 'schmal'
  inject: () => void
  run: (page: Page) => Promise<Finding[]>
}

export const A11Y_FAULTS: readonly Fault[] = [
  {
    check: 'image-alt',
    what: 'ein Bild ohne Alternativtext',
    inject: () => document.querySelector('main')!.append(document.createElement('img')),
    run: (page) => axe(page),
  },
  {
    check: 'color-contrast',
    what: 'grauer Text mit 2,8:1',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<p style="color:#999;background:#fff">Zu blass</p>'),
    run: (page) => axe(page),
  },
  {
    check: 'color-contrast-enhanced',
    what: 'grauer Text mit 5,7:1, für AA genug und für 7:1 nicht',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<p style="color:#666;background:#fff">Etwas blass</p>'),
    run: (page) => axe(page),
  },
  {
    check: 'target-size',
    what: 'zwei Links von 12 px Höhe direkt übereinander',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<ul style="font-size:9px;line-height:12px"><li><a href="/a">eins</a></li><li><a href="/b">zwei</a></li></ul>'),
    run: (page) => axe(page),
  },
  {
    check: 'label-content-name-mismatch',
    what: 'ein Knopf, der anders heißt, als auf ihm steht',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" aria-label="Schließen">Weiter zur Liste</button>'),
    run: (page) => axe(page),
  },
  {
    check: 'reflow',
    what: 'ein Kasten von 500 px',
    view: 'schmal',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div style="width:500px">breit</div>'),
    run: (page) => reflow(page),
  },
  {
    check: 'text-spacing',
    what: 'ein Kasten, der bei größeren Textabständen abschneidet',
    view: 'schmal',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<div style="height:24px;line-height:24px;font-size:16px;width:9em;overflow:hidden">Genau eine Zeile.</div>'),
    run: (page) => textSpacing(page),
  },
  {
    check: 'reduced-motion',
    what: 'eine Bewegung ohne Ende',
    inject: () => { document.querySelector('h1')!.animate([{ opacity: 1 }, { opacity: 0.9 }], { duration: 1000, iterations: Infinity }) },
    run: (page) => motion(page),
  },
  {
    check: 'skip-link-first',
    what: 'ein Link vor „Zum Inhalt springen“',
    inject: () => document.body.insertAdjacentHTML('afterbegin', '<a href="/">davor</a>'),
    run: (page) => keyboard(page),
  },
  {
    check: 'keyboard-trap',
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
    check: 'keyboard-unreached',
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
    check: 'focus-visible',
    what: 'Links ohne Fokusring',
    inject: () => document.head.insertAdjacentHTML('beforeend', '<style>main a:focus-visible { outline: none !important }</style>'),
    run: (page) => keyboard(page),
  },
  {
    check: 'focus-clipped',
    what: 'ein Fokusring, den sein Kasten abschneidet',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<div style="overflow:hidden;width:max-content"><a href="/" style="display:block">im Kasten</a></div>'),
    run: (page) => keyboard(page),
  },
  {
    check: 'focus-obscured',
    what: 'eine feste Fläche über der ganzen Seite',
    inject: () => document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0;background:#fff;z-index:9999"></div>'),
    run: (page) => keyboard(page),
  },
  {
    check: 'focus-obscured-partly',
    what: 'ein festes Band über der halben Breite',
    inject: () => {
      document.querySelector('main')!.insertAdjacentHTML('afterbegin', '<button type="button" style="display:block;width:100%;height:60px">breit</button>')
      document.body.insertAdjacentHTML('beforeend', '<div style="position:fixed;inset:0 50% 0 0;background:#fff;z-index:9999"></div>')
    },
    run: (page) => keyboard(page),
  },
  {
    check: 'control-size',
    what: 'ein Knopf von 30 px',
    view: 'handy',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" style="width:30px;height:30px">x</button>'),
    run: (page) => controlSize(page, 44),
  },
  {
    check: 'layer-focus',
    what: 'ein Dialog, der den Fokus nicht nimmt',
    inject: () => document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" aria-haspopup="dialog">Öffnet nichts</button>'),
    run: (page) => layers(page),
  },
  {
    check: 'layer-return',
    what: 'ein Dialog, der den Fokus nicht zurückgibt',
    inject: () => {
      document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button type="button" aria-haspopup="dialog">Auf</button><input aria-label="Im Dialog">')
      const button = document.querySelector<HTMLElement>('main [aria-haspopup]')!
      button.addEventListener('click', () => document.querySelector<HTMLElement>('main input[aria-label="Im Dialog"]')!.focus())
    },
    run: (page) => layers(page),
  },
  {
    check: 'page-announced',
    what: 'ein Seitenwechsel ohne Ansage',
    inject: () => {
      const silence = () => document.querySelectorAll('[aria-live], [role="alert"], [role="status"], nuxt-route-announcer, .nuxt-route-announcer').forEach((el) => el.remove())
      silence()
      new MutationObserver(silence).observe(document.documentElement, { childList: true, subtree: true })
    },
    run: (page) => announcesPages(page),
  },
]
