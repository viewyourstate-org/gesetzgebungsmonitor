/**
 * The strips of the rows whose page draws its way with another rail than a
 * draft's (27.12.2026): an Anliegen's (`anliegenRail`), an EU act's
 * (`euRailView`), an initiative's of the Commission (`euInitiativeView`) and
 * a Citizens' Initiative's (`euBuergerinitiativeView`); and a hit of the full
 * text that no row of the list stands for.
 *
 * The rule each is held to: a dot is the page's own, in name, order and
 * state, or it is unknown. A row that says less than its page passes, one
 * that says something else fails. And exactly one dot is marked, on a
 * station the text got to.
 *
 * An Anliegen's row is held to more: it carries its page's steps
 * (`AnliegenRow.steps`), so its strip is the page's rail, station by
 * station and mark by mark.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { AnliegenKind, AnliegenRow, AnliegenRowStep, AnliegenState, EuActHead, EuActResponse, EuAdoptedBy, EuConsultation, EuInitiative, EuWindow, SearchVorlage } from '../shared/types'
import { anliegenStateOf, anliegenStepsOf } from '../shared/utils/anliegen'
import { euActAdopter } from '../shared/utils/eu'
import { parseEciDetails, parseEciList } from '../server/utils/eu/eciRegister'
import { parseOpenWindows } from '../server/utils/eu/haveYourSay'
import { assembleAnliegenDetail, type AnliegenContent } from '../server/utils/parliament/anliegen'
import { anliegenRail, anliegenRowView } from '../app/utils/anliegenView'
import { dotShapeOf, type EntryPath, entryPathDe, lineShapeOf, pathOfAnliegen, pathOfEci, pathOfEuAct, pathOfEuInitiative, pathOfSearchVorlage } from '../app/utils/entryPath'
import { viewOfSearchVorlage } from '../app/utils/entryView'
import { euBuergerinitiativeView } from '../app/utils/euBuergerinitiative'
import { euEciListView } from '../app/utils/euEciList'
import { euFensterView } from '../app/utils/euFenster'
import { euInitiativeView } from '../app/utils/euInitiative'
import { euActsRows } from '../app/utils/euKarte'
import { euRailView, type EuRailStation } from '../app/utils/euRail'
import { euUmsetzungView } from '../app/utils/euUmsetzung'

const TODAY = '2026-11-15'
const json = (path: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/${path}.json`, import.meta.url), 'utf8'))

/** The strip as one line: `X` reached, `*` marked, `o` hollow; `-` ink, ` ` pale, `?` unknown between them. */
const drawn = (path: EntryPath) => path.map((d, i) => {
  const next = path[i + 1]
  return { marked: '*', reached: 'X', hollow: 'o' }[dotShapeOf(d)] + (next ? { walked: '-', pale: ' ', unknown: '?' }[lineShapeOf(d, next)] : '')
}).join('')

/** What a page's rail says of a station, as the strip would. */
interface OnPage { id: string; name: string; reached: boolean }

/**
 * Every dot the page's or unknown, in the page's order; one mark, on a dot
 * that is reached. `markedAs`: an Anliegen got to its station (`done`), an
 * EU item stands at it (`current`, heard as „Derzeit").
 */
function expectWithin(path: EntryPath, page: readonly OnPage[], markedAs: 'done' | 'current' = 'done') {
  const said = path.filter((d) => d.state !== 'unknown')
  expect(said.map((d) => ({ id: d.id, reached: d.state === 'done' || d.state === 'current' })))
    .toEqual(page.filter((s) => said.some((d) => d.id === s.id)).map(({ id, reached }) => ({ id, reached })))
  // A page's station may be missing from no strip; a dot the page lacks may only be unknown.
  expect(path.map((d) => d.id).filter((id) => page.some((s) => s.id === id))).toEqual(page.map((s) => s.id))
  const marked = path.filter((d) => d.marked)
  expect(marked).toHaveLength(1)
  expect(marked[0]!.name).not.toBe('')
  expect(marked[0]!.state).toBe(markedAs)
  expect(path.filter((d) => d.state === 'current')).toEqual(markedAs === 'current' ? marked : [])
}

/* ------------------------------------------------------------------ *
 * An Anliegen
 * ------------------------------------------------------------------ */

const KIND: Record<string, AnliegenKind> = { BI: 'buergerinitiative', PET: 'petition', I: 'volksbegehren', BR: 'petition-bundesrat' }

/** A recorded item's page rail, its row's strip and the strip of a row whose record did not arrive, all out of the one record. */
function item(name: string) {
  const [gp, type] = name.split('-') as [string, string]
  const inr = Number(name.split('-').at(-1))
  const { content } = json(`anliegen/${name}`) as { content: AnliegenContent }
  const kind = gp === 'BR' ? KIND.BR! : KIND[type]!
  const d = { ...assembleAnliegenDetail({ gp, kind, inr }, content, { statements: 0, support: 0 }), periodEnded: gp !== 'XXVIII' && gp !== 'BR' }
  const rail = anliegenRail(d)
  return {
    path: pathOfAnliegen({ root: d.root, steps: anliegenStepsOf(d.root.kind, d.course) }),
    unread: pathOfAnliegen({ root: d.root }),
    state: anliegenStateOf(d.root, d.course, d.periodEnded),
    rail,
    page: rail.map((r): OnPage => ({ id: r.id, name: r.name, reached: r.state !== 'open' })),
  }
}

const RECORDED = [
  'BR-PET-BR-22', 'BR-PET-BR-28', 'BR-PET-BR-56', 'XX-BI-8', 'XX-PET-36', 'XX-PET-4', 'XXI-BI-1', 'XXII-BI-3', 'XXII-PET-47', 'XXII-PET-64',
  'XXII-PET-80', 'XXIV-BI-37', 'XXIV-BI-71', 'XXIV-PET-144', 'XXV-BI-1', 'XXV-BI-12', 'XXVIII-BI-1', 'XXVIII-BI-5', 'XXVIII-I-2', 'XXVIII-I-98', 'XXVIII-PET-13',
]

describe('an Anliegen', () => {
  it.each(RECORDED)('draws for %s the stations of its page, in its order, with its mark', (name) => {
    const { path, rail } = item(name)
    expect(path.map((d) => ({ id: d.id, state: d.state, marked: d.marked })))
      .toEqual(rail.map((r) => ({ id: r.id, state: r.state === 'open' ? 'never' : 'done', marked: r.marked })))
  })

  it.each(RECORDED)('says of %s nothing its page does not say where the record did not arrive', (name) => {
    const { unread, page } = item(name)
    const said = unread.filter((d) => d.state !== 'unknown')
    expect(said.map((d) => ({ id: d.id, reached: d.state === 'done' }))).toEqual(page.slice(0, said.length).map(({ id, reached }) => ({ id, reached })))
    expect(unread.filter((d) => d.marked)).toEqual([said.at(-1)])
    // No station of the page is missing from the strip.
    expect(page.map((s) => s.id).filter((id) => !unread.some((d) => d.id === id))).toEqual([])
  })

  // The row prints the marked station's name beside its strip. A state that
  // names a place has to name that station, or the row contradicts
  // itself („Nationalrat" over „Im Ausschuss zur Kenntnis genommen").
  it('marks the station its state names, where the state names one', () => {
    const PLACE: Partial<Record<AnliegenState['kind'], string>> = {
      'kenntnisnahme-ausschuss': 'ausschuss',
      abstandnahme: 'ausschuss',
      'sammelbericht-zur-kenntnis': 'nationalrat',
      'bericht-zur-kenntnis': 'nationalrat',
      'volksbegehren-kenntnisnahme': 'nationalrat',
      'bundesrat-bericht-zur-kenntnis': 'bundesrat',
    }
    const seen = new Set<string>()
    for (const name of RECORDED) {
      const { path, state } = item(name)
      const place = PLACE[state.kind]
      if (!place) continue
      seen.add(state.kind)
      expect(path.find((d) => d.marked)?.id, `${name}: ${state.kind}`).toBe(place)
    }
    expect([...seen].sort()).toEqual(['bundesrat-bericht-zur-kenntnis', 'sammelbericht-zur-kenntnis', 'volksbegehren-kenntnisnahme'])
  })

  it('names the stations as the page does, the committees by the row\'s shorter word', () => {
    const names = new Map<string, string>(RECORDED.flatMap((n) => item(n).rail.map((r) => [`${n}/${r.id}`, r.name] as const)))
    for (const n of RECORDED) {
      for (const d of item(n).path) {
        const onPage = names.get(`${n}/${d.id}`)
        if (!onPage) continue
        if (d.id === 'ausschuss' || d.id === 'fachausschuss') expect(onPage).toMatch(/ausschu(ss|ß)/i)
        else expect(d.name, `${n}/${d.id}`).toBe(onPage)
      }
    }
  })

  const rootOf = (kind: AnliegenKind) => ({ gp: kind === 'petition-bundesrat' ? 'BR' : 'XXVIII', kind, inr: 1 })
  /** A row's steps in short: `+id` reached, `id` not. */
  const steps = (...ids: string[]) => ids.map((s) => ({ id: s.replace('+', ''), reached: s.startsWith('+') }) as AnliegenRowStep)
  const ways = (kind: AnliegenKind, ...ids: string[]) => pathOfAnliegen({ root: rootOf(kind), steps: steps(...ids) })

  it('draws a step not reached as not reached, never as unknown', () => {
    const path = ways('petition', '+eingebracht', '+ausschuss', 'nationalrat')
    expect(drawn(path)).toBe('X-* o')
    expect(entryPathDe(path)).toBe('Erreicht: Eingebracht, Ausschuss. Nicht erreicht: Nationalrat.')
  })

  it('has a forwarded one in its Fachausschuss, on the side of the Nationalrat the page has it', () => {
    const before = ways('petition', '+eingebracht', '+ausschuss', '+fachausschuss', 'nationalrat')
    expect(before.find((d) => d.marked)?.name).toBe('Fachausschuss')
    expect(drawn(before)).toBe('X-X-* o')
    // The Sammelbericht was in the Nationalrat, then the item went on to a Fachausschuss.
    const after = ways('petition', '+eingebracht', '+ausschuss', '+nationalrat', '+fachausschuss')
    expect(after.find((d) => d.marked)?.name).toBe('Fachausschuss')
    expect(drawn(after)).toBe('X-X-X-*')
  })

  it('names the arrival of a Volksbegehren as its page does', () => {
    const path = ways('volksbegehren', '+eintragung', '+eingebracht', 'ausschuss', 'nationalrat')
    expect(path.map((d) => d.name)).toEqual(['Eintragung', 'Eingelangt', 'Ausschuss', 'Nationalrat'])
    expect(drawn(path)).toBe('X-* o o')
  })

  it('says nothing past the arrival where the record was not read', () => {
    const unread = (kind: AnliegenKind) => pathOfAnliegen({ root: rootOf(kind) })
    expect(drawn(unread('buergerinitiative'))).toBe('*?o?o?o')
    expect(entryPathDe(unread('buergerinitiative'))).toBe('Erreicht: Eingebracht. Unbekannt: Ausschuss, Nationalrat, Fachausschuss.')
    expect(drawn(unread('petition-bundesrat'))).toBe('*?o?o')
    // The Erste Lesung is a station of some Volksbegehren only.
    expect(drawn(unread('volksbegehren'))).toBe('X-*?o?o?o')
  })

  it('comes with every row, from the row\'s steps', () => {
    const row: AnliegenRow = { root: { gp: 'XXVIII', kind: 'petition', inr: 5 }, title: 'Titel', arrivedAt: '2026-01-01', lastStepAt: null, state: { kind: 'in-behandlung' }, steps: steps('+eingebracht', '+ausschuss', 'nationalrat'), open: null, counts: { statements: null, support: null }, carriedFrom: null }
    const view = anliegenRowView(row)
    expect(view.path).toEqual(pathOfAnliegen(row))
    expect(view.path!.find((d) => d.marked)?.name).toBe('Ausschuss')
  })
})

/* ------------------------------------------------------------------ *
 * The EU
 * ------------------------------------------------------------------ */

/** A rail of the EU as the strip would say it: a station ahead or unknown is not reached, the current one is. */
const onEuPage = (stations: readonly EuRailStation[]): OnPage[] => stations.map((s) => ({ id: s.id, name: s.name, reached: !s.ahead && !s.unknown }))

/** Within the page, in the page's own names; the mark where the page has it, unless the row does not know that station. */
function expectWithinEu(path: EntryPath, stations: readonly EuRailStation[]) {
  expectWithin(path, onEuPage(stations), 'current')
  for (const s of stations) expect(path.find((d) => d.id === s.id)?.name).toBe(s.name)
  const current = path.find((d) => d.id === stations.find((s) => s.current)?.id)
  if (current?.state !== 'unknown') expect(current?.marked).toBe(true)
}

const TITLE: Record<EuAdoptedBy, string | null> = {
  'parlament-rat': 'Richtlinie (EU) 2022/2555 des Europäischen Parlaments und des Rates vom 14. Dezember 2022 über Maßnahmen für ein hohes gemeinsames Cybersicherheitsniveau',
  rat: 'Richtlinie (EU) 2022/542 des Rates vom 5. April 2022 zur Änderung der Richtlinien 2006/112/EG und (EU) 2020/285 in Bezug auf die Mehrwertsteuersätze',
  kommission: 'Delegierte Richtlinie (EU) 2024/1262 der Kommission vom 13. März 2024 zur Änderung der Richtlinie 2010/63/EU des Europäischen Parlaments und des Rates',
  unbekannt: null,
}

const actHead = (kind: EuActHead['kind'], title: string | null): EuActHead => ({
  celex: '32022L2555', kind, label: 'Richtlinie (EU) 2022/2555', eurLexUrl: 'https://eur-lex.europa.eu/', path: '/eu/richtlinien/2022/2555', adopted: '2022-12-14', title, transposition: null,
})

/** What the Commission's portal says of an act: a proven period before the proposal, or no initiative at all. */
const PROVEN = { state: 'gefunden', reference: 'COM(2020)823', initiative: { id: 1, title: null, url: '', publications: [{ id: 1, stage: 'OPC_LAUNCHED', type: null, reference: null, published: '2020-07-07', feedbackEnd: '2020-10-02', feedbackCount: 206, feedbackStatus: 'CLOSED' }] } } as unknown as EuConsultation
const UNPROVEN: EuConsultation = { state: 'nicht-gefunden', reference: 'COM(2020)823', exhaustive: true }

/** An act's page with a readable Cellar, with or without the station „Konsultation". */
const actPage = (act: EuActHead, adoptedBy: EuAdoptedBy, consultation: EuConsultation | null) => euRailView({
  gp: 'XXVIII',
  window: { from: '2024-10-24', to: null },
  builtAt: '2026-11-15T20:00:00Z',
  act,
  implementing: [],
  restating: [],
  landsWithout: [],
  oj: { form: 'act', series: 'L', act: '2022/2555', date: '2022-12-27' },
  eli: null,
  rail: { adoptedBy, procedure: null, inForce: '2023-01-16', effective: null, applies: null, partialApplication: [] },
  measures: null,
  consultation,
  memberState: null,
  incomplete: [],
} as unknown as EuActResponse, TODAY).stations

describe('an EU act', () => {
  const KINDS: EuActHead['kind'][] = ['richtlinie', 'verordnung', 'beschluss', 'rahmenbeschluss']
  const BY = Object.keys(TITLE) as EuAdoptedBy[]

  it('reads who adopted it from the title, and from nothing after the day', () => {
    for (const by of BY) expect(euActAdopter(TITLE[by])).toBe(by)
    expect(euActAdopter('Beschluss (EU) 2020/1 des Rates und der Kommission vom 1. Jänner 2020 über nichts')).toBe('unbekannt')
    expect(euActAdopter('Ein Titel ohne Tag des Rates')).toBe('unbekannt')
  })

  it.each(BY.flatMap((by) => KINDS.map((kind) => [by, kind] as const)))('decided by %s, a %s: the page\'s stations under the page\'s names', (by, kind) => {
    const act = actHead(kind, TITLE[by])
    for (const consultation of [PROVEN, UNPROVEN, null]) {
      const stations = actPage(act, by, consultation)
      const path = pathOfEuAct(consultation === PROVEN ? { ...act, consulted: true } : act)
      expectWithinEu(path, stations)
      // The Konsultation is the one station a row may have over its page: whether there was one, only the page asks.
      expect(path.filter((d) => !stations.some((s) => s.id === d.id)).map((d) => d.id)).toEqual(consultation || by === 'kommission' ? [] : ['konsultation'])
    }
  })

  it('says of a directive that it stands at the Umsetzung, never that the Umsetzung was reached', () => {
    expect(entryPathDe(pathOfEuAct(actHead('richtlinie', TITLE['parlament-rat'])))).toBe('Erreicht: Vorschlag, Parlament und Rat, Amtsblatt. Derzeit: Umsetzung. Unbekannt: Konsultation.')
    expect(entryPathDe(pathOfEuAct(actHead('verordnung', TITLE.kommission)))).toBe('Erreicht: Amtsblatt. Derzeit: Geltung.')
  })

  it('draws the Konsultation as its page does once the row carries the proof', () => {
    const act = actHead('richtlinie', TITLE['parlament-rat'])
    const path = pathOfEuAct({ ...act, consulted: true })
    expect(drawn(path)).toBe('X-X-X-X-*')
    expect([PROVEN, UNPROVEN].map((c) => actPage(act, 'parlament-rat', c)[0]!).map((s) => [s.id, !!s.unknown])).toEqual([['konsultation', false], ['konsultation', true]])
    expect(entryPathDe(path)).toBe('Erreicht: Konsultation, Vorschlag, Parlament und Rat, Amtsblatt. Derzeit: Umsetzung.')
    // An act of the Commission has no such station, whatever the row says.
    expect(drawn(pathOfEuAct({ ...actHead('richtlinie', TITLE.kommission), consulted: true }))).toBe('X-*')
  })

  it('draws the way of each', () => {
    expect(drawn(pathOfEuAct(actHead('richtlinie', TITLE['parlament-rat'])))).toBe('o?X-X-X-*')
    expect(drawn(pathOfEuAct(actHead('richtlinie', TITLE.kommission)))).toBe('X-*')
    // By its form, where the title was not read.
    expect(drawn(pathOfEuAct({ kind: 'richtlinie', title: null, commission: true }))).toBe('X-*')
    expect(drawn(pathOfEuAct(actHead('verordnung', null)))).toBe('o?o?o?X-*')
  })

  it('says that a directive has to be carried out, never that it was (rule D6)', () => {
    expect(entryPathDe(pathOfEuAct(actHead('richtlinie', TITLE.rat)))).not.toMatch(/umgesetzt/i)
  })

  it('comes with the rows of the map and of the open deadlines', () => {
    const act = { ...actHead('richtlinie', TITLE['parlament-rat']), counts: { bund: 1, laender: 0 }, lands: [] }
    expect(euActsRows({ acts: [act] })[0]!.path).toEqual(pathOfEuAct(act))
    const row = { celex: act.celex, form: 'delegierte-richtlinie', label: act.label, title: TITLE.kommission, path: act.path, deadline: '2027-01-01', otherDates: [], applicationDates: [], drafts: null, measures: null }
    const view = euUmsetzungView({ rows: [row], window: { from: '2024-10-24', to: null }, gp: 'XXVIII', builtAt: null } as unknown as Parameters<typeof euUmsetzungView>[0], TODAY)
    const rows = view.tabs ? [...view.tabs.laufend, ...view.tabs.abgelaufen] : []
    expect(rows.map((r) => drawn(r.path))).toEqual(['X-*'])
  })
})

describe('an initiative of the Commission', () => {
  const list = parseOpenWindows(json('eu-portal/open-windows')).initiatives

  /** The initiative's page, from the windows of its row alone. */
  const pageFrom = (actType: string | null, windows: readonly EuWindow[]) => euInitiativeView({
    id: 1, reference: null, titleDe: 'Titel', titleIsGerman: true, actType, stage: null,
    publications: windows.map((w) => ({ stage: w.stage, type: null, reference: null, published: w.start ?? '2026-11-01', feedbackEnd: w.end, feedbackCount: 0, feedbackStatus: 'OPEN' })),
  } as unknown as EuInitiative, TODAY).stations

  it('has the page\'s stations and marks the page\'s', () => {
    const rows = euFensterView({ initiatives: list, cut: null, portalUrl: '' }).tabs!.alle
    expect(rows).toHaveLength(7)
    for (const i of list) {
      const stations = pageFrom(i.actType, i.windows)
      for (const row of rows.filter((r) => r.key.startsWith(`${i.id}|`))) {
        expectWithinEu(row.path, stations)
        // A Konsultation the portal does not hold for this kind of act is unknown here, and no station there.
        expect(row.path.filter((d) => !stations.some((s) => s.id === d.id)).every((d) => d.id === 'konsultation' && d.state === 'unknown')).toBe(true)
      }
    }
  })

  it('proves the station of its open window and no other', () => {
    const way = (over: Partial<Parameters<typeof pathOfEuInitiative>[0]>) => pathOfEuInitiative({ track: 'gesetz', directive: false, consulting: false, proposed: false, ...over })
    expect(drawn(way({ consulting: true }))).toBe('*?o?o?o?o')
    expect(drawn(way({ proposed: true }))).toBe('o?*?o?o?o')
    expect(drawn(way({ track: 'kommission', proposed: true }))).toBe('o?*?o?o')
    expect(entryPathDe(way({ track: 'kommission', proposed: true, directive: true }))).toBe('Derzeit: Rechtsakt der Kommission. Unbekannt: Konsultation, Amtsblatt, Umsetzung.')
    expect(drawn(way({ track: 'sonstiges', consulting: true }))).toBe('*?o')
  })
})

describe('a European Citizens\' Initiative', () => {
  it('has the whole way of its page while it is in collection', () => {
    const page = euBuergerinitiativeView(parseEciDetails(json('eu-eci/details-ongoing') as Record<string, unknown>), TODAY)
    const path = pathOfEci({ status: 'ONGOING' })!
    expectWithinEu(path, page.stations)
    expect(path).toHaveLength(page.stations.length)
    expect(drawn(path)).toBe('X-* o o o')
    expect(entryPathDe(path)).toBe('Erreicht: Registrierung. Derzeit: Sammlung. Ausstehend: Prüfung, Einreichung, Antwort der Kommission.')
  })

  it('comes with every row of the list, and draws no way for a status the list does not hold', () => {
    const { entries } = parseEciList(json('eu-eci/search-ongoing-de-2026-12-25') as Record<string, unknown>)
    const view = euEciListView({ initiatives: entries.map((e) => ({ ...e, deadline: '2027-11-13', details: 'gelesen' as const })), counts: null, registerUrl: '' })
    expect(view.rows).toHaveLength(13)
    expect(view.rows!.every((r) => r.path !== null)).toBe(true)
    expect(pathOfEci({ status: 'ANSWERED' })).toBeNull()
  })
})

/* ------------------------------------------------------------------ *
 * A hit of the full text
 * ------------------------------------------------------------------ */

describe('a Vorlage only the full text found', () => {
  const vorlage = (over: Partial<SearchVorlage> = {}): SearchVorlage =>
    ({ gp: 'XXVIII', inr: 405, citation: '405 d.B.', title: 'Titel', date: '2026-05-01', itemKind: 'regierungsvorlage', station: 'rv', open: true, ...over })

  it('waits in the house while its period runs; whether there was a Begutachtung the search did not ask', () => {
    const path = pathOfSearchVorlage(vorlage())
    expect(drawn(path)).toBe('o?X-* o')
    expect(entryPathDe(path)).toBe('Erreicht: Regierungsvorlage. Derzeit: Parlament. Ausstehend: Bundesgesetzblatt. Unbekannt: Begutachtung.')
    expect(viewOfSearchVorlage(vorlage()).path).toEqual(path)
  })

  it('claims nothing past the Vorlage once the house has acted, or its period is over', () => {
    for (const v of [vorlage({ station: 'parlament', open: false }), vorlage({ gp: 'XXV', open: false })]) {
      expect(drawn(pathOfSearchVorlage(v))).toBe('o?*?o?o')
    }
    expect(pathOfSearchVorlage(vorlage({ itemKind: 'staatsvertrag', station: 'parlament' }))[1]).toMatchObject({ id: 'rv', name: 'Staatsvertrag', marked: true })
  })
})
