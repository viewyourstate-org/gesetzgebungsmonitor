/**
 * The count of the monitor's own lists of the Länder (03.12.2026): the rows of the
 * monitor's own lists of the Länder, de-duplicated and counted per Land,
 * kind and state of the Frist. Pure: the script (`scripts/corpus/datenlage.ts`)
 * reads the answers and writes the record, `tests/datenlageRecord.test.ts`
 * holds each definition on rows of its own.
 *
 * EVERY DEFINITION IS THE SHIPPED ONE. A Textgegenüberstellung is what the
 * Land's page reads as one (`isDraftTgu`, `landTguService.ts`); a Kundmachung
 * found is `stage.station === 'bgbl'`, found by the monitor `stage.via ===
 * 'suche'`, more than one candidate `stage.unique === false`, the monitor's
 * join `stage.joined`. Open, closed and neither are the list's own: `active`
 * as the answer decided it, `fristUnknown` where the monitor can read no Frist.
 *
 * A LAND THE ANSWERS COULD NOT READ IS NOT COUNTED. One answer that did not
 * bring it whole is enough (`landsMissingIn`: not read, without its archive or
 * single pages, or with rows that wait for a register): its rows would be a
 * part read as a whole.
 * It stands as `{ read: false }`, never as zeros. So do the Gesetzesentwürfe
 * of a Land that the monitor reads for its Verordnungsentwürfe alone
 * (`LAND_LAW_DRAFTS_CLOSED`, Tirol): the Verordnungen are counted.
 */
import type {
  DatenlageGroupCount,
  DatenlageKindCount,
  DatenlageLandCount,
  DatenlageRecord,
  DatenlageStationCount,
  DatenlageUnread,
  LaenderResponse,
  LandCode,
  LandConsultation,
  LandDraftKind,
} from '../../shared/types'
import { LAND_CODES, LAND_LAW_DRAFTS_CLOSED } from '../../shared/utils/laender'
import { landsNotWhole } from '../../shared/utils/landUnreadEntries'
import { isDraftTgu } from '../../server/utils/laender/landTguService'

/** The fields a count reads of a row: never its title. */
export type DatenlageRow = Pick<LandConsultation, 'id' | 'land' | 'kind' | 'startedAt' | 'deadline' | 'deadlineFrom' | 'fristUnknown' | 'active' | 'stage' | 'lgblSearch' | 'landtagUnread' | 'stageGap'> & {
  documents: readonly { title: string }[]
}

/** One answer of `/api/laender`, named by the request it answered. */
export interface DatenlageAnswer {
  query: string
  response: Pick<LaenderResponse, 'sources' | 'undated' | 'gp'> & { items: readonly DatenlageRow[] }
}

/**
 * One row per Land and id. A draft stands on several lists (the running one
 * and its period's); where one copy carries `stage` and another does not, the
 * one that carries it is kept: the running list does not follow a draft past
 * its Begutachtung, the period's does. Otherwise the first copy stays.
 */
export function dedupeRows(answers: readonly DatenlageAnswer[]): DatenlageRow[] {
  const rows = new Map<string, DatenlageRow>()
  for (const answer of answers) {
    for (const row of answer.response.items) {
      const key = `${row.land}|${row.id}`
      const kept = rows.get(key)
      if (!kept || (!('stage' in kept) && 'stage' in row)) rows.set(key, row)
    }
  }
  return [...rows.values()]
}

/**
 * The Länder whose rows still wait for a register: the Landtag's not read in
 * (`landtagUnread`), or a Landesgesetzblatt the search could not reach. The
 * list is then complete and its stations are not: nine minutes after a
 * restart Steiermark's answered „ok" with none of its nine drafts at the
 * Regierungsvorlage (01.01.2027). Ask again once no row says so.
 */
export function landsWaitingIn({ response }: DatenlageAnswer): LandCode[] {
  const waiting = new Set(response.items.flatMap((r) => (r.landtagUnread || r.lgblSearch === 'nicht-abrufbar' ? [r.land] : [])))
  return LAND_CODES.filter((land) => waiting.has(land))
}

/**
 * The rows whose own record was not read (`stage: 'unknown'` without a
 * reason). They are counted as such (`stations.unknown`) and do not keep
 * their Land out: one of Oberösterreich's has stood so in every record. Many
 * of them say the Landtag's pages were not in yet, so the script names them.
 */
export function unreadRows(rows: readonly DatenlageRow[]): DatenlageRow[] {
  return rows.filter((r) => r.stage === 'unknown' && !r.stageGap)
}

/**
 * The Länder an answer did not bring whole (`landsNotWhole`). Not a Land whose
 * Gesetzesentwürfe alone are not read, in the running list, which has no
 * `gp`: it calls the Land `outOfScope`, since its Verordnungen carry no Frist
 * and none can stand there. A period's list holds them, so there it counts.
 * With them those whose rows still wait for a register (`landsWaitingIn`).
 */
export function landsMissingIn(answer: DatenlageAnswer): LandCode[] {
  const { response } = answer
  const lawsAlone = (s: LaenderResponse['sources'][number]) => !response.gp && s.state === 'outOfScope' && LAND_LAW_DRAFTS_CLOSED.includes(s.land)
  const missing = new Set([...landsNotWhole(response.sources.filter((s) => !lawsAlone(s))), ...landsWaitingIn(answer)])
  return LAND_CODES.filter((land) => missing.has(land))
}

/** The Länder some answer did not bring whole, each with the requests that said so. */
export function unreadLands(answers: readonly DatenlageAnswer[]): Map<LandCode, string[]> {
  const unread = new Map<LandCode, string[]>()
  for (const answer of answers) {
    for (const land of landsMissingIn(answer)) unread.set(land, [...(unread.get(land) ?? []), answer.query])
  }
  return unread
}

/** Open, closed or neither, as the list says. */
export function fristStateOf(row: Pick<DatenlageRow, 'active' | 'fristUnknown'>): 'open' | 'closed' | 'fristUnknown' {
  if (row.fristUnknown) return 'fristUnknown'
  return row.active ? 'open' : 'closed'
}

/** Whether the row's documents hold the draft's Textgegenüberstellung, as the Land's page decides it. */
export function hasDraftTgu(row: Pick<DatenlageRow, 'documents'>): boolean {
  return row.documents.some((d) => isDraftTgu(d.title))
}

function oldestOf(values: readonly (string | null | undefined)[]): string | null {
  return values.filter((v): v is string => typeof v === 'string' && v !== '').sort()[0] ?? null
}

function stationCount(rows: readonly DatenlageRow[], station: 'rv' | 'parlament' | 'bgbl'): DatenlageStationCount {
  const at = rows.flatMap((r) => (r.stage && r.stage !== 'unknown' && r.stage.station === station ? [r.stage] : []))
  return {
    rows: at.length,
    joined: at.filter((s) => s.joined === true).length,
    bySearch: at.filter((s) => s.via === 'suche').length,
  }
}

/** The counts of one group of rows. */
export function groupCount(rows: readonly DatenlageRow[]): DatenlageGroupCount {
  const found = rows.flatMap((r) => (r.stage && r.stage !== 'unknown' && r.stage.station === 'bgbl' ? [r.stage] : []))
  const bySearch = found.filter((s) => s.via === 'suche')
  const lgblSearch: Record<string, number> = {}
  for (const r of rows) if (r.lgblSearch) lgblSearch[r.lgblSearch] = (lgblSearch[r.lgblSearch] ?? 0) + 1
  return {
    rows: rows.length,
    frist: {
      startedAt: rows.filter((r) => !!r.startedAt).length,
      deadline: rows.filter((r) => !!r.deadline).length,
      deadlineFrom: rows.filter((r) => !!r.deadlineFrom).length,
    },
    oldest: { startedAt: oldestOf(rows.map((r) => r.startedAt)), deadline: oldestOf(rows.map((r) => r.deadline)) },
    kundmachung: {
      found: found.length,
      bySearch: bySearch.length,
      notUnique: bySearch.filter((s) => s.unique === false).length,
      byLand: found.length - bySearch.length,
      lgblSearch,
    },
    stations: {
      notFollowed: rows.filter((r) => !('stage' in r) || r.stage === undefined).length,
      none: rows.filter((r) => r.stage === null).length,
      unknown: rows.filter((r) => r.stage === 'unknown').length,
      rv: stationCount(rows, 'rv'),
      parlament: stationCount(rows, 'parlament'),
      bgbl: stationCount(rows, 'bgbl'),
    },
    tgu: {
      withDocuments: rows.filter((r) => r.documents.length > 0).length,
      withTgu: rows.filter(hasDraftTgu).length,
    },
  }
}

function kindCount(rows: readonly DatenlageRow[], kind: LandDraftKind): DatenlageKindCount {
  const own = rows.filter((r) => r.kind === kind)
  return {
    read: true,
    rows: own.length,
    open: groupCount(own.filter((r) => fristStateOf(r) === 'open')),
    closed: groupCount(own.filter((r) => fristStateOf(r) === 'closed')),
    fristUnknown: groupCount(own.filter((r) => fristStateOf(r) === 'fristUnknown')),
  }
}

/** The counts of the de-duplicated rows, per Land; an unread Land has none, nor has an unread kind. */
export function countLands(rows: readonly DatenlageRow[], unread: ReadonlySet<LandCode>): Record<LandCode, DatenlageLandCount | DatenlageUnread> {
  const lands = {} as Record<LandCode, DatenlageLandCount | DatenlageUnread>
  for (const land of LAND_CODES) {
    if (unread.has(land)) {
      lands[land] = { read: false }
      continue
    }
    const own = rows.filter((r) => r.land === land)
    lands[land] = { read: true, rows: own.length, gesetz: LAND_LAW_DRAFTS_CLOSED.includes(land) ? { read: false } : kindCount(own, 'gesetz'), verordnung: kindCount(own, 'verordnung') }
  }
  return lands
}

/** The record of a set of answers: what was asked, what came back, and the counts. */
export function datenlageCount(answers: readonly DatenlageAnswer[], meta: { date: string; gps: readonly string[] }): DatenlageRecord {
  const rows = dedupeRows(answers)
  return {
    date: meta.date,
    gps: [...meta.gps],
    answers: answers.map((a) => ({ query: a.query, rows: a.response.items.length })),
    rows: rows.length,
    lands: countLands(rows, new Set(unreadLands(answers).keys())),
  }
}

/** Every key of every object sorted, so a regenerated record differs only where a number moved. */
export function sortedKeys<T>(value: T): T {
  if (Array.isArray(value)) return value.map(sortedKeys) as T
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, sortedKeys(v)])) as T
  }
  return value
}

/** The record as the file holds it: sorted keys, two spaces, a trailing newline. */
export function formatDatenlageRecord(record: DatenlageRecord): string {
  return `${JSON.stringify(sortedKeys(record), null, 2)}\n`
}
