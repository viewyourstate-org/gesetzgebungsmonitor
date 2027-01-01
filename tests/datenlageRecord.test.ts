/**
 * The count of the monitor's own lists (`scripts/lib/datenlageCount.ts`),
 * its record (`shared/data/datenlage.json`) and the states kept by hand
 * (`shared/utils/datenlage.ts`), held against each other.
 *
 * THE FIGURES BELOW PIN THE RECORD OF 01.01.2027. A record regenerated
 * (`pnpm corpus:datenlage`) moves them on purpose: each moved number is
 * read against the answers and written here, never bent to pass. A rule of
 * the last block that fails on a new record says a state kept by hand no
 * longer holds: the state is checked against the source, and changed or
 * kept with a reason, not the rule. A missing station proves no gap: a draft
 * may not have gone on.
 */
import { describe, expect, it } from 'vitest'
import type { DatenlageKindCount, DatenlageLandCount, DatenlageRecord, LandCode, LandSourceState, LandStage } from '../shared/types'
import { countLands, datenlageCount, dedupeRows, formatDatenlageRecord, fristStateOf, groupCount, hasDraftTgu, sortedKeys, unreadRows, type DatenlageAnswer, type DatenlageRow } from '../scripts/lib/datenlageCount'
import record from '../shared/data/datenlage.json'
import { DATENLAGE_SOURCES } from '../shared/utils/datenlage'
import { datenlageCellMark } from '../shared/utils/datenlageCell'
import { LAND_CODES } from '../shared/utils/laender'

const r = record as DatenlageRecord

/* ------------------------------------------------------------------ */
/* Fixture rows: no title of a real draft                              */
/* ------------------------------------------------------------------ */

function row(over: Partial<DatenlageRow> & Pick<DatenlageRow, 'id' | 'land'>): DatenlageRow {
  return { kind: 'gesetz', startedAt: null, deadline: null, active: false, documents: [], ...over }
}
const found = (over: Partial<LandStage> = {}): LandStage => ({ station: 'bgbl', label: 'kundgemacht', detail: null, date: null, ...over })
/** An answer whose Länder all read, but those named; `gp` where it is a period's and not the running list's. */
const answer = (query: string, items: DatenlageRow[], states: Partial<Record<LandCode, Partial<LandSourceState>>> = {}, gp?: string): DatenlageAnswer => ({
  query,
  response: { items, sources: LAND_CODES.map((land) => ({ land, state: 'ok', listUrl: '', ...states[land] })), ...(gp ? { gp } : {}) },
})

describe('the count of the lists', () => {
  it('keeps one row per Land and id, and of two copies the one that carries `stage`', () => {
    const running = row({ id: 'x-1', land: 'ooe', active: true })
    const period = row({ id: 'x-1', land: 'ooe', active: true, stage: null })
    const other = row({ id: 'x-1', land: 'sbg' })
    const rows = dedupeRows([answer('running', [running, other]), answer('gp', [period])])
    expect(rows).toHaveLength(2)
    expect(rows.find((r) => r.land === 'ooe')).toBe(period)
    // The first copy stays where neither or both carry `stage`.
    const first = row({ id: 'y', land: 'w', stage: null })
    expect(dedupeRows([answer('a', [first]), answer('b', [row({ id: 'y', land: 'w', stage: found() })])])[0]).toBe(first)
  })

  it('counts no Land an answer could not read: no zero, no counts', () => {
    const rec = datenlageCount([answer('a', [row({ id: 's', land: 'stmk' })]), answer('b', [], { stmk: { state: 'unavailable' } })], { date: '2026-12-03', gps: ['XXVIII'] })
    expect(rec.lands.stmk).toEqual({ read: false })
    expect(rec.lands.bgld).toMatchObject({ read: true, rows: 0 })
    expect(rec.answers).toEqual([{ query: 'a', rows: 1 }, { query: 'b', rows: 0 }])
  })

  /* The running list calls Tirol `outOfScope`, since only its Gesetzesentwürfe
   * could run and they are not read; Kärnten is so in every list. */
  it('counts a Land read for its Verordnungsentwürfe alone, and says that its Gesetzesentwürfe are not read', () => {
    const verordnung = row({ id: 't-v1', land: 't', kind: 'verordnung', fristUnknown: 'notPublished' })
    const closed = { state: 'outOfScope' } as const
    const count = (...answers: DatenlageAnswer[]) => datenlageCount(answers, { date: '2026-12-31', gps: ['XXVIII'] }).lands
    const lands = count(answer('running', [], { t: closed, ktn: closed }), answer('gp', [verordnung], { ktn: closed }, 'XXVIII'))
    expect(lands.t).toMatchObject({ read: true, rows: 1, gesetz: { read: false }, verordnung: { read: true, rows: 1 } })
    expect(lands.ktn).toEqual({ read: false })
    // A period's list holds the Verordnungsentwürfe: one that leaves Tirol out, for whatever reason, leaves them out.
    expect(count(answer('running', [], { t: closed }), answer('gp', [], { t: closed }, 'XXVIII')).t).toEqual({ read: false })
    expect(count(answer('gp', [verordnung], { t: { state: 'unavailable' } }, 'XXVIII')).t).toEqual({ read: false })
  })

  it('counts no Land that came without its archive', () => {
    const archive = { title: 'Archiv der Verordnungsentwürfe', url: '', state: 'unavailable', archiveOf: 'verordnung' } as const
    const gp = answer('gp', [row({ id: 'o', land: 'ooe' })], { ooe: { unreadEntries: [archive] } }, 'XXVIII')
    expect(datenlageCount([gp], { date: '2026-12-31', gps: ['XXVIII'] }).lands.ooe).toEqual({ read: false })
  })

  /* The source says „ok" for its list: what is missing is the register that
   * moves the rows on, minutes after a restart. */
  it('counts no Land whose rows wait for the register of its Landtag or for its Landesgesetzblatt', () => {
    const count = (over: Partial<DatenlageRow>) => datenlageCount([answer('gp', [row({ id: 's', land: 'stmk', ...over }), row({ id: 'o', land: 'ooe' })], {}, 'XXVIII')], { date: '2027-01-01', gps: ['XXVIII'] }).lands
    for (const waiting of [{ landtagUnread: 'pending' }, { landtagUnread: 'unavailable' }, { lgblSearch: 'nicht-abrufbar' }] as const) {
      expect(count(waiting).stmk).toEqual({ read: false })
      expect(count(waiting).ooe).toMatchObject({ read: true, rows: 1 })
    }
    expect(count({ lgblSearch: 'nicht-gefunden' }).stmk).toMatchObject({ read: true, rows: 1 })
  })

  it('names the rows whose own record was not read, and counts their Land', () => {
    const rows = [row({ id: '1', land: 'ooe', stage: 'unknown' }), row({ id: '2', land: 'ooe', stage: 'unknown', stageGap: 'noLaw' }), row({ id: '3', land: 'ooe', stage: null })]
    expect(unreadRows(rows).map((r) => r.id)).toEqual(['1'])
    expect(datenlageCount([answer('gp', rows, {}, 'XXVIII')], { date: '2027-01-01', gps: ['XXVIII'] }).lands.ooe).toMatchObject({ read: true, rows: 3 })
  })

  it('splits open, closed and neither as the list does', () => {
    expect(fristStateOf({ active: true })).toBe('open')
    expect(fristStateOf({ active: false })).toBe('closed')
    expect(fristStateOf({ active: false, fristUnknown: 'notPublished' })).toBe('fristUnknown')
    const lands = countLands([row({ id: '1', land: 'ooe', kind: 'verordnung', fristUnknown: 'notPublished' }), row({ id: '2', land: 'ooe', active: true })], new Set())
    const ooe = lands.ooe as DatenlageLandCount
    expect([ooe.verordnung.fristUnknown.rows, ooe.verordnung.closed.rows, ooe.gesetz]).toMatchObject([1, 0, { read: true, open: { rows: 1 } }])
  })

  it('counts the Frist: a start, an end, an end reckoned from a letter, and the oldest of each', () => {
    const g = groupCount([
      row({ id: '1', land: 'ktn', startedAt: '2024-01-02', deadline: '2024-02-01', deadlineFrom: { letterDate: '2024-01-02', weeks: 4 } }),
      row({ id: '2', land: 'ktn', deadline: '2023-05-01' }),
      row({ id: '3', land: 'ktn' }),
    ])
    expect(g.frist).toEqual({ startedAt: 1, deadline: 2, deadlineFrom: 1 })
    expect(g.oldest).toEqual({ startedAt: '2024-01-02', deadline: '2023-05-01' })
    expect(groupCount([]).oldest).toEqual({ startedAt: null, deadline: null })
  })

  it('counts the Kundmachung: found, by the monitor\'s search, with a second candidate, from the Land\'s record, and why a search left none', () => {
    const g = groupCount([
      row({ id: '1', land: 'sbg', stage: found({ via: 'suche', unique: false }) }),
      row({ id: '2', land: 'sbg', stage: found({ via: 'suche', unique: true }) }),
      row({ id: '3', land: 'sbg', stage: found({ via: 'suche' }) }),
      row({ id: '4', land: 'ooe', stage: found() }),
      row({ id: '5', land: 'sbg', lgblSearch: 'nicht-gefunden' }),
      row({ id: '6', land: 'sbg', lgblSearch: 'widerlegt' }),
      row({ id: '7', land: 'ooe', stage: { ...found(), station: 'rv' } }),
    ])
    expect(g.kundmachung).toEqual({ found: 4, bySearch: 3, notUnique: 1, byLand: 1, lgblSearch: { 'nicht-gefunden': 1, widerlegt: 1 } })
  })

  it('counts the furthest station, and how many are the monitor\'s join or search', () => {
    const g = groupCount([
      row({ id: '1', land: 'ktn', stage: { ...found(), station: 'rv', joined: true } }),
      row({ id: '2', land: 'ktn', stage: { ...found(), station: 'parlament', joined: true } }),
      row({ id: '3', land: 'ktn', stage: found({ via: 'suche' }) }),
      row({ id: '4', land: 'ooe', stage: null }),
      row({ id: '5', land: 'ooe', stage: 'unknown' }),
      row({ id: '6', land: 'bgld' }),
    ])
    expect(g.stations).toEqual({
      notFollowed: 1,
      none: 1,
      unknown: 1,
      rv: { rows: 1, joined: 1, bySearch: 0 },
      parlament: { rows: 1, joined: 1, bySearch: 0 },
      bgbl: { rows: 1, joined: 0, bySearch: 1 },
    })
  })

  it('takes a Textgegenüberstellung as the Land\'s page does, never the Regierungsvorlage\'s', () => {
    expect(hasDraftTgu({ documents: [{ title: 'Textgegenüberstellung' }] })).toBe(true)
    expect(hasDraftTgu({ documents: [{ title: 'TGÜ zum Entwurf' }] })).toBe(true)
    expect(hasDraftTgu({ documents: [{ title: 'Regierungsvorlage Textgegenüberstellung' }] })).toBe(false)
    expect(hasDraftTgu({ documents: [{ title: 'Entwurf' }, { title: 'Erläuterungen' }] })).toBe(false)
    const g = groupCount([row({ id: '1', land: 'vbg', documents: [{ title: 'Textgegenüberstellung' }] }), row({ id: '2', land: 'vbg', documents: [{ title: 'Entwurf' }] }), row({ id: '3', land: 'vbg' })])
    expect(g.tgu).toEqual({ withDocuments: 2, withTgu: 1 })
  })

  it('writes the record with sorted keys, two spaces and a trailing newline', () => {
    expect(JSON.stringify(sortedKeys({ b: 1, a: { d: [{ z: 1, y: 2 }], c: 2 } }))).toBe('{"a":{"c":2,"d":[{"y":2,"z":1}]},"b":1}')
    const text = formatDatenlageRecord(r)
    expect(text.endsWith('}\n')).toBe(true)
    expect(text).toContain('\n  "answers"')
  })
})

/* ------------------------------------------------------------------ */
/* The committed record                                                */
/* ------------------------------------------------------------------ */

const land = (code: LandCode): DatenlageLandCount => {
  const c = r.lands[code]
  if (!c.read) throw new Error(`${code} is not read in the record`)
  return c
}
/** The kinds the monitor reads of a Land: both, or the Verordnungsentwürfe alone (Tirol). */
const kinds = (c: DatenlageLandCount) => [c.gesetz, c.verordnung].filter((k): k is DatenlageKindCount => k.read)
const gesetz = (code: LandCode): DatenlageKindCount => {
  const k = land(code).gesetz
  if (!k.read) throw new Error(`${code}: its Gesetzesentwürfe are not read in the record`)
  return k
}
const sumOf = (code: LandCode, state: 'open' | 'closed', pick: (g: DatenlageKindCount['closed']) => number) => kinds(land(code)).reduce((s, k) => s + pick(k[state]), 0)
const closedSum = (code: LandCode, pick: (g: DatenlageKindCount['closed']) => number) => sumOf(code, 'closed', pick)
const openSum = (code: LandCode, pick: (g: DatenlageKindCount['open']) => number) => sumOf(code, 'open', pick)

describe('the record of 01.01.2027', () => {
  it('has its shape: a day not in the future, the periods, every answer, every Land', () => {
    expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(r.gps.length).toBeGreaterThan(0)
    expect(r.answers.length).toBe(r.gps.length + 1)
    expect(Object.keys(r.lands).sort()).toEqual([...LAND_CODES].sort())
    for (const code of LAND_CODES) {
      const c = r.lands[code]
      if (!c.read) {
        expect(Object.keys(c), code).toEqual(['read'])
        continue
      }
      expect(kinds(c).reduce((s, k) => s + k.rows, 0), code).toBe(c.rows)
      for (const kind of kinds(c)) expect(kind.open.rows + kind.closed.rows + kind.fristUnknown.rows, code).toBe(kind.rows)
    }
    expect(LAND_CODES.reduce((s, code) => s + (r.lands[code].read ? (r.lands[code] as DatenlageLandCount).rows : 0), 0)).toBe(r.rows)
  })

  it('is the file as the script writes it', async () => {
    const { readFile } = await import('node:fs/promises')
    expect(await readFile(new URL('../shared/data/datenlage.json', import.meta.url), 'utf8')).toBe(formatDatenlageRecord(r))
  })

  it('holds the figures recounted from the four answers', () => {
    expect(r.date).toBe('2027-01-01')
    expect(r.gps).toEqual(['XXVI', 'XXVII', 'XXVIII'])
    expect(r.rows).toBe(1823)
    // Kärnten is not read since 24.12.2026, Tirol for its Verordnungsentwürfe alone since 26.12.2026.
    expect(r.lands.ktn).toEqual({ read: false })
    expect(land('t').gesetz).toEqual({ read: false })
    const perLand = { bgld: 587, noe: 4, ooe: 229, sbg: 774, stmk: 177, t: 15, vbg: 31, w: 6 }
    for (const [code, rows] of Object.entries(perLand)) expect(land(code as LandCode).rows, code).toBe(rows)

    // Salzburg: the end of the Frist on open rows only.
    expect(closedSum('sbg', (g) => g.rows)).toBe(771)
    expect(closedSum('sbg', (g) => g.frist.deadline)).toBe(0)
    expect(openSum('sbg', (g) => g.rows)).toBe(3)
    expect(openSum('sbg', (g) => g.frist.deadline)).toBe(3)

    // The Kundmachung. Burgenland's archive names it for most (read since 26.12.2026), the search finds 37 of the other 48.
    expect([closedSum('bgld', (g) => g.rows), closedSum('bgld', (g) => g.kundmachung.found)]).toEqual([585, 574])
    expect([closedSum('bgld', (g) => g.kundmachung.byLand), closedSum('bgld', (g) => g.kundmachung.bySearch), closedSum('bgld', (g) => g.kundmachung.notUnique)]).toEqual([537, 37, 4])
    expect([closedSum('sbg', (g) => g.kundmachung.found), closedSum('sbg', (g) => g.kundmachung.bySearch), closedSum('sbg', (g) => g.kundmachung.notUnique)]).toEqual([738, 738, 283])
    // Oberösterreich: the Landtag names it for Gesetze, the search finds it for Verordnungen (their archive is read since 26.12.2026).
    const ooe = land('ooe').verordnung.closed
    expect([gesetz('ooe').closed.kundmachung.byLand, gesetz('ooe').closed.kundmachung.bySearch]).toEqual([84, 0])
    expect([ooe.rows, ooe.kundmachung.byLand, ooe.kundmachung.bySearch]).toEqual([132, 0, 103])
    const t = land('t').verordnung
    expect([t.rows, t.fristUnknown.rows, t.fristUnknown.kundmachung.found]).toEqual([15, 15, 3])
    expect([closedSum('w', (g) => g.rows), closedSum('w', (g) => g.kundmachung.found)]).toEqual([5, 0])

    // Steiermark's closed drafts by furthest station: the Vorlage the monitor found where no Kundmachung was (`stmkListStages`).
    const stmk = gesetz('stmk').closed.stations
    expect([stmk.bgbl.rows, stmk.rv.rows, stmk.rv.joined, stmk.notFollowed]).toEqual([152, 9, 9, 14])

    // Vorarlberg: read from its page per Gesetzesvorhaben since 26.12.2026, each with its Textgegenüberstellung.
    const vbg = gesetz('vbg')
    expect([vbg.open.rows, vbg.closed.rows, vbg.open.tgu.withTgu + vbg.closed.tgu.withTgu]).toEqual([2, 29, 31])
    const s = vbg.closed.stations
    expect([s.bgbl.rows, s.parlament.rows, s.rv.rows, s.none]).toEqual([17, 6, 2, 4])
  })
})

/* ------------------------------------------------------------------ */
/* The hand-kept states against the record                             */
/* ------------------------------------------------------------------ */

const LANDS = DATENLAGE_SOURCES.filter((s): s is typeof s & { key: LandCode } => (LAND_CODES as readonly string[]).includes(s.key))
/** The Länder the record could read, with their counts; an unread Land is skipped by every rule. */
const readLands = LANDS.flatMap((source) => (r.lands[source.key].read ? [{ source, c: r.lands[source.key] as DatenlageLandCount }] : []))
const groups = (c: DatenlageLandCount) => kinds(c).flatMap((k) => [k.open, k.closed, k.fristUnknown])

/* „Abstimmung" (05.12.2026) has no rule here: the lists carry no vote, so no count of
 * them can decide its cells. They rest on the readers' caches and the memos named beside
 * them (`LAND_VOTE` in `shared/utils/datenlage.ts`). */
describe('the states kept by hand, against the record', () => {
  it('reads at least one Land, so no rule passes by silence', () => {
    expect(readLands.length).toBeGreaterThan(0)
  })

  /* A list count sees what the monitor's list holds, not what the Land's
   * site holds beyond it: „no closed row" is what a Land without an archive
   * leaves, but also what a reader that stopped at the running page would. */
  it('Archive „nicht veröffentlicht": the lists hold no closed draft', () => {
    for (const { source, c } of readLands.filter(({ source }) => datenlageCellMark(source.cells.archive) === 'none')) {
      expect(kinds(c).reduce((s, k) => s + k.closed.rows, 0), source.key).toBe(0)
    }
  })

  /* Closed rows prove an archive is read; they cannot show how far back it
   * reaches or whether it is complete. */
  it('Archive „veröffentlicht": the lists hold closed drafts', () => {
    for (const { source, c } of readLands.filter(({ source }) => datenlageCellMark(source.cells.archive) === 'published')) {
      expect(kinds(c).reduce((s, k) => s + k.closed.rows, 0), source.key).toBeGreaterThan(0)
    }
  })

  /* No start on any row shows the monitor's reading has none; whether the
   * Land prints one where the reader does not look, a count cannot tell.
   * „Beginn nicht genannt" until the cell's two texts became one (03.12.2026). */
  it('Frist „ohne Beginn": no row has a start', () => {
    const noStart = readLands.filter(({ source }) => source.cells.frist.text === 'ohne Beginn')
    expect(noStart.map(({ source }) => source.key)).toEqual(['bgld', 'noe', 'vbg'])
    for (const { source, c } of noStart) {
      expect(groups(c).reduce((s, g) => s + g.frist.startedAt, 0), source.key).toBe(0)
    }
  })

  /* Every row with both dates shows the list carries them; it cannot show
   * the Land's dates are right. */
  it('Frist „veröffentlicht": every row has a start and an end', () => {
    for (const { source, c } of readLands.filter(({ source }) => datenlageCellMark(source.cells.frist) === 'published')) {
      for (const g of groups(c)) {
        expect(g.frist.startedAt, `${source.key} start`).toBe(g.rows)
        expect(g.frist.deadline, `${source.key} end`).toBe(g.rows)
      }
    }
  })

  /* „Derived" (`inferred` until 04.12.2026) says the Land names none: every find is then the monitor's
   * search. A count cannot show the Land names none where its list is not
   * read, only that the monitor took none from the Land. */
  it('Kundmachung „nicht veröffentlicht, vom Monitor selbst zugeordnet": every find is the monitor\'s search', () => {
    for (const { source, c } of readLands.filter(({ source }) => datenlageCellMark(source.cells.kundmachung) === 'derived')) {
      const all = groups(c)
      expect(all.reduce((s, g) => s + g.kundmachung.bySearch, 0), source.key).toBe(all.reduce((s, g) => s + g.kundmachung.found, 0))
    }
  })

  /* Verordnung rows show the Land publishes some and the monitor reads
   * them; not that it publishes all. */
  it('Verordnungsentwürfe „veröffentlicht": the lists hold Verordnungsentwürfe', () => {
    for (const { source, c } of readLands.filter(({ source }) => datenlageCellMark(source.cells.verordnungen) === 'published')) {
      expect(c.verordnung.rows, source.key).toBeGreaterThan(0)
    }
  })

  /* Burgenland's Textgegenüberstellungen, read by hand (datenlage-pruefung.md,
   * 14.11.2026): 6 among 241 Gesetzesentwürfe of three periods, 71 + 130 +
   * 40. The record holds the same lists and must give the same, and the one
   * draft filed since, which carries none. */
  it('Burgenland\'s Textgegenüberstellung: the Gesetzesentwürfe and those with one are the memo\'s', () => {
    if (!r.lands.bgld.read) return
    const g = gesetz('bgld')
    expect(g.rows).toBe(71 + 130 + 40 + 1)
    expect([g.open, g.closed, g.fristUnknown].reduce((s, x) => s + x.tgu.withTgu, 0)).toBe(6)
  })

  /* The end of the Frist a Land drops: the field stands on every open row
   * and on not every closed one. The count shows the list
   * drops it; that the Land drops it, and not the monitor's reading of the
   * archive, rests on the reader's source (the archive page carries no
   * such field). Salzburg drops it on every closed row; Kärnten keeps it
   * in its archive of 2021 („Begutachtungsfrist: 16.12.2021", read since
   * 14.12.2026), which the cell names. */
  it('the dropped Frist: the end of the Frist stands on every open row and not on every closed one', () => {
    const cases: [LandCode, ('gesetz' | 'verordnung')[]][] = [['ktn', ['gesetz']], ['sbg', ['gesetz', 'verordnung']]]
    for (const [code, ks] of cases) {
      if (!r.lands[code].read) continue
      for (const kind of ks) {
        const c = kind === 'gesetz' ? gesetz(code) : land(code).verordnung
        expect(c.open.frist.deadline, `${code} ${kind} open`).toBe(c.open.rows)
        if (code === 'sbg') expect(c.closed.frist.deadline, `${code} ${kind} closed`).toBe(0)
      }
    }
    // Kärnten: the end on some closed rows, the oldest from the archive of 2021, never on all.
    if (r.lands.ktn.read) {
      const { closed } = gesetz('ktn')
      expect(closed.frist.deadline, 'ktn gesetz closed').toBeGreaterThan(0)
      expect(closed.frist.deadline, 'ktn gesetz closed').toBeLessThan(closed.rows)
      expect(closed.oldest.deadline?.slice(0, 4), 'ktn gesetz closed, oldest end').toBe('2021')
    }
  })
})
