/**
 * `listRowsOf` without the page (22.12.2026): an address read as the page
 * reads it, its requests asked once and answered by the oracle's fake
 * server, the rows taken from the pure function — and held against the
 * rows the page itself shows for the same case
 * (`tests/fixtures/draftListOracle.json`, which runs `useDraftList`). This
 * is the path the filtered feed takes, so a row the feed would carry and
 * the page would not, or the other way round, fails here.
 *
 * What the page does between the address and the list is done here by the
 * same shared call: the filters it settles on for the address it arrived
 * with (`listFiltersOfQuery`: the span the calendar offers, the wish
 * „Stellungnahme möglich", the Bund's controls on a list of the Länder, the
 * kinds only a value ticked), then what the list writes back (`coherent`),
 * applied until nothing is left. The list's gap sentences likewise
 * (`listNotesOf`): the feed says the words and lead words the page
 * shows (the oracle's `headGaps`), and over several Länder one thing more.
 */
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type { AntraegeResponse, AntragRow, LandAntraegeListResponse, LandCode, LandEntryWithoutNumber, LandSourceState } from '../shared/types'
import type * as ClosedSources from '../shared/utils/closedSources'
import { gapDe, splitGap } from '../shared/utils/gaps'
import { LAND_CODES } from '../shared/utils/laender'
import type { DraftFilterValues } from '../shared/utils/draftList/filters'
import type { RouteFilter } from '../shared/utils/draftList/view'
import { impliedKindsIn, listFiltersOfQuery } from '../shared/utils/draftList/pageFilters'
import { type ListRequestSet, listRequestsOf } from '../shared/utils/draftList/requests'
import { type ListAnswer, type ListRowsData, listRowsOf } from '../shared/utils/draftList/rows'
import { listNotesOf } from '../shared/utils/draftList/listNotes'
import type { ListGap } from '../shared/utils/draftList/notes'
import { draftCountLineDe } from '../shared/utils/draftList/countLine'
import { LAND_ANTRAEGE_CLOSED } from '../shared/utils/landAntraege'
import { answerOf, caseOf, type DataState } from './helpers/draftListFixtures'
import { leadWordsTwice } from './helpers/gapRules'

/* The oracle's fake server answers for all nine Länder, so here every Land's
 * drafts are read; what the list says of one whose drafts are not is held in
 * `tests/closedSources.test.ts` (24.12.2026). */
vi.mock('../shared/utils/closedSources', async (actual) => {
  // Loaded here: this file's own imports ask for the mocked module before they are done.
  const { withoutClosed } = await import('./helpers/closedSources')
  return withoutClosed(await actual<typeof ClosedSources>(), 'entwuerfe-ktn', 'gesetzentwuerfe-t')
})

/** „Today" of the oracle: the span's open end reads it as the address is read. */
const NOW = new Date('2026-12-20T10:00:00+01:00')

const LISTS: Record<string, { bund: boolean; laender: LandCode[] }> = {
  bund: { bund: true, laender: [] },
  sbg: { bund: false, laender: ['sbg'] },
  bgld: { bund: false, laender: ['bgld'] },
  bgldOoe: { bund: false, laender: ['bgld', 'ooe'] },
  laender: { bund: false, laender: [...LAND_CODES] },
}

const URLS: Record<keyof ListRequestSet, string> = {
  drafts: '/api/drafts',
  ris: '/api/ris-drafts',
  laender: '/api/laender',
  vorlagen: '/api/dashboard/zweite-runde',
  bundLaws: '/api/bundesgesetze',
  landLaws: '/api/laender/gesetze',
  landAntraege: '/api/laender/antraege',
  antraege: '/api/antraege',
  treaties: '/api/staatsvertraege',
}

/* The query as the request sends it: keys sorted, `undefined` dropped (`fetchKey`). */
function sentQuery(q: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** The rows the feed's path gives for an address, and the filters it settled on; `patch` changes the answers before they are read. */
function feedRows(list: string, data: DataState, query: Record<string, string | string[]>, patch?: (answers: ListRowsData) => void) {
  const sources = LISTS[list]!
  /* As the page reads the address and settles it on arrival. */
  let { impliedKinds, ...f }: { impliedKinds: RouteFilter[] } & DraftFilterValues = listFiltersOfQuery(query, sources)
  for (let round = 0; round < 10; round++) {
    impliedKinds = impliedKindsIn(impliedKinds, f.weg)
    const filters = { ...f, impliedKinds }
    const requests = listRequestsOf(filters, sources)
    const lead = requests.drafts.wanted ? URLS.drafts : requests.ris.wanted ? URLS.ris : requests.laender.wanted ? URLS.laender : null
    const answers = Object.fromEntries((Object.keys(URLS) as (keyof ListRequestSet)[]).map((name): [string, ListAnswer<unknown>] => {
      if (!requests[name].wanted) return [name, { state: 'off' }]
      const a = answerOf(URLS[name], sentQuery(requests[name].query as Record<string, unknown>), data, lead)
      return [name, a.kind === 'data' ? { state: 'ok', value: structuredClone(a.data) } : a.kind === 'error' ? { state: 'failed' } : { state: 'loading' }]
    })) as unknown as ListRowsData
    patch?.(answers)
    const result = listRowsOf(filters, sources, answers)
    if (!Object.keys(result.coherent).length) return { result, notes: listNotesOf(result, filters, sources, answers), filters: f }
    f = { ...f, ...result.coherent }
  }
  throw new Error('the filters did not settle within 10 rounds')
}

/* 23.12.2026: the entry Tirol's list named without its Landtag number. */
const ENTRY: LandEntryWithoutNumber = { kind: 'gesetz', title: 'Gesetz, mit dem das Tiroler Sozialbetreuungsberufegesetz geändert wird', startedAt: '2026-12-22', deadline: '2027-01-25', active: true }

/** Tirol's source in the Länder's answer, with `entry` among what its list names without a number. */
function withTirolEntry(entry: LandEntryWithoutNumber) {
  return (answers: ListRowsData) => {
    if (answers.laender.state !== 'ok') return
    const laender = answers.laender as { state: 'ok'; value: { sources: LandSourceState[] } }
    Object.assign(laender.value.sources.find((s) => s.land === 't')!, { withoutNumber: [entry] })
  }
}

/** Whether a gap holds the entry without a number, on its own or merged with others of its lead word (`mergeListGaps`). */
const holdsEntry = (g: { id: string }) => g.id.split('+').includes('land-t-ohne-nummer')

const frozen = JSON.parse(readFileSync(new URL('./fixtures/draftListOracle.json', import.meta.url), 'utf8')) as Record<string, { rows: string[]; said: Record<string, unknown> }>
const rowIdOf = (r: { kind: string; key: string; law?: unknown; antrag?: unknown }) =>
  `${r.kind}:${r.key}${r.kind === 'antrag' && r.law ? ' +law' : ''}${r.kind === 'law' && r.antrag ? ' +antrag' : ''}`

describe('listRowsOf — the feed\'s path gives the page\'s rows', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterAll(() => vi.useRealTimers())

  it.each(Object.keys(frozen).map((id) => [id]))('%s', (id) => {
    const { list, data, query } = caseOf(id)
    const { result } = feedRows(list, data, query)
    expect(result.rows.map(rowIdOf)).toEqual(frozen[id]!.rows)
    expect(result.visibleKinds).toEqual(frozen[id]!.said.visibleKinds ?? { drafts: 0, motions: 0, vorlagen: 0, treaties: 0, laws: 0 })
  })
})

/** What the feed says of the two Landtage whose motions are never read, alone or merged with another gap of its lead word. */
const NEVER_READ = {
  what: 'Initiativanträge in den Landtagen Kärnten und Tirol',
  why: ' Kärntens Sitzungslisten führen Anträge ohne Nummer und ohne ihren weiteren Weg. Tirols Landtag lässt seine Landtagsevidenz nicht von Programmen lesen.',
}
/** A sentence of the feed without it; empty where it said nothing else. */
const withoutNeverRead = (text: string) =>
  text === `Nicht im Monitor: ${NEVER_READ.what}.${NEVER_READ.why}` ? '' : text.replace(`; ${NEVER_READ.what}`, '').replace(`${NEVER_READ.what}; `, '').replace(NEVER_READ.why, '')

describe('listNotesOf — the feed\'s path says the page\'s gap sentences', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterAll(() => vi.useRealTimers())

  /* Every sentence, its lead word and its parts, in the page's order: what `useDraftList` exposes as `headGaps` and the oracle froze. */
  it.each(Object.keys(frozen).map((id) => [id]))('%s', (id) => {
    const { list, data, query } = caseOf(id)
    const { notes } = feedRows(list, data, query)
    expect(JSON.parse(JSON.stringify(notes.headGaps))).toEqual(frozen[id]!.said.headGaps ?? [])
    // What the feed says beyond the page: over several Länder, why a Landtag's motions are never read. Each lead word once there too.
    const texts = (gaps: readonly ListGap[]) => gaps.map((g) => g.text)
    expect(leadWordsTwice(notes.gaps)).toEqual([])
    expect(texts(notes.gaps).map(withoutNeverRead).filter(Boolean)).toEqual(texts(notes.headGaps))
    if (LISTS[list]!.laender.length < 2) expect(notes.gaps).toEqual(notes.headGaps)
  })

  it('has the feed alone say over all nine Länder why a Landtag\'s motions are never read', () => {
    const { notes } = feedRows('laender', 'ok', {})
    expect(notes.gaps.map((g) => g.text)).toContain(`Nicht im Monitor: ${NEVER_READ.what}.${NEVER_READ.why}`)
    expect(notes.headGaps.map((g) => g.text).join()).not.toContain(NEVER_READ.what)
  })

  /* 23.12.2026: Tirol's list named a running draft without its Landtag
   * number; it has no row, so the list names it, by title and Frist. */
  it('names an entry a Land\'s list gives without its number, with the way to the Land\'s list', () => {
    const withEntry = withTirolEntry(ENTRY)
    const { notes } = feedRows('laender', 'ok', {}, withEntry)
    const gaps = notes.landWithoutNumberGaps
    expect(gaps).toEqual([expect.objectContaining({
      kind: 'outOfScope',
      text: 'Nicht im Monitor: „Gesetz, mit dem das Tiroler Sozialbetreuungsberufegesetz geändert wird“, Frist bis 25.01.2027. Die Liste des Landes Tirol nennt für diesen Entwurf noch keine Geschäftszahl des Landtags, und erst mit ihr nimmt ihn der Monitor auf – beim Land nachsehen.',
    })])
    expect(gaps[0]!.parts.at(-2)).toEqual({ text: 'beim Land nachsehen', link: { href: 'https://www.example.invalid/t', external: true } })
    // In the list's head it shares its lead word with the motions not followed (25.12.2026).
    const [inHead] = notes.gaps.filter(holdsEntry)
    expect(inHead!.text).toMatch(/^Nicht im Monitor: „Gesetz, mit dem das Tiroler Sozialbetreuungsberufegesetz geändert wird“, Frist bis 25\.01\.2027; Initiativanträge in den Landtagen .+\. Die Liste des Landes Tirol nennt für diesen Entwurf noch keine Geschäftszahl/)
    expect(inHead!.parts).toContainEqual({ text: 'beim Land nachsehen', link: { href: 'https://www.example.invalid/t', external: true } })
    // Salzburg's own list does not ask for Tirol, and names nothing of it.
    expect(feedRows('sbg', 'ok', {}, withEntry).notes.gaps.some(holdsEntry)).toBe(false)
  })

  /* The sentence names only what would stand as a row: the list's cut
   * reaches the entry as it reaches Tirol's drafts. */
  it('names such an entry only where the list\'s own cut would leave it standing as a row', () => {
    const named = (query: Record<string, string>, entry = ENTRY) =>
      feedRows('laender', 'ok', query, withTirolEntry(entry)).notes.gaps.some(holdsEntry)
    expect(named({ q: 'Sozialbetreuungsberufe' })).toBe(true)
    expect(named({ q: 'Archivgesetz' })).toBe(false)
    expect(named({ norm: 'verordnung' })).toBe(false)
    expect(named({ station: 'begutachtung' })).toBe(true)
    // A running entry stands at the Begutachtung; Tirol is not followed to Parliament's stations.
    expect(named({ station: 'bgbl' })).toBe(false)
    expect(named({ station: 'parlament' })).toBe(false)
    expect(named({ von: '2026-12-01', bis: '2026-12-31' })).toBe(true)
    expect(named({ von: '2026-01-01', bis: '2026-06-30' })).toBe(false)
  })

  /* 23.12.2026: how far a closed entry came, and whether an entry carries
   * out EU law, the Land's list does not say; the controls that ask for it
   * dropped the entry without a word. */
  it('names an entry under a control that asks for what nobody has read of it', () => {
    const sentence = (query: Record<string, string>, entry = ENTRY) =>
      feedRows('laender', 'ok', query, withTirolEntry(entry)).notes.landWithoutNumberGaps[0]?.text
    const closed = { ...ENTRY, active: false }
    expect(sentence({ station: 'begutachtung' }, closed)).toContain('Frist endete am 25.01.2027')
    expect(sentence({ station: 'bgbl' }, closed)).toContain('Frist endete am 25.01.2027')
    expect(sentence({ station: 'parlament' }, closed)).toBeUndefined()
    // How far it came is asked for under a station alone, and of a closed entry alone.
    expect(sentence({ station: 'bgbl' }, closed)).toMatch(/nimmt ihn der Monitor auf\. Wie weit er nach der Frist kam, ist nicht bekannt – beim Land nachsehen\.$/)
    expect(sentence({}, closed)).not.toContain('Wie weit')
    expect(sentence({ station: 'begutachtung' })).not.toContain('Wie weit')
    expect(sentence({ station: 'bgbl', eu: 'umsetzung' }, closed)).toContain('Wie weit er nach der Frist kam, ist nicht bekannt. Ob er EU-Recht umsetzt, ist nicht bekannt')

    expect(sentence({ eu: 'umsetzung' })).toMatch(/und erst mit ihr nimmt ihn der Monitor auf\. Ob er EU-Recht umsetzt, ist nicht bekannt – beim Land nachsehen\.$/)
    // The other controls cut it there as everywhere.
    expect(sentence({ eu: 'umsetzung', q: 'Archivgesetz' })).toBeUndefined()
    // Not asked for, not said.
    expect(sentence({})).not.toContain('EU-Recht')
  })

  it('says of several entries at once what is not known of them', () => {
    const two = (answers: ListRowsData, first = ENTRY) => {
      withTirolEntry(first)(answers)
      if (answers.laender.state !== 'ok') return
      answers.laender.value.sources.find((s) => s.land === 't')!.withoutNumber!.push({ ...ENTRY, title: 'Tiroler Archivgesetz' })
    }
    expect(feedRows('laender', 'ok', { eu: 'umsetzung' }, two).notes.landWithoutNumberGaps[0]!.text)
      .toContain('nimmt sie der Monitor auf. Ob sie EU-Recht umsetzen, ist nicht bekannt')
    expect(feedRows('laender', 'ok', { station: 'begutachtung' }, (a) => two(a, { ...ENTRY, active: false })).notes.landWithoutNumberGaps[0]!.text)
      .toContain('nimmt sie der Monitor auf. Wie weit ein Entwurf nach seiner Frist kam, ist nicht bekannt')
  })

  it('gives the sentence on its own too, for the search page', () => {
    const { notes } = feedRows('laender', 'ok', { q: 'Sozialbetreuungsberufe' }, withTirolEntry(ENTRY))
    expect(notes.landWithoutNumberGaps.map((g) => g.id)).toEqual(['land-t-ohne-nummer'])
    expect(feedRows('laender', 'ok', { q: 'Archivgesetz' }, withTirolEntry(ENTRY)).notes.landWithoutNumberGaps).toEqual([])
  })

  it('words an entry whose Frist has run out as a row words it', () => {
    const gap = feedRows('laender', 'ok', {}, withTirolEntry({ ...ENTRY, active: false })).notes.landWithoutNumberGaps[0]!
    expect(gap.text).toContain('„Gesetz, mit dem das Tiroler Sozialbetreuungsberufegesetz geändert wird“, Frist endete am 25.01.2027. Die Liste')
  })

  /* 26.12.2026: Vorarlberg's page per Gesetzesvorhaben. */
  it('says of a Land that read which entry\'s own page did not, linked to that page', () => {
    const url = 'https://vorarlberg.at/-/x'
    const patch = (answers: ListRowsData) => {
      if (answers.laender.state !== 'ok') return
      Object.assign(answers.laender.value.sources.find((s) => s.land === 'vbg')!, { unreadEntries: [{ title: 'Jagdgesetz', url, state: 'unreadable' }] })
    }
    const { notes } = feedRows('laender', 'ok', {}, patch)
    expect(notes.landUnreadEntriesGaps.map((g) => [g.id, g.kind])).toEqual([['land-vbg-unreadable-entries', 'unreadable']])
    expect(notes.landUnreadEntriesGaps[0]!.parts).toContainEqual({ text: 'Jagdgesetz', link: { href: url, external: true } })
    expect(notes.gaps.some((g) => g.id.includes('land-vbg-unreadable-entries'))).toBe(true)
  })

  /* 26.12.2026: Oberösterreich's archive of Verordnungsentwürfe. */
  it('names an archive that did not read whatever is searched for, except where only Gesetze are listed', () => {
    const patch = (answers: ListRowsData) => {
      if (answers.laender.state !== 'ok') return
      Object.assign(answers.laender.value.sources.find((s) => s.land === 'ooe')!, { unreadEntries: [{ title: 'Archiv der Verordnungsentwürfe', url: 'https://www.land-oberoesterreich.gv.at/1', state: 'unavailable', archiveOf: 'verordnung' }] })
    }
    const ids = (query: Parameters<typeof feedRows>[2]) => feedRows('laender', 'ok', query, patch).notes.landUnreadEntriesGaps.map((g) => g.id)
    expect(ids({})).toEqual(['land-ooe-unavailable-archive-verordnung'])
    expect(ids({ q: 'Naturschutz' })).toEqual(['land-ooe-unavailable-archive-verordnung'])
    expect(ids({ norm: 'gesetz' })).toEqual([])
    expect(ids({ norm: 'verordnung' })).toHaveLength(1)
    // A Verordnung passes no Landtag: none of the archive's can stand there.
    expect(['begutachtung', 'rv', 'parlament', 'bgbl'].filter((station) => ids({ station }).length)).toEqual(['begutachtung', 'bgbl'])
  })

  /* 27.12.2026: the registers of Burgenland's and Steiermark's Landtag. */
  describe('while the register of a Landtag is not read', () => {
    const unread = (...lands: ('bgld' | 'stmk')[]) => (answers: ListRowsData) => {
      if (answers.laender.state !== 'ok') return
      const model = answers.laender.value.items[0]!
      answers.laender.value.items.push(...lands.map((land) => ({ ...model, id: `${land}-77`, land, kind: 'gesetz' as const, title: 'Naturhöhlengesetz', startedAt: '2026-03-01', deadline: '2026-04-01', active: false, stage: undefined, eu: null, landtagUnread: 'pending' as const, path: `/laender/${land}/entwuerfe/77` })))
    }
    const said = (query: Parameters<typeof feedRows>[2], ...lands: ('bgld' | 'stmk')[]) => {
      const { notes } = feedRows('laender', 'ok', query, unread(...lands))
      const inGaps = notes.gaps.filter((g) => g.id.split('+').includes('landtagUnread')).map((g) => g.text)
      // `/suche` shows the same rows with the same state.
      expect(notes.unreadGaps.filter((g) => g.id.split('+').includes('landtagUnread'))).toHaveLength(inGaps.length)
      return inGaps
    }

    it('says so once, and not where both are read', () => {
      expect(said({}, 'bgld', 'stmk')).toEqual(['Gerade nicht abrufbar: die Regierungsvorlagen des Burgenländischen Landtags und des Landtags Steiermark, weshalb Entwürfe aus dem Burgenland und der Steiermark schon weiter sein können, als hier steht.'])
      expect(said({})).toEqual([])
    })

    it('says under a later station that the list may be short', () => {
      expect(said({ station: 'rv' }, 'bgld', 'stmk')).toEqual(['Gerade nicht abrufbar: die Regierungsvorlagen des Burgenländischen Landtags und des Landtags Steiermark, weshalb hier Entwürfe aus dem Burgenland und der Steiermark fehlen können.'])
      expect(said({ station: 'parlament' }, 'bgld', 'stmk')).toEqual(['Gerade nicht abrufbar: die Regierungsvorlagen des Burgenländischen Landtags, weshalb hier Entwürfe aus dem Burgenland fehlen können.'])
      expect(said({ station: 'parlament' }, 'stmk')).toEqual([])
      expect(said({ station: 'bgbl' }, 'stmk')).toEqual([expect.stringContaining('weshalb hier Entwürfe aus der Steiermark fehlen können')])
    })

    it('finds nothing missing under a later station while every chosen Land\'s register is unread', () => {
      const words = (query: Parameters<typeof feedRows>[2], list = 'bgld', more: (answers: ListRowsData) => void = () => {}) => {
        const { notes, result } = feedRows(list, 'ok', query, (answers) => {
          unread('bgld')(answers)
          more(answers)
        })
        return notes.nothingRead && !result.rows.length ? notes.nothingReadDe : null
      }
      expect(words({ station: 'rv' })).toBe('Regierungsvorlagen: gerade nicht abrufbar')
      // The other Länder were asked; a search no unread draft answers is no gap; at the Begutachtung the drafts stand.
      expect(words({ station: 'rv' }, 'laender')).toBeNull()
      expect(words({ station: 'rv', q: 'Raumordnung' })).toBeNull()
      expect(words({ station: 'begutachtung' })).toBeNull()
      // One Land's drafts did not answer, the other's register did not: nothing was read of either.
      const noDrafts = (answers: ListRowsData) => {
        if (answers.laender.state !== 'ok') return
        const { sources, items } = answers.laender.value
        sources.find((s) => s.land === 'ooe')!.state = 'unavailable'
        items.splice(0, items.length, ...items.filter((d) => d.land !== 'ooe'))
      }
      expect(words({ station: 'rv' }, 'bgldOoe', noDrafts)).toBe('Regierungsvorlagen: gerade nicht abrufbar')
    })

    it('says nothing where another control leaves the drafts out', () => {
      expect(said({ q: 'Naturhöhlen' }, 'bgld')).toHaveLength(1)
      expect(said({ q: 'Raumordnung' }, 'bgld')).toEqual([])
      expect(said({ norm: 'verordnung' }, 'bgld')).toEqual([])
      expect(said({ eu: 'umsetzung' }, 'bgld')).toEqual([])
      expect(said({ begutachtung: 'ohne' }, 'bgld')).toEqual([])
    })
  })

  it('opens every sentence the page sets with a lead word with that word', () => {
    const all = Object.keys(frozen).flatMap((id) => {
      const { list, data, query } = caseOf(id)
      return feedRows(list, data, query).notes.gaps
    })
    for (const g of all) if (g.kind) expect(splitGap(g.text)?.kind).toBe(g.kind)
  })
})

/* 24.12.2026 (`closedSources.ts`): the oracle's server still answers with the
 * motions of Salzburg and Wien; here it answers as the site's does now. */
describe('a Land whose register of motions is not read', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterAll(() => vi.useRealTimers())

  const closed = (answers: ListRowsData) => {
    if (answers.landAntraege.state !== 'ok') return
    const answer = answers.landAntraege.value as LandAntraegeListResponse
    answer.joins = {}
    answer.sources = answer.sources.map((s) => (LAND_ANTRAEGE_CLOSED.includes(s.land) ? { land: s.land, state: 'notFollowed', items: [] } : s))
  }

  it('has no motion among its rows, keeps its laws, and says why once', () => {
    const { result, notes } = feedRows('sbg', 'ok', {}, closed)
    const kinds = result.rows.map((r) => r.kind)
    expect(kinds).not.toContain('landAntrag')
    expect(kinds).toContain('law')
    expect(notes.gaps.map((g) => g.text).filter((t) => t.includes('Initiativanträge'))).toEqual([
      'Nicht im Monitor: Initiativanträge im Landtag Salzburg. Ob der Monitor die Initiativanträge des Landtags Salzburg lesen darf, ist mit diesem Landtag noch nicht geklärt.',
    ])
  })

  it('leaves the other Länder\'s motions in the list of all', () => {
    const lands = feedRows('laender', 'ok', {}, closed).result.rows.flatMap((r) => (r.kind === 'landAntrag' ? [r.antrag.land] : []))
    expect(new Set(lands)).toEqual(new Set(['stmk']))
  })

  it('waits for no motion where none of the registers is read', () => {
    const waiting = (list: string) => {
      const { result } = feedRows(list, 'late', {})
      return { parts: result.latePending.includes('landAntraege'), line: draftCountLineDe(result.countInput).pending }
    }
    expect(waiting('sbg').parts).toBe(false)
    expect(waiting('sbg').line).not.toContain('Initiativanträge')
    expect(waiting('laender').parts).toBe(true)
    expect(waiting('laender').line).toContain('Die Initiativanträge der Länder werden noch geladen.')
  })
})

describe('listNotesOf — „Setzt EU-Recht um" says of how many drafts it is not known', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterAll(() => vi.useRealTimers())

  /** Every row whose title holds one of `words`, as the endpoints send a draft it is not known of: without `eu`. */
  function unknownBeing(...words: string[]) {
    return (answers: ListRowsData) => {
      for (const half of [answers.drafts, answers.ris, answers.laender]) {
        if (half.state !== 'ok') continue
        /* Two of the fixture's drafts have no mark either: given one here, so a case counts only its own. */
        for (const item of half.value.items as { title: string; eu?: unknown }[]) {
          if (item.eu === undefined) item.eu = null
          if (words.some((w) => item.title.includes(w))) delete item.eu
        }
      }
    }
  }
  const saidOf = (r: ReturnType<typeof feedRows>) => r.notes.gaps.find((g) => g.id === 'euUnknown')?.text ?? null
  const titlesOf = (r: ReturnType<typeof feedRows>) => JSON.stringify(r.result.rows)

  it('counts a Bund draft and a RIS record it is not known of, and lists neither', () => {
    const r = feedRows('bund', 'ok', { eu: 'umsetzung' }, unknownBeing('Klimaschutzgesetz', 'Gerichtsgebührenverordnung'))
    expect(saidOf(r)).toBe('Nicht in der Liste: 2 Entwürfe, bei denen kein gelesenes Dokument sagt, ob sie EU-Recht umsetzen.')
    expect(titlesOf(r)).not.toContain('Klimaschutzgesetz')
    expect(titlesOf(r)).toContain('Pflegefondsgesetz')
  })

  it('counts a Land\'s draft, in the singular for one', () => {
    const r = feedRows('laender', 'ok', { eu: 'umsetzung' }, unknownBeing('Wiener Klimagesetz'))
    expect(saidOf(r)).toBe('Nicht in der Liste: 1 Entwurf, bei dem kein gelesenes Dokument sagt, ob er EU-Recht umsetzt.')
    expect(titlesOf(r)).not.toContain('Wiener Klimagesetz')
  })

  it('says nothing of a draft that was read and is no EU matter', () => {
    expect(saidOf(feedRows('bund', 'ok', { eu: 'umsetzung' }, unknownBeing()))).toBeNull()
    expect(saidOf(feedRows('laender', 'ok', { eu: 'umsetzung' }, unknownBeing()))).toBeNull()
  })

  it('counts only what every other control leaves', () => {
    const unknown = unknownBeing('Klimaschutzgesetz', 'Gerichtsgebührenverordnung')
    const said = (query: Record<string, string>) => saidOf(feedRows('bund', 'ok', { eu: 'umsetzung', ...query }, unknown))
    expect(said({ q: 'Klimaschutz' })).toContain(': 1 Entwurf,')
    expect(said({ q: 'Pflegefonds' })).toBeNull()
    expect(said({ norm: 'verordnung' })).toContain(': 1 Entwurf,')
    expect(said({ thema: 'Verkehr', norm: 'gesetz' })).toBeNull()
    expect(saidOf(feedRows('laender', 'ok', { eu: 'umsetzung', q: 'Raumordnung' }, unknownBeing('Wiener Klimagesetz')))).toBeNull()
  })

  it('waits for a half that is on its way, so the number does not grow under the reader', () => {
    const risLate = (answers: ListRowsData) => {
      unknownBeing('Klimaschutzgesetz')(answers)
      Object.assign(answers, { ris: { state: 'loading' } })
    }
    expect(saidOf(feedRows('bund', 'ok', { eu: 'umsetzung' }, risLate))).toBeNull()
    // A half the view does not show is not waited for.
    expect(saidOf(feedRows('bund', 'ok', { eu: 'umsetzung', thema: 'ohne', norm: 'gesetz' }, risLate))).toContain(': 1 Entwurf,')
  })

  it('says nothing without the filter, and nothing where the map is missing and every row stands', () => {
    expect(saidOf(feedRows('bund', 'ok', {}, unknownBeing('Klimaschutzgesetz')))).toBeNull()
    const degraded = feedRows('bund', 'degraded', { eu: 'umsetzung' })
    expect(saidOf(degraded)).toBeNull()
    expect(degraded.notes.gaps.map((g) => g.id)).toContain('euUnavailable')
  })
})

/* 28.12.2026: the filter „Gesetzestext seit der Einbringung" went, under
 * whose values alone the list had said which decided Anträge have no
 * comparison. Every counted row carries its two lines, so the list says it
 * over the rows it shows, as `/bund` does (`afterMovingGapNotes`). */
describe('listNotesOf — a decided Antrag without its two lines is said once', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterAll(() => vi.useRealTimers())

  /** The period's Anträge as the endpoint sent them, changed before the list reads them. */
  function withAntraege(change: (answer: AntraegeResponse) => void) {
    return (answers: ListRowsData) => {
      if (answers.antraege.state === 'ok') change(answers.antraege.value as AntraegeResponse)
    }
  }
  /** 1303/A, decided and compared in the fixture, with another fact. */
  const fact1303 = (afterMoving: AntragRow['afterMoving']) =>
    withAntraege((a) => { a.items.find((r) => r.inr === 1303)!.afterMoving = afterMoving })
  const saidOf = (r: ReturnType<typeof feedRows>) => r.notes.gaps.map((g) => g.text).filter((t) => t.includes('seit der Einbringung'))

  it('says nothing where every decided Antrag in view is compared or has no later text yet', () => {
    const r = feedRows('bund', 'ok', {})
    expect(JSON.stringify(r.result.rows)).toContain('Gebührengesetz')
    expect(saidOf(r)).toEqual([])
  })

  it('counts one whose count did not come, as a source that did not answer', () => {
    const said = saidOf(feedRows('bund', 'ok', {}, fact1303(null)))
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/^Gerade nicht abrufbar: .*bei 1 beschlossenen Antrag, was seit der Einbringung am Gesetzestext geändert wurde\./)
  })

  it('counts one whose comparison was refused, by the lead word of the reason', () => {
    const refused = fact1303({ kind: 'gap', reason: gapDe('unreadable', 'der Gesetzestext des Antrags.') })
    const said = saidOf(feedRows('bund', 'ok', {}, refused))
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/^Nicht lesbar: .*bei 1 beschlossenen Antrag der Vergleich des Gesetzestexts seit der Einbringung\./)
  })

  it('says of a period that is not counted that it is not', () => {
    const said = saidOf(feedRows('bund', 'ok', {}, withAntraege((a) => { a.afterMovingMeasured = null })))
    expect(said).toHaveLength(1)
    expect(said[0]).toMatch(/^Nicht im Monitor: .*was seit der Einbringung am Gesetzestext der Anträge der XXVIII\. GP geändert wurde\./)
  })

  it('counts only the rows the view holds', () => {
    // 1303/A is no row under the Klub FPÖ, under a search for another law, or at another station.
    const views: Record<string, string>[] = [{ wer: 'klubs', eingebracht: 'FPÖ' }, { q: 'Tierschutzgesetz' }, { station: 'bgbl' }]
    for (const query of views) {
      const r = feedRows('bund', 'ok', query, fact1303(null))
      expect(JSON.stringify(r.result.rows), JSON.stringify(query)).not.toContain('Gebührengesetz')
      expect(saidOf(r), JSON.stringify(query)).toEqual([])
    }
  })

  it('says nothing where no Antrag row can stand', () => {
    expect(saidOf(feedRows('bund', 'ok', { eu: 'umsetzung' }, fact1303(null)))).toEqual([])
    expect(saidOf(feedRows('bund', 'ok', { wer: 'ministerien' }, fact1303(null)))).toEqual([])
  })
})

describe('listRowsOf — what it reads', () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })
  afterAll(() => vi.useRealTimers())

  it('counts what is on its way as on its way, never as none', () => {
    const { result } = feedRows('bund', 'late', {})
    expect(result.latePending.length).toBeGreaterThan(0)
    expect(result.countInput.ris).toBe('pending')
  })

  it('writes back what it cannot hold: no Ministerium under „Ohne Entwurf"', () => {
    const { filters } = feedRows('bund', 'ok', { begutachtung: 'ohne', ministry: 'BMF' })
    expect(filters.ministry).toBe('')
    expect(filters.weg).toEqual([])
  })

  it('is the same for the same input: no clock between the answers and the rows', () => {
    const a = feedRows('bund', 'ok', { status: 'open' }).result.rows.map(rowIdOf)
    vi.setSystemTime(new Date('2027-03-01T10:00:00+01:00'))
    const b = feedRows('bund', 'ok', { status: 'open' }).result.rows.map(rowIdOf)
    vi.setSystemTime(NOW)
    expect(b).toEqual(a)
  })
})
