/**
 * What the lists say while the register of a Landtag is not read
 * (27.12.2026): the rows it could place carry it (`bgldListUnread`,
 * `stmkListUnread`), the list says it once (`landtagUnreadDe`). That a
 * reader asks its register so: `bgldReader.test.ts` for Burgenland, here for
 * Steiermark, its caches answered by name and nothing fetched.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { LandConsultation, LandStage } from '../shared/types'
import { isLandWayUnread, landtagUnreadDe } from '../shared/utils/landtagUnread'
import { bgldListUnread } from '../server/utils/laender/bgldLandtag'
import { STMK_PERIODS } from '../server/utils/laender/steiermark'
import { parseStmkVorlage, stmkEntwurfKey, stmkListUnread } from '../server/utils/laender/stmkLandtag'

const draft = (over: Partial<LandConsultation> = {}): LandConsultation => ({
  id: 'bgld-1', land: 'bgld', kind: 'gesetz', title: 'Gesetz, mit dem das Burgenländische Jagdgesetz geändert wird',
  startedAt: null, deadline: '2026-05-01', url: 'https://www.example.invalid/1', documents: [], active: false, ...over,
})
const stage = (over: Partial<LandStage> = {}): LandStage => ({ station: 'bgbl', label: 'Kundgemacht', detail: 'LGBl. Nr. 1/2026', date: '2026-06-01', ...over })
const flags = (rows: readonly LandConsultation[]) => rows.map((d) => d.landtagUnread ?? null)

describe('the rows a register could place', () => {
  it('Burgenland: a closed Gesetzesentwurf without the Land\'s own line, from the years the register is read of', () => {
    expect(flags(bgldListUnread([
      draft(),
      draft({ active: true }),
      draft({ kind: 'verordnung' }),
      draft({ stage: stage() }),
      draft({ stage: 'unknown' }),
      draft({ deadline: '2019-05-01' }),
    ], 'pending'))).toEqual(['pending', null, null, null, null, null])
  })

  it('Steiermark: a closed Gesetzesentwurf without a station, never over the title search\'s find', () => {
    const stmk = (over: Partial<LandConsultation> = {}) => draft({ id: 'stmk-1', land: 'stmk', ...over })
    expect(flags(stmkListUnread([
      stmk(),
      stmk({ active: true }),
      stmk({ kind: 'verordnung' }),
      stmk({ stage: stage({ via: 'suche' }) }),
      stmk({ stage: 'unknown' }),
    ], 'unavailable'))).toEqual(['unavailable', null, null, null, null])
  })

  it('counts a find of the title search that its text refuted later, and none that stands', () => {
    // Burgenland's register is held over the title search's find, so the row carries the mark beside it.
    const [found] = bgldListUnread([draft({ stage: stage({ via: 'suche' }) })], 'pending')
    expect(isLandWayUnread(found!)).toBe(false)
    expect(isLandWayUnread({ ...found!, stage: undefined })).toBe(true)
  })
})

describe('the list\'s sentence', () => {
  const bgld = draft({ landtagUnread: 'pending' })
  const stmk = draft({ id: 'stmk-1', land: 'stmk', landtagUnread: 'unavailable' })

  it('is none where every register was read, whatever was found', () => {
    expect(landtagUnreadDe([draft(), draft({ stage: stage() }), draft({ stage: null })])).toBeNull()
  })

  it('names each Landtag once, however many drafts', () => {
    expect(landtagUnreadDe([bgld, bgld])).toBe('die Regierungsvorlagen des Burgenländischen Landtags, weshalb Entwürfe aus dem Burgenland schon weiter sein können, als hier steht.')
    expect(landtagUnreadDe([stmk])).toBe('die Regierungsvorlagen des Landtags Steiermark, weshalb Entwürfe aus der Steiermark schon weiter sein können, als hier steht.')
    expect(landtagUnreadDe([stmk, bgld])).toBe('die Regierungsvorlagen des Burgenländischen Landtags und des Landtags Steiermark, weshalb Entwürfe aus dem Burgenland und der Steiermark schon weiter sein können, als hier steht.')
  })

  it('says under a later station that drafts may be missing, and only of a register that gives that station', () => {
    expect(landtagUnreadDe([bgld, stmk], ['begutachtung'])).toContain('schon weiter sein können, als hier steht.')
    expect(landtagUnreadDe([bgld, stmk], ['rv'])).toBe('die Regierungsvorlagen des Burgenländischen Landtags und des Landtags Steiermark, weshalb hier Entwürfe aus dem Burgenland und der Steiermark fehlen können.')
    expect(landtagUnreadDe([bgld, stmk], ['parlament'])).toBe('die Regierungsvorlagen des Burgenländischen Landtags, weshalb hier Entwürfe aus dem Burgenland fehlen können.')
    expect(landtagUnreadDe([stmk], ['parlament'])).toBeNull()
    expect(landtagUnreadDe([stmk], ['bgbl'])).toBe('die Regierungsvorlagen des Landtags Steiermark, weshalb hier Entwürfe aus der Steiermark fehlen können.')
  })
})

/* ------------------------------------------------------------------ *
 * Steiermark's reader
 * ------------------------------------------------------------------ */

const json = (name: string): unknown => JSON.parse(readFileSync(new URL(`./fixtures/laender/${name}`, import.meta.url), 'utf8'))
const REF = '41497f29-6621-46c1-a75c-43ca65dfcc56'
const DETAIL = json('steiermark-api-41497f29-2026-12-16.json')
const VORLAGE = parseStmkVorlage(json('steiermark-api-vorlage-e2df5292-2026-12-16.json'), 'e2df5292-7cf4-4f06-8c0c-a159fcd3126b', STMK_PERIODS[0]!)
const SEARCH = [{ ...(json('steiermark-api-suche-2026-12-07.json') as object[])[0], uuid: REF }]

/** The running list is kept on disk (`keepStmkRunning`): never in this checkout's own data. */
const stateDir = mkdtempSync(join(tmpdir(), 'stmk-unread-'))
vi.stubEnv('BM_STATE_DIR', stateDir)
afterAll(() => rmSync(stateDir, { recursive: true, force: true }))
/** What each of Steiermark's caches gives; the index, null where it was never read, and its first reading are the test's. */
const landtagIndex = vi.fn<() => unknown>()
const firstReading = vi.fn<() => Promise<unknown>>()
const ANSWERS: Record<string, () => Promise<unknown>> = {
  'land-stmk-search': async () => SEARCH,
  'land-stmk-listed-detail': async () => DETAIL,
  'land-stmk-past-period': async () => [],
  'land-stmk-landtag-index-3': async () => ({ value: landtagIndex(), complete: true }),
  'land-stmk-landtag-reading': () => firstReading(),
}
vi.stubGlobal('defineCachedFunction', <A extends unknown[], T>(fn: (...args: A) => Promise<T>, opts: { name: string }) =>
  (...args: A): Promise<T> => (ANSWERS[opts.name] ? ANSWERS[opts.name]!() as Promise<T> : fn(...args)))
vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('nothing is fetched here') }))
vi.mock('../server/utils/laender/lgblIndex', () => ({ fetchLgblIndex: async () => [], fetchDraftLgblIndex: async () => [], lgblRecord: vi.fn() }))
vi.mock('../server/utils/laender/texts/kundmachung', () => ({ RESOLVED: {}, resolveKundmachung: vi.fn() }))
const { readLaenderInWindow } = await import('../server/utils/laender/sources')

describe('Steiermark\'s list', () => {
  beforeEach(() => {
    landtagIndex.mockReset()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  const row = async () => {
    const { items, sources } = await readLaenderInWindow({ from: '2024-01-01', to: null }, 'all', ['stmk'])
    // The Land is read all the same: Uptime and the lists ask its state for its drafts.
    expect(sources).toEqual([expect.objectContaining({ land: 'stmk', state: 'ok' })])
    expect(sources[0]).not.toHaveProperty('unreadEntries')
    expect(items).toHaveLength(1)
    return items[0]!
  }

  it('says of a closed draft that the index is still being read in, or that its read failed', async () => {
    landtagIndex.mockReturnValue(null)
    firstReading.mockReturnValue(new Promise(() => {}))
    expect(await row()).toMatchObject({ landtagUnread: 'pending' })
    firstReading.mockRejectedValue(new Error('PALLAST antwortet nicht'))
    expect(await row()).toMatchObject({ landtagUnread: 'unavailable' })
  })

  it('says nothing once it is read, whether it found the Vorlage or none', async () => {
    landtagIndex.mockReturnValue({ entwuerfe: [], vorlagen: [], laws: {}, finds: {} })
    const none = await row()
    expect(none.stage).toBeUndefined()
    expect(none).not.toHaveProperty('landtagUnread')
    landtagIndex.mockReturnValue({ entwuerfe: [], vorlagen: [], laws: {}, finds: { [stmkEntwurfKey({ period: '', ref: REF })]: { state: 'gefunden', vorlage: VORLAGE, check: 'gleich', route: 'beide' } } })
    const found = await row()
    expect(found.stage).toMatchObject({ station: 'rv', joined: true })
    expect(found).not.toHaveProperty('landtagUnread')
  })
})
