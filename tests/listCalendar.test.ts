/**
 * The calendar of a list of drafts (`/kalender.ics?liste=…`, 27.12.2026):
 * the list's rows with a Frist, and never a part of them. The route runs as
 * Nitro would run it, its answers stubbed with the draft list's oracle, and
 * its events are held against the rows `listDataFor` gives the page for the
 * same address, over every address the oracle holds.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DraftSummary, LaenderResponse } from '../shared/types'
import type { DraftListRow } from '../shared/utils/draftOrder'
import { LIST_FEED_PARAM, type ListFeedListe, listFeedQuery, listFeedSourcesOf, listHoldsFristen } from '../shared/utils/draftList/listFeed'
import { listFiltersOfQuery } from '../shared/utils/draftList/pageFilters'
import type { ListRequestSet } from '../shared/utils/draftList/requests'
import { firstQueryValue } from '../shared/utils/queryParams'
import { FEED_UID_DOMAIN } from '../server/utils/feeds'
import { type ListAnswerFunctions, type ListAnswerOptions, listDataFor } from '../server/utils/lists/listData'
import { abonnentenGelten } from '../server/utils/zaehlung/abos'
import { caseOf, oracleAnswers } from './helpers/draftListFixtures'
import type { FakeEvent } from './helpers/nitroGlobals'

const SITE = 'https://example.test'
const NOW = new Date('2026-12-20T10:00:00+01:00')
const TODAY = '2026-12-20'
const GP = 'XXVIII'

const answers = vi.hoisted(() => ({ current: null as unknown }))
vi.mock('../server/utils/lists/answers', () => ({
  get LIST_ANSWERS() {
    return answers.current
  },
}))

type Handler = (event: unknown) => Promise<unknown>
async function calendarHandler(): Promise<Handler> {
  const path: string = join(import.meta.dirname, '..', 'server', 'routes', 'kalender.ics.get.ts')
  return ((await import(/* @vite-ignore */ path)) as { default: Handler }).default
}

type Query = Record<string, string | string[]>

async function calendar(query: Query, state: ListAnswerFunctions = oracleAnswers('ok')): Promise<{ body: string; event: FakeEvent }> {
  answers.current = state
  const event: FakeEvent = { __query: query as FakeEvent['__query'], __params: {}, context: {} }
  // Unfolded: a content line is one line again.
  const body = ((await (await calendarHandler())(event)) as string).replaceAll('\r\n ', '')
  return { body, event }
}

async function calendarError(query: Query, state?: ListAnswerFunctions): Promise<number> {
  try {
    await calendar(query, state)
  } catch (e) {
    return (e as { statusCode: number }).statusCode
  }
  throw new Error(`no error: ${JSON.stringify(query)}`)
}

const valuesOf = (ics: string, property: string) => [...ics.matchAll(new RegExp(`^${property}:(.*)$`, 'gm'))].map((m) => m[1]!.trim())

/** The page's rows for the same address. */
async function pageRows(liste: ListFeedListe, query: Query): Promise<DraftListRow[]> {
  const sources = listFeedSourcesOf(liste)
  const { list } = await listDataFor(listFiltersOfQuery(query, sources), sources, oracleAnswers('ok'), { budgetMs: 1_000 })
  return list.rows
}
const fristOf = (row: DraftListRow) => (row.kind === 'me' ? row.draft.deadline : row.kind === 'ris' || row.kind === 'land' ? row.item.deadline : null)

/** Every address the oracle holds for a list, answered in full. */
const ADDRESSES = Object.keys(JSON.parse(readFileSync(new URL('./fixtures/draftListOracle.json', import.meta.url), 'utf8')) as object)
  .map(caseOf)
  .filter((c) => c.data === 'ok')
  .map((c): [ListFeedListe, Query] => [c.list as ListFeedListe, c.query])
/** Whether a list's address has a subscription at all, and whether it can hold a Frist. */
function addressOf(liste: ListFeedListe, query: Query): { subscribable: boolean; holds: boolean } {
  const sources = listFeedSourcesOf(liste)
  const filters = listFiltersOfQuery(query, sources)
  return { subscribable: listFeedQuery(liste, filters, GP, TODAY) !== null, holds: listHoldsFristen(filters, sources) }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  vi.stubGlobal('defineEventHandler', <T>(x: T) => x)
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { siteUrl: SITE } }))
  vi.stubGlobal('respondWithEtag', (_event: unknown, body: string) => body)
  vi.stubGlobal('firstQueryValue', firstQueryValue)
  vi.stubGlobal('getCurrentGp', async () => GP)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the events', () => {
  it('are the list\'s rows with a Frist, at every address that can hold one', async () => {
    let compared = 0
    for (const [liste, query] of ADDRESSES) {
      const { subscribable, holds } = addressOf(liste, query)
      if (!subscribable || !holds) continue
      const rows = (await pageRows(liste, query)).filter(fristOf)
      const { body } = await calendar({ [LIST_FEED_PARAM]: liste, ...query })
      expect(new Set(valuesOf(body, 'UID')), `${liste} ${JSON.stringify(query)}`).toEqual(new Set(rows.map((r) => `${r.key}@${FEED_UID_DOMAIN}`)))
      if (rows.length) compared++
    }
    expect(compared).toBeGreaterThan(20)
  })

  it('miss no running Frist where an address has no calendar: only a draft already past its Begutachtung', async () => {
    let refused = 0
    for (const [liste, query] of ADDRESSES) {
      const { subscribable, holds } = addressOf(liste, query)
      if (!subscribable || holds) continue
      expect(await calendarError({ [LIST_FEED_PARAM]: liste, ...query }), JSON.stringify(query)).toBe(404)
      const running = (await pageRows(liste, query)).filter((r) => (fristOf(r) ?? '') >= TODAY)
      for (const r of running) expect(r.kind === 'me' && r.draft.chain?.station, `${liste} ${JSON.stringify(query)} ${r.key}`).not.toBe('begutachtung')
      refused++
    }
    expect(refused).toBeGreaterThan(5)
  })

  it('are one topic\'s, under the topic\'s name', async () => {
    const { body } = await calendar({ liste: 'bund', thema: 'Gesundheit und Ernährung' })
    expect(valuesOf(body, 'UID')).toEqual([`me-XXVIII-170@${FEED_UID_DOMAIN}`])
    expect(valuesOf(body, 'X-WR-CALNAME')).toEqual(['Begutachtungsfristen – Gesundheit und Ernährung'])
  })

  it('move with an extended Frist under the same identity', async () => {
    const ok = oracleAnswers('ok')
    const extended: ListAnswerFunctions = {
      ...ok,
      drafts: async (q) => {
        const answer = await ok.drafts(q)
        return { ...answer, items: answer.items.map((d) => (d.inr === 170 ? { ...d, deadline: '2027-02-05' } : d)) }
      },
    }
    const query = { liste: 'bund', thema: 'Gesundheit und Ernährung' }
    const before = (await calendar(query)).body
    const after = (await calendar(query, extended)).body
    expect(valuesOf(after, 'UID')).toEqual(valuesOf(before, 'UID'))
    expect(valuesOf(before, 'DTSTART;VALUE=DATE')).toEqual(['20270108'])
    expect(valuesOf(after, 'DTSTART;VALUE=DATE')).toEqual(['20270205'])
  })

  it('keep a Land\'s draft from before the span while its Frist runs, which the list leaves out', async () => {
    const ok = oracleAnswers('ok')
    /* The answer as `laenderAnswer` gives it: the draft from before the Landtag's period only to a caller that asks for every Frist. */
    const withOlder: ListAnswerFunctions = {
      ...ok,
      laender: async (q, options) => {
        const answer = await ok.laender(q)
        const one = answer.items.find((i) => i.land === 'sbg' && i.active)!
        return options?.everyFrist ? { ...answer, items: [...answer.items, { ...one, id: 'aelter', startedAt: '2018-01-10', deadline: '2027-01-29' }] } : answer
      },
    }
    const { body } = await calendar({ liste: 'sbg', status: 'open' }, withOlder)
    expect(valuesOf(body, 'UID').some((uid) => uid.includes('aelter'))).toBe(true)
  })

  it('take in an entry a Land names without a number, as the Land\'s own calendar does, and no sentence calls it missing', async () => {
    const ok = oracleAnswers('ok')
    const entry = { kind: 'gesetz' as const, title: 'Steiermärkisches Baumschutzgesetz', startedAt: '2026-12-10', deadline: '2027-01-22', active: true }
    const withEntry: ListAnswerFunctions = {
      ...ok,
      laender: async (q) => {
        const answer: LaenderResponse = await ok.laender(q)
        return { ...answer, sources: answer.sources.map((s) => (s.land === 'stmk' ? { ...s, withoutNumber: [entry] } : s)) }
      },
    }
    const { body } = await calendar({ liste: 'laender', norm: 'gesetz' }, withEntry)
    expect(valuesOf(body, 'SUMMARY').some((s) => s.includes('Steiermärkisches Baumschutzgesetz'))).toBe(true)
    expect(valuesOf(body, 'X-WR-CALDESC').join()).not.toContain('Baumschutzgesetz')
  })
})

describe('the calendar\'s name and description', () => {
  it('names whose Fristen and the filters, in the source calendars\' words', async () => {
    const nameOf = async (query: Query) => valuesOf((await calendar(query)).body, 'X-WR-CALNAME')[0]
    expect(await nameOf({ liste: 'laender' })).toBe('Begutachtungsfristen – Länder')
    expect(await nameOf({ liste: 'sbg', norm: 'verordnung' })).toBe('Begutachtungsfristen – Land Salzburg – Verordnungen')
    expect(await nameOf({ liste: 'bund', ministry: 'BMJ', status: 'open' })).toBe('Begutachtungsfristen – Stellungnahme möglich · Bundesministerium für Justiz')
  })

  it('says what a topic cannot hold, and nothing of the laws and motions it never asks for', async () => {
    const [topic] = valuesOf((await calendar({ liste: 'bund', thema: 'Verkehr' })).body, 'X-WR-CALDESC')
    expect(topic).toContain('Für einen Eintrag')
    const [laender] = valuesOf((await calendar({ liste: 'laender' })).body, 'X-WR-CALDESC')
    expect(laender).toContain('Nicht im Monitor: Gesetzesentwürfe aus Tirol')
    expect(laender).not.toContain('Initiativanträge')
  })
})

describe('what it asks', () => {
  it('asks the drafts alone', async () => {
    const asked: string[] = []
    const ok = oracleAnswers('ok')
    const recording = Object.fromEntries((Object.keys(ok) as (keyof ListRequestSet)[]).map((name) => [name, (q: Record<string, unknown>) => {
      asked.push(name)
      return (ok[name] as (q: Record<string, unknown>) => Promise<unknown>)(q)
    }])) as unknown as ListAnswerFunctions
    await calendar({ liste: 'bund', status: 'open' }, recording)
    await calendar({ liste: 'laender' }, recording)
    expect([...new Set(asked)].sort()).toEqual(['drafts', 'laender', 'ris'])
  })
})

describe('what is no calendar', () => {
  it('answers 503 where a source of its events failed: an app would delete them', async () => {
    expect(await calendarError({ liste: 'bund' }, oracleAnswers('risFailed'))).toBe(503)
    expect(await calendarError({ liste: 'laender' }, oracleAnswers('laenderFailed'))).toBe(503)
    expect(await calendarError({ liste: 'laender' }, oracleAnswers('landUnreadable'))).toBe(503)
    expect(await calendarError({ liste: 'sbg' }, oracleAnswers('landUnreadable'))).toBe(503)
    // Another Land's failure is not this list's, nor is that of the laws.
    expect((await calendar({ liste: 'ooe' }, oracleAnswers('landUnreadable'))).body).toContain('BEGIN:VEVENT')
    expect((await calendar({ liste: 'bund' }, oracleAnswers('lawsFailed'))).body).toContain('BEGIN:VEVENT')
  })

  it('answers 503 where a filter could not be applied: an app would take in every other draft', async () => {
    const degraded = oracleAnswers('degraded')
    expect(await calendarError({ liste: 'bund', thema: 'Verkehr' }, degraded)).toBe(503)
    expect(await calendarError({ liste: 'bund', eu: 'umsetzung' }, degraded)).toBe(503)
    expect(await calendarError({ liste: 'laender', eu: 'umsetzung' }, degraded)).toBe(503)
    expect(await calendarError({ liste: 'bund', station: 'begutachtung' }, degraded)).toBe(503)
    // Without such a filter the same answers are whole.
    expect((await calendar({ liste: 'bund' }, degraded)).body).toContain('BEGIN:VEVENT')
  })

  it('answers 503 where the period before could not be read for running drafts', async () => {
    const ok = oracleAnswers('ok')
    const orThrow = (name: 'drafts' | 'ris'): ListAnswerFunctions => ({
      ...ok,
      [name]: (q: Record<string, unknown>, options?: ListAnswerOptions) => (options?.everyFrist ? Promise.reject(new Error('upstream')) : ok[name](q)),
    })
    expect(await calendarError({ liste: 'bund' }, orThrow('drafts'))).toBe(503)
    expect(await calendarError({ liste: 'bund' }, orThrow('ris'))).toBe(503)
  })

  it('does not wait for RIS under a topic, which no RIS record carries', async () => {
    const { body } = await calendar({ liste: 'bund', thema: 'Gesundheit und Ernährung' }, oracleAnswers('risFailed'))
    expect(valuesOf(body, 'UID')).toEqual([`me-XXVIII-170@${FEED_UID_DOMAIN}`])
  })

  it('answers 503 under a topic where a running draft\'s record did not read', async () => {
    const ok = oracleAnswers('ok')
    const unread = (over: Partial<DraftSummary>): ListAnswerFunctions => ({
      ...ok,
      drafts: async (q) => {
        const answer = await ok.drafts(q)
        return { ...answer, items: answer.items.map((d) => (d.inr === 170 ? { ...d, topics: undefined, chain: undefined, ...over } : d)) }
      },
    })
    const query = { liste: 'bund', thema: 'Verkehr' }
    expect(await calendarError(query, unread({}))).toBe(503)
    // Without a topic it stands as any other.
    expect((await calendar({ liste: 'bund' }, unread({}))).body).toContain(`me-XXVIII-170@${FEED_UID_DOMAIN}`)
    // Newer than the map, so in no calendar yet; past its Frist; read, but in a shape nobody knows.
    for (const over of [{ arrivedAt: '2026-12-19' }, { active: false, deadline: '2026-12-10' }, { chain: { station: 'begutachtung', rvCitation: null, rvDate: null, bgblNumber: null, filingOpen: false } }] as Partial<DraftSummary>[]) {
      expect(valuesOf((await calendar(query, unread(over))).body, 'X-WR-CALDESC').join(), JSON.stringify(over)).toContain('Gerade nicht abrufbar: das Thema')
    }
  })

  it('answers as the feed does for an address that is none', async () => {
    for (const q of [{ liste: 'bund', quelle: 'sbg' }, { liste: 'bund', ressort: 'BMJ' }, { liste: 'eu' }, { liste: '' }, { liste: 'bund', gp: 'XXVII' }, { liste: 'sbg', landtag: 'sbg-16' }] as Record<string, string>[]) {
      expect(await calendarError(q), JSON.stringify(q)).toBe(404)
    }
    expect(await calendarError({ liste: 'bund', q: 'x'.repeat(1001) })).toBe(400)
  })
})

describe('the count', () => {
  it('counts the fetch under its list, without its filters and without subscriber counts', async () => {
    const { event } = await calendar({ liste: 'bund', thema: 'Verkehr' })
    expect(event.context?.zaehlAbo).toBe('kalender:liste/bund')
    // `/datenschutz#zaehlung` names the filter values of feeds alone.
    expect(event.context?.zaehlFilter).toBeUndefined()
    expect(abonnentenGelten('kalender:liste/bund')).toBe(false)
    expect(abonnentenGelten('kalender:bund')).toBe(true)
  })
})
