import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { DraftDetail, LandAntrag, LandConsultation } from '#shared/types'
import type { AnliegenRailRow } from '../app/utils/anliegenView'
import type { EuRailStation } from '../app/utils/euRail'
import type { PageDoor } from '../app/utils/pageDoors'
import { chapterInView, chapterNavRows, chapterNavShown, inPageOrder } from '../app/utils/chapterNav'
import { landAntragStations } from '../app/utils/landAntraege'
import { compactHeadingOf, doorActionsIn, doorGroupActions, doorSections, doorStationsShown, doorsIn } from '../app/utils/pageDoors'
import { RAIL_DOT, RAIL_SEGMENT, type RailMark, anliegenMarks, euMarks, spineMarks } from '../app/utils/railMarks'
import { landStations, risLawStations, stations } from '../app/utils/spine'

/**
 * Every detail page stands on one skeleton (05.12.2026,
 * `app/components/detail/`, `docs/decisions/ui.md` „The detail pages").
 *
 * A source scan in the shape of `templateImports.test.ts`: a page with a
 * dynamic segment in its route is the page of one thing (a draft, a law, a
 * Vorlage, an Anliegen, an EU act), and it renders `DetailPage` itself or
 * through a component that does (the Länder's pages through
 * `LandDraftPage`, `LandLawPage` and `LandAntragPage`, the Anliegen's
 * through `AnliegenPage`). A new country's or a new kind's page
 * fails here until it does, and with it the door at the end of its section
 * follows from its data. What the pages may not draw themselves (a section's
 * shell, a door card, a width) is held by `scripts/rules/houseRules.ts`
 * (`detail-*`).
 */

const ROOT = join(import.meta.dirname, '..')
const PAGES = join(ROOT, 'app/pages')

/** Routes with a dynamic segment that are a list, not the page of one thing: a Land's list of drafts (`/laender/salzburg`, 10.12.2026). */
const LIST_ROUTES = ['laender/[land]/index.vue']

const detailRoutes = (): string[] =>
  readdirSync(PAGES, { encoding: 'utf8', recursive: true })
    .filter((f) => f.endsWith('.vue') && f.includes('['))
    .map((f) => f.split('\\').join('/'))
    .filter((f) => !LIST_ROUTES.includes(f))
    .sort()

/** Components a thin route renders that stand on the skeleton themselves. */
const SKELETON_COMPONENTS = ['land/LandDraftPage', 'land/LandLawPage', 'land/LandAntragPage', 'anliegen/AnliegenPage'] as const

const read = (path: string) => readFileSync(path, 'utf8')

describe('the detail pages', () => {
  it('are found', () => {
    // Guard against an empty walk: the four families are there.
    const routes = detailRoutes()
    expect(routes).toContain('bund/entwuerfe/[gp]/[inr].vue')
    expect(routes).toContain('bund/petitionen/[gp]/[nr].vue')
    expect(routes).toContain('eu/initiativen/[id].vue')
    expect(routes.filter((r) => r.startsWith('laender/[land]/')).length).toBe(3)
  })

  it('each render DetailPage, directly or through a skeleton component', () => {
    const missing = detailRoutes().filter((route) => {
      const text = read(join(PAGES, route))
      return !text.includes('<DetailPage') && !SKELETON_COMPONENTS.some((c) => text.includes(`<${c.split('/')[1]}`))
    })
    expect(missing).toEqual([])
  })

  it('each send any other spelling of their address to the one (`toCanonicalAddress`, 25.12.2026)', () => {
    // The router matches path words in any case, so without it two addresses name themselves canonical for one page.
    for (const f of detailRoutes()) expect(readFileSync(join(PAGES, f), 'utf8'), f).toMatch(/return toCanonicalAddress\(to, |canonicalAnliegen\('[a-z-]+', to\)/)
    expect(readFileSync(join(ROOT, 'app/utils/anliegenAddress.ts'), 'utf8')).toContain('return toCanonicalAddress(to, anliegenPath(root))')
  })

  it('the skeleton components render DetailPage themselves', () => {
    for (const c of SKELETON_COMPONENTS) {
      expect(read(join(ROOT, 'app/components', `${c}.vue`)), c).toContain('<DetailPage')
    }
  })

  it('place the short cards wherever a chapter takes them inline (`doorsInline`)', () => {
    // An inline chapter draws nothing at its end; a body without the marker
    // would lose its doors with only a console warning in development.
    const COMPONENTS = join(ROOT, 'app/components')
    const componentFiles = new Map(readdirSync(COMPONENTS, { encoding: 'utf8', recursive: true })
      .filter((f) => f.endsWith('.vue'))
      .map((f) => [f.split(/[\\/]/).at(-1)!.replace(/\.vue$/, ''), join(COMPONENTS, f)]))
    const files = [
      ...[...componentFiles.values()],
      ...detailRoutes().map((r) => join(PAGES, r)),
    ].filter((f) => read(f).includes(':doors-inline'))
    // Guard against an empty walk: the motion's page and the EU section.
    expect(files.length).toBeGreaterThanOrEqual(3)
    // A marker in the body, not the chapter's own card at its end (`DetailSection`'s `at-end`), and not in a comment.
    const code = (text: string) => text.replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '')
    const hasMarker = (text: string) => /<SectionDoors(?![^>]*\bat-end\b)/.test(code(text))
    const marks = (text: string) => hasMarker(text) ||
      [...code(text).matchAll(/<([A-Z][A-Za-z]+)/g)].some(([, name]) => name !== 'DetailSection' && componentFiles.has(name!) && hasMarker(read(componentFiles.get(name!)!)))
    // A component that hands the flag on to its chapter is held at its caller, which is in this list itself.
    const forwards = (text: string) => /doorsInline\?: boolean/.test(text)
    expect(files.filter((f) => !marks(read(f)) && !forwards(read(f))).map((f) => f.slice(ROOT.length + 1))).toEqual([])
  })
})

describe('the navigation beside the column (`ChapterNav`)', () => {
  it('is drawn by the skeleton alone, and every chapter registers itself', () => {
    const DETAIL = join(ROOT, 'app/components/detail')
    expect(read(join(DETAIL, 'DetailPage.vue'))).toContain('<ChapterNav :chapters="chapters" :rail="rail" :head-end="headEnd" />')
    expect(read(join(DETAIL, 'DetailPage.vue'))).toContain('provide(DETAIL_CHAPTERS, chapters)')
    expect(read(join(DETAIL, 'DetailPage.vue'))).toContain('provide(DETAIL_RAIL, rail)')
    expect(read(join(DETAIL, 'DetailSection.vue'))).toContain('chapters?.add(chapter)')
    expect(read(join(DETAIL, 'DetailSection.vue'))).toContain('chapters?.delete(chapter)')
    const drawnBy = readdirSync(join(ROOT, 'app'), { encoding: 'utf8', recursive: true })
      .filter((f) => f.endsWith('.vue') && read(join(ROOT, 'app', f)).includes('<ChapterNav'))
    expect(drawnBy).toEqual([join('components', 'detail', 'DetailPage.vue')])
  })

  it('asks the rail for its marks itself: the skeleton draws the card they come from, and would draw it without end (31.12.2026)', () => {
    expect(read(join(ROOT, 'app/components/detail/DetailPage.vue'))).not.toMatch(/\brail(?:\.value)?(?:\?\.)?\(|:marks=/)
    expect(read(join(ROOT, 'app/components/detail/ChapterNav.vue'))).toContain('computed(() => props.rail?.() ?? [])')
  })

  it('lists the chapters in the page\'s order, whatever order they registered in', () => {
    // An element as far as the order asks: its place in the page.
    interface Element { place: number; compareDocumentPosition(other: Element): number }
    const chapter = (id: string, place: number): { id: string; el: Element } => ({
      id,
      el: { place, compareDocumentPosition: (other) => (other.place > place ? 4 : 2) },
    })
    const chapters = new Set([chapter('entwurf', 0), chapter('bundesgesetzblatt', 4), chapter('parlament', 3), chapter('begutachtung', 1)])
    expect(inPageOrder(chapters).map((c) => c.id)).toEqual(['entwurf', 'begutachtung', 'parlament', 'bundesgesetzblatt'])
  })

  it('shows once the state card is gone, and never for a single chapter', () => {
    expect(chapterNavShown(5, false)).toBe(false)
    expect(chapterNavShown(5, true)).toBe(true)
    expect(chapterNavShown(1, true)).toBe(false)
  })
})

/* ------------------------------------------------------------------ *
 * The marks of the rail, on the card and in the margin
 * ------------------------------------------------------------------ */

/** The marks as one line: `X` reached, `*` marked, `o` hollow; `-` walked, ` ` pale, `?` unknown between them. */
const drawn = (marks: readonly { dot: RailMark['dot'] | null; segment: RailMark['segment'] }[]) =>
  marks.map((m) => (m.dot ? { marked: '*', reached: 'X', hollow: 'o' }[m.dot] : '.') + (m.segment ? { walked: '-', pale: ' ', unknown: '?' }[m.segment] : '')).join('')

/** Only what `stations()` reads. */
const draft = (over: Record<string, unknown> = {}) => stations({
  arrivedAt: '2026-05-04',
  deadline: '2026-06-15',
  active: false,
  gpEnded: false,
  handoff: null,
  textEvolution: [],
  statements: { total: 12, organisations: 12, privatePersons: 0, nonPublic: 0, organisationList: [] },
  enactment: null,
  ...over,
} as unknown as DraftDetail)

const LAW = {
  rvCitation: '594 d.B.', rvUrl: 'https://www.parlament.gv.at/gegenstand/XXVIII/I/594', rvTextUrl: null, rvDate: '2026-08-05', furtherRv: [],
  bgblNumber: 'Bundesgesetzblatt I Nr. 69/2026', bgblRisUrl: null, amendedIn: [], committeeReport: null, plenaryAmendments: null,
  houseStatus: '5', houseStatusText: 'Beschlossen', vote: null, filingOpen: false, rvGpEnded: false, notPromulgated: null, successor: null,
}
/** Kärnten's join found the Vorlage and no Beschluss: past the Landtag the rail draws the way as unknown (`joinEnd`). */
const JOIN_ENDS = landStations({
  land: 'ktn', kind: 'gesetz', active: false, startedAt: '2026-01-10', deadline: '2026-02-20',
  stage: { station: 'rv', label: 'Regierungsvorlage', detail: null, date: '2026-04-22', url: null, joined: true },
} as unknown as LandConsultation)
/** The Begutachtung cannot be told, the Regierungsvorlage was not on its way. */
const MOTION = landAntragStations({ state: 'committee', date: '2026-10-01', number: '547' } as unknown as LandAntrag, null)

/** Once its Frist is over, the monitor follows a law that only RIS lists no further: unknown from the Begutachtung on, as its row's strip draws it. */
const RIS_LAW_LINE = 'X-*?o?o?o'
/** While the Frist runs the three lie ahead, as on a Ministerialentwurf's bar. */
const RIS_LAW_RUNNING_LINE = 'X-* o o o'

const RAILS = [
  { name: 'a law made', list: draft({ enactment: LAW }), line: 'X-X-X-X-*' },
  { name: 'a running Frist', list: draft({ active: true }), line: 'X-* o o o' },
  { name: 'a motion with an unknown Begutachtung', list: MOTION, line: 'o?o * o' },
  { name: 'a Land\'s join that ends', list: JOIN_ENDS, line: 'X-X-X-*?o' },
  { name: 'a closed law only RIS lists', list: risLawStations({ startedAt: '2026-01-10', deadline: '2026-02-20', active: false }), line: RIS_LAW_LINE },
  { name: 'the same law while its Frist runs', list: risLawStations({ startedAt: '2026-01-10', deadline: '2099-02-20', active: true }), line: RIS_LAW_RUNNING_LINE },
]

describe('the marks of a rail (`railMarks.ts`)', () => {
  it.each(RAILS)('are the ones the rail\'s own states give: $name', ({ list, line }) => {
    expect(drawn(spineMarks(list))).toBe(line)
  })

  it.each(RAILS)('stand in the margin as on the card, under the card\'s names: $name', ({ list }) => {
    const marks = spineMarks(list, { begutachtung: '#begutachtung' })
    const chapters = [{ id: 'begutachtung', heading: 'Die Begutachtung' }]
    const rows = chapterNavRows(marks, chapters, () => false)
    expect(drawn(rows)).toBe(drawn(marks))
    expect(rows.map((r) => r.name)).toEqual(list.map((s) => s.name))
    expect(rows.filter((r) => r.href).map((r) => r.name)).toEqual(['Begutachtung'])
  })

  it('keep the ring of a second station the text is at, behind the marked one', () => {
    const st = (id: string, state: string) => ({ id, name: id, state, facts: [], comparison: null }) as unknown as ReturnType<typeof landStations>[number]
    // A Vorlage in the house while the Frist still runs: the mark is the first `current`, the line into the second is ink.
    expect(drawn(spineMarks([st('entwurf', 'done'), st('begutachtung', 'current'), st('rv', 'done'), st('parlament', 'current'), st('bgbl', 'open')]))).toBe('X-*-X-o o')
  })

  it('follow the rails of an Anliegen and of an EU act', () => {
    const step = (id: string, state: string, marked = false) => ({ id, name: id, state, marked, href: null }) as unknown as AnliegenRailRow
    expect(drawn(anliegenMarks([step('eingebracht', 'done'), step('ausschuss', 'current', true), step('nationalrat', 'open')]))).toBe('X-* o')
    const st = (id: string, over: Partial<EuRailStation> = {}) => ({ id, name: id, current: false, anchor: `#eu-${id}`, ...over }) as unknown as EuRailStation
    expect(drawn(euMarks([st('vorschlag'), st('beschluss'), st('wirkung', { current: true })]))).toBe('X-X-*')
    const pending = euMarks([st('konsultation'), st('vorschlag', { current: true }), st('beschluss', { ahead: true }), st('wirkung', { ahead: true })])
    expect(drawn(pending)).toBe('X-* o o')
    // A station ahead has no section, so nothing to link to.
    expect(pending.map((m) => m.href)).toEqual(['#eu-konsultation', '#eu-vorschlag', null, null])
    // A Konsultation nobody can prove is no station reached, and keeps the section that says so.
    const unproven = euMarks([st('konsultation', { unknown: true }), st('vorschlag'), st('wirkung', { current: true })])
    expect(drawn(unproven)).toBe('o?X-*')
    expect(unproven[0]!.href).toBe('#eu-konsultation')
  })

  it('are drawn from the one table wherever they stand, and every rail hands its own to the margin', () => {
    for (const rail of ['draft/SpineRail', 'anliegen/AnliegenRail', 'eu/EuRail']) {
      const text = read(join(ROOT, 'app/components', `${rail}.vue`))
      expect(text, rail).toContain('RAIL_DOT[dot]')
      expect(text, rail).toContain('RAIL_SEGMENT[segment]')
      expect(text, rail).toContain('useDetailRail(() => marks.value)')
      expect(text, rail).not.toMatch(/border-ink bg-|border-baseline|bg-hairline/)
    }
    const margin = read(join(ROOT, 'app/components/detail/ChapterNav.vue'))
    expect(margin).toContain('RAIL_DOT[row.dot]')
    expect(margin).toContain('RAIL_SEGMENT[row.segment]')
  })

  it('reach 3:1 on the paper of the margin, where the card\'s greys would not (WCAG 1.4.11)', () => {
    const theme = read(join(ROOT, 'app/assets/css/theme.css'))
    const luminance = (token: string) => {
      const hex = new RegExp(`--color-${token}: #([0-9a-f]{6});`).exec(theme)![1]!
      const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const contrast = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
      return (hi + 0.05) / (lo + 0.05)
    }
    // The greys of the shared classes, and what the margin makes of them.
    expect(RAIL_DOT.hollow).toContain('border-baseline')
    expect(RAIL_SEGMENT.pale + RAIL_SEGMENT.unknown).toMatch(/bg-hairline.*border-hairline/)
    expect(read(join(ROOT, 'app/components/detail/ChapterNav.vue'))).toContain('[--color-baseline:var(--color-fill-mid)] [--color-hairline:var(--color-fill-mid)]')
    expect(contrast('fill-mid', 'page')).toBeGreaterThanOrEqual(3)
    expect(contrast('ink', 'page')).toBeGreaterThanOrEqual(3)
    expect(contrast('mark', 'ink')).toBeGreaterThanOrEqual(3)
    expect(contrast('baseline', 'page')).toBeLessThan(3)
    expect(contrast('hairline', 'page')).toBeLessThan(3)
  })
})

describe('the rows of the margin (`chapterNavRows`)', () => {
  const mark = (id: string, href: string | null = null): RailMark => ({ id, name: `Station ${id}`, href, dot: 'reached', segment: 'walked' })
  const chapter = (id: string, ...inside: string[]) => ({ id, heading: `Kapitel ${id}`, inside })
  const rowsOf = (marks: RailMark[], ...chapters: ReturnType<typeof chapter>[]) => chapterNavRows(marks, chapters, (c, id) => c.inside.includes(id))

  it('are the stations, each with the chapter its link leads to', () => {
    const rows = rowsOf([mark('entwurf', '#entwurf'), mark('bgbl')], chapter('entwurf'))
    expect(rows.map((r) => [r.name, r.href, r.chapter?.id ?? null])).toEqual([['Station entwurf', '#entwurf', 'entwurf'], ['Station bgbl', null, null]])
  })

  it('count a link into a chapter as that chapter\'s (Parliament\'s steps)', () => {
    const [row] = rowsOf([mark('parlament', '#im-bundesrat')], chapter('parlament', 'im-ausschuss', 'im-bundesrat'))
    expect(row).toMatchObject({ href: '#im-bundesrat', chapter: { id: 'parlament' } })
  })

  it('give a chapter to one station only: the one that links to its top', () => {
    // A motion after the committee's own Begutachtung: both rows lead into „Im Parlament".
    const rows = rowsOf([mark('begutachtung', '#stellungnahmen'), mark('parlament', '#parlament')], chapter('parlament', 'stellungnahmen'))
    expect(rows.map((r) => r.chapter?.id ?? null)).toEqual([null, 'parlament'])
    // Two links into one chapter and none to its top: the first.
    const inside = rowsOf([mark('a', '#eins'), mark('b', '#zwei')], chapter('kapitel', 'eins', 'zwei'))
    expect(inside.map((r) => r.chapter?.id ?? null)).toEqual(['kapitel', null])
  })

  it('list a chapter that is no station without a dot, on the side of the stations where it stands', () => {
    const rows = rowsOf([mark('landtag', '#landtag'), mark('lgbl', '#lgbl')], chapter('gesetz'), chapter('landtag'), chapter('lgbl'), chapter('weiteres'))
    expect(rows.map((r) => r.name)).toEqual(['Kapitel gesetz', 'Station landtag', 'Station lgbl', 'Kapitel weiteres'])
    expect(rows[0]).toMatchObject({ href: '#gesetz', dot: null, segment: null, chapter: { id: 'gesetz' } })
  })

  it('are the chapters alone where the card has no rail', () => {
    expect(rowsOf([], chapter('entwurf'), chapter('begutachtung')).map((r) => [r.name, r.dot])).toEqual([['Kapitel entwurf', null], ['Kapitel begutachtung', null]])
  })
})

describe('the chapter in view', () => {
  // A window 900 px high: the reading line is at 180 px.
  const inView = (tops: number[], over: { atEnd?: boolean; followed?: number } = {}) => chapterInView(tops, { height: 900, atEnd: false, followed: -1, ...over })

  it('is the last one whose top has passed the reading line', () => {
    expect(inView([-2000, 180, 1200])).toBe(1)
    expect(inView([-2000, 181, 1200])).toBe(0)
  })

  it('is none above the first', () => {
    expect(inView([900, 2000])).toBe(-1)
  })

  it('is the last one at the page\'s very end, however short', () => {
    expect(inView([-300, 100, 420, 640])).toBe(1)
    expect(inView([-300, 100, 420, 640], { atEnd: true })).toBe(3)
  })

  it('is the one a link was followed to, where the page ends before its top reaches the line', () => {
    expect(inView([-300, 100, 420, 640], { atEnd: true, followed: 2 })).toBe(2)
  })

  it('is the one in view again once the followed one has left the window', () => {
    expect(inView([-900, -40, 1200], { followed: 0 })).toBe(1)
    expect(inView([-300, 100, 1000], { followed: 2 })).toBe(1)
  })
})

const door = (over: Partial<PageDoor> = {}): PageDoor => ({
  id: 'begutachtung',
  section: 'begutachtung',
  frist: true,
  deadline: '2026-12-14',
  actions: [{ kind: 'forms', itemUrl: 'https://www.parlament.gv.at/gegenstand/XXVIII/ME/1' }],
  ...over,
})

describe('the doors as page data', () => {
  it('repeat in their own section, and nowhere else', () => {
    const d = door()
    expect(doorActionsIn(d, 'begutachtung')).toEqual(d.actions)
    expect(doorActionsIn(d, 'entwurf')).toEqual([])
  })

  it('send an action to its own section where it names one (an Anliegen\'s Unterstützen)', () => {
    const d = door({
      id: 'anliegen',
      section: 'stellungnahmen',
      frist: false,
      actions: [
        { kind: 'link', href: 'https://example.org/u', label: 'Unterstützen', section: 'eingebracht', group: 'support' },
        { kind: 'link', href: 'https://example.org/s', label: 'Stellung nehmen', group: 'statement' },
      ],
    })
    expect(doorActionsIn(d, 'eingebracht').map((a) => a.kind === 'link' && a.label)).toEqual(['Unterstützen'])
    expect(doorActionsIn(d, 'stellungnahmen').map((a) => a.kind === 'link' && a.label)).toEqual(['Stellung nehmen'])
    expect(doorSections([d])).toEqual(['eingebracht', 'stellungnahmen'])
    expect(doorGroupActions(d, 'support')).toHaveLength(1)
    // Each short card says what its own buttons do.
    const grouped = { ...d, groups: [{ key: 'support', heading: 'Unterstützung möglich' }, { key: 'statement', heading: 'Stellungnahme möglich' }] }
    expect(compactHeadingOf(grouped, doorActionsIn(grouped, 'eingebracht'))).toBe('Unterstützung möglich')
    expect(compactHeadingOf(grouped, doorActionsIn(grouped, 'stellungnahmen'))).toBe('Stellungnahme möglich')
    expect(compactHeadingOf(grouped, grouped.actions)).toBeNull()
  })

  it('leave out an action that is no action at the section\'s end, and a short card without buttons', () => {
    const d = door({ actions: [{ kind: 'link', href: 'https://www.ris.bka.gv.at/x', label: 'RIS-Eintrag öffnen', repeat: false }] })
    expect(doorsIn([d], 'begutachtung')).toEqual([])
    expect(doorSections([d])).toEqual([])
  })

  it('stand at the top only where no section holds their window (an EU station that does not render)', () => {
    const d = door({ section: null })
    expect(doorsIn([d], 'begutachtung')).toEqual([])
    expect(doorSections([d])).toEqual([])
  })

  it('stack in order, and name their windows only where two cards stand', () => {
    const a = door()
    const b = door({ id: 'vorlage', section: 'begutachtung', frist: false, heading: 'Stellungnahme zur Regierungsvorlage möglich' })
    expect(doorsIn([a, b], 'begutachtung').map((x) => x.door.id)).toEqual(['begutachtung', 'vorlage'])
    expect(doorStationsShown([a])).toBe(false)
    expect(doorStationsShown([a, b])).toBe(true)
  })
})
