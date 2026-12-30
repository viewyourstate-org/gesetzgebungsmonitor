/**
 * Every Landesgesetzblatt of a Land, from the RIS OGD API — the index
 * `matchLgbl` searches. Apart from the
 * matcher because it is cached, and the matcher is tested without Nitro.
 *
 * RIS HOLDS THEM IN TWO COLLECTIONS. `LgblAuth`, the authentic ones, begins
 * with 2014 or 2015 (`LGBL_AUTHENTIC_FROM`); what was kundgemacht before
 * stands in `Lgbl`, which RIS calls „Landesgesetzblatt nicht authentisch".
 * Until 30.12.2026 only the first was asked, and a draft of 2009 was told
 * that RIS could not be searched for its Landesgesetzblatt.
 */
import type { LandAnnexRef, LandCode } from '#shared/types'
import { romanToInt } from '#shared/utils/gp'
import { LGBL_AUTHENTIC_FROM, risOlderLgblUrl } from '#shared/utils/lgblCollections'
import { safeExternalUrl } from '#shared/utils/safeExternalUrl'
import { DERIVED_CACHE } from '../cache/base'
import { storageKeyOf } from '../cache/key'
import { staleWithin } from '../cache/stale'
import { DAY_SCALE_TTL_S, DAY_STALE_S, SETTLED_STALE_S, SETTLED_TTL_S } from '../cache/ttl'
import { asArray } from '../ris/risRecord'
import { risJson, upstreamText, type UpstreamPolicy } from '../upstream/fetch'
import { readPages, risPageCount } from '../upstream/pages'
import { textDecisionDate, type LgblEntry } from './lgblSearch'
import { risPlainText } from './lgblXml'
import { LAW_TYPES, lawMetaOf } from './landLaws'

/** RIS's name for each Land in `Bundesland_SucheIn…`. */
const RIS_LAND: Record<LandCode, string> = { bgld: 'Burgenland', ktn: 'Kaernten', noe: 'Niederoesterreich', ooe: 'Oberoesterreich', sbg: 'Salzburg', stmk: 'Steiermark', t: 'Tirol', vbg: 'Vorarlberg', w: 'Wien' }
const LANDESRECHT_API = 'https://data.bka.gv.at/ris/api/v2.6/Landesrecht'
const OLDER_TEXT_POLICY: UpstreamPolicy = { timeoutMs: 15_000, retries: 1, accept: 'application/xml' }
const INDEX_POLICY: UpstreamPolicy = { timeoutMs: 30_000, retries: 2, accept: 'application/json', retryOnHttpError: true }
/* Measured 22.10.2026: OÖ 1.565, Salzburg 1.451, Wien 796 entries — 8 to
   16 pages; on 23.10. Tirol 1.815, Kärnten 1.255; on 30.10. Steiermark 1.694, NÖ 1.188, Vorarlberg 1.159, Burgenland 1.130. A hundred pages would be a different source, not a bigger one. */
const MAX_PAGES = 100

function indexUrl(land: LandCode, page: number): string {
  const params = new URLSearchParams({
    Applikation: 'LgblAuth',
    [`Bundesland_SucheIn${RIS_LAND[land]}`]: 'true',
    DokumenteProSeite: 'OneHundred',
    Seitennummer: String(page),
  })
  return `${LANDESRECHT_API}?${params}`
}

/* eslint-disable @typescript-eslint/no-explicit-any -- RIS's envelope */
function entriesOf(result: any): LgblEntry[] {
  return asArray<any>(result?.OgdDocumentResults?.OgdDocumentReference).flatMap((ref) => {
    const m = ref?.Data?.Metadaten?.Landesrecht
    const nr = m?.LgblAuth?.Lgblnummer
    const datum = m?.Kundmachungsdatum
    const titel = m?.Titel ?? m?.Kurztitel
    if (typeof nr !== 'string' || typeof datum !== 'string' || typeof titel !== 'string') return []
    const eli = m?.LgblAuth?.EuropeanLegislationIdentifier
    return [{
      nr,
      typ: String(m?.LgblAuth?.Typ ?? ''),
      // RIS sets a title off with a space now and then (Kärnten's LGBl. Nr.
      // 40/2026: „ Gesetz vom 19. März 2026, …") and breaks it with a line
      // feed; every reader anchors at its start (`ktnKundmachung`, 25.10.2026).
      titel: titel.replace(/\s+/g, ' ').trim(),
      datum,
      url: typeof eli === 'string' ? safeExternalUrl(eli) : null,
      // A law's route and materials, for its page and the list's rows.
      ...(LAW_TYPES.has(String(m?.LgblAuth?.Typ ?? '')) ? { meta: lawMetaOf(m) } : {}),
    }]
  })
}

const totalOf = (result: any) => Number(result?.OgdDocumentResults?.Hits?.['#text'] ?? 0)

/**
 * Page 1, then the rest together — as it always was, but four at a time
 * since 12.11.2026 (`upstream/pages.ts`) and no longer all at once: eight
 * to nineteen pages a Land took that many of RIS's 24 slots in one go, and
 * the prewarm reads every Land's.
 */
async function readIndexPages(land: LandCode): Promise<any[]> {
  const pages = await readPages((page) => risJson<any>(indexUrl(land, page), INDEX_POLICY), (first) => risPageCount(totalOf(first)), MAX_PAGES)
  return Promise.all(Array.from({ length: pages.prefetched }, (_, i) => pages.get(i + 1)))
}

async function readIndex(land: LandCode): Promise<LgblEntry[]> {
  const read = await readIndexPages(land)
  const total = totalOf(read[0])
  const entries = read.flatMap(entriesOf)
  // A short read must not pass for the Land's whole gazette: a miss would
  // then read „keine Kundmachung gefunden" for what was never searched.
  if (entries.length < total * 0.98) throw new Error(`LGBl ${land}: ${entries.length} von ${total} gelesen`)
  return entries
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * The Land's whole Landesgesetzblatt, held like the Salzburg register: six
 * hours, then served stale up to a day while it refreshes — a gazette hours
 * old is right for every draft but one kundgemacht this afternoon. In the derived layer:
 * what is held is the parsed index of fifteen pages, not a document.
 */
export const fetchLgblIndex = defineCachedFunction(
  (land: LandCode): Promise<LgblEntry[]> => readIndex(land),
  /* `-v2` since 10.11.2026: the entries carry a law's fields (`meta`), and
     an entry held from before would hand every law a page without them. */
  { name: 'land-lgbl-index-v2', base: DERIVED_CACHE, getKey: (land: LandCode) => land, ...staleWithin(DAY_SCALE_TTL_S, DAY_STALE_S) },
)

/* ------------------------------------------------------------------ *
 * What was kundgemacht before the authentic ones
 * ------------------------------------------------------------------ */

/**
 * The Länder whose drafts reach back before `LGBL_AUTHENTIC_FROM`, and the
 * year of the first Landesgesetzblatt one of them became. The older
 * collection is read from there: of Steiermark's 4,468 entries since 1974
 * that is 780. Salzburg's register begins in July 2004 with drafts that were
 * law already, the first of August 2003 (`byRegisterDay`).
 */
const OLDER_FROM_YEAR: Partial<Record<LandCode, number>> = { bgld: 2007, sbg: 2003, stmk: 2008 }

function olderUrl(land: LandCode, page: number): string {
  const params = new URLSearchParams({
    Applikation: 'Lgbl',
    [`Bundesland_SucheIn${RIS_LAND[land]}`]: 'true',
    VonKundmachungsdatum: `${OLDER_FROM_YEAR[land]}-01-01`,
    DokumenteProSeite: 'OneHundred',
    Seitennummer: String(page),
  })
  return `${LANDESRECHT_API}?${params}`
}

/** „LGBl. Nr. 190/2013  Stück 38", Salzburg's „LGBl Nr 93/2014": the number, however the Land writes it. */
const FUNDSTELLE_RE = /(\d+)\/(\d{4})/

/* eslint-disable @typescript-eslint/no-explicit-any -- RIS's envelope */
/**
 * One entry of the older collection as the authentic ones are written: „LGBl.
 * Nr. 93/2014". Null where RIS's record contradicts itself, a day of
 * another year than the number's (Burgenland's 1/2014, dated 2013): its day
 * would stand on a page as that of the Kundmachung.
 */
function olderEntryOf(ref: any): (LgblEntry & { id: string }) | null {
  const m = ref?.Data?.Metadaten
  const land = m?.Landesrecht
  const [, number, year] = FUNDSTELLE_RE.exec(String(land?.Lgbl?.Fundstelle ?? '')) ?? []
  const [titel, datum, id] = [land?.Kurztitel, land?.Kundmachungsdatum, m?.Technisch?.ID]
  if (!number || typeof titel !== 'string' || typeof datum !== 'string' || typeof id !== 'string') return null
  if (!datum.startsWith(year!)) return null
  return { id, nr: `LGBl. Nr. ${Number(number)}/${year}`, typ: String(land.Lgbl.Typ ?? ''), titel: titel.replace(/\s+/g, ' ').trim(), datum, url: risOlderLgblUrl(id), older: true }
}

/** RIS files some numbers twice, the second time under another one's document (Steiermark's 22/2009 under `LGBL_ST_20090206_5`): the document that carries the number stands. */
function oncePerNumber(entries: readonly (LgblEntry & { id: string })[]): LgblEntry[] {
  const own = (e: LgblEntry & { id: string }) => Number(/_(\d+)$/.exec(e.id)?.[1]) === Number(FUNDSTELLE_RE.exec(e.nr)![1])
  const byNr = new Map<string, LgblEntry & { id: string }>()
  for (const e of entries) {
    const held = byNr.get(e.nr)
    if (!held || (!own(held) && own(e))) byNr.set(e.nr, e)
  }
  return [...byNr.values()].map(({ id: _, ...e }) => e)
}

async function readOlder(land: LandCode): Promise<LgblEntry[]> {
  const pages = await readPages((page) => risJson<any>(olderUrl(land, page), INDEX_POLICY), (first) => risPageCount(totalOf(first)), MAX_PAGES)
  const read = await Promise.all(Array.from({ length: pages.prefetched }, (_, i) => pages.get(i + 1)))
  const refs = read.flatMap((page) => asArray<any>(page?.OgdDocumentResults?.OgdDocumentReference))
  const total = totalOf(read[0])
  const entries = refs.map(olderEntryOf).filter((e) => e !== null)
  if (!total || entries.length < total * 0.98) throw new Error(`Lgbl ${land}: ${entries.length} von ${total} gelesen`)
  return oncePerNumber(entries)
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/** Held a week and then served stale while it refreshes: the collection is closed, nothing is kundgemacht into it any more. */
const fetchOlder = defineCachedFunction(
  (land: LandCode): Promise<LgblEntry[]> => readOlder(land),
  { name: 'land-lgbl-older', base: DERIVED_CACHE, getKey: (land: LandCode) => land, ...staleWithin(SETTLED_TTL_S, SETTLED_STALE_S) },
)

/**
 * Every Landesgesetzblatt a draft of the Land can have become, both of RIS's
 * collections: what a search from a draft reads. The lists of a Land's laws
 * and motions read `fetchLgblIndex`: an older entry has no page here. Fails
 * where either part does, since a search over one of them would find a later
 * law of the same name (41 of Salzburg's drafts of 2013 and 2014 did).
 */
export async function fetchDraftLgblIndex(land: LandCode): Promise<LgblEntry[]> {
  if (!OLDER_FROM_YEAR[land]) return fetchLgblIndex(land)
  const [authentic, older] = await Promise.all([fetchLgblIndex(land), fetchOlder(land)])
  return [...older.filter((e) => e.datum < LGBL_AUTHENTIC_FROM[land]), ...authentic]
}

/** The text of an entry of the older collection, by its document's id. */
const olderXmlUrl = (e: LgblEntry): string | null => {
  const id = e.older && e.url ? new URL(e.url).searchParams.get('Dokumentnummer') : null
  return id ? safeExternalUrl(`https://ogd.ris.bka.gv.at/Dokumente/Lgbl/${id}/${id}.xml`) : null
}

/** An entry of the older collection as a record: the text's address, and none of the materials, which RIS does not name there. */
export function olderRecord(e: LgblEntry): LgblRecord {
  return {
    nr: e.nr, datum: e.datum, url: e.url, xmlUrl: olderXmlUrl(e), annexes: [], older: true,
    vorlageUrl: null, vorlageNr: null, ausschussUrl: null, ausschussNr: null, beschluss: null, periode: null, session: null,
  }
}

/** The Beschluss's day of an older law, from its text (`textDecisionDate`); null where the text names none. Held as long as the collection it is of. */
export const olderDecidedAt = defineCachedFunction(
  async (e: LgblEntry): Promise<string | null> => {
    const url = olderXmlUrl(e)
    return url ? textDecisionDate(risPlainText(await upstreamText(url, OLDER_TEXT_POLICY)), e.datum) : null
  },
  { name: 'land-lgbl-older-decided', base: DERIVED_CACHE, getKey: (e: LgblEntry) => storageKeyOf(e.url ?? e.nr), ...staleWithin(SETTLED_TTL_S, SETTLED_STALE_S) },
)

/** One Landesgesetzblatt as the OGD API describes it: where its XML is, and the Landtag's Regierungsvorlage it was built from. */
export interface LgblRecord {
  nr: string
  datum: string | null
  url: string | null
  xmlUrl: string | null
  /** The Anlagen RIS files beside the law's text, each a document of its own, mostly a signed PDF (`Attachment`). */
  annexes: LandAnnexRef[]
  /** Salzburg's `RegierungsvorlageLink`: the Landtag's PDF, where the law came from one. */
  vorlageUrl: string | null
  /** „26": the Vorlage's number among the Landtag's Beilagen. */
  vorlageNr: string | null
  /** The committee's report, `AusschussberichtLink`, and its Beilage number. */
  ausschussUrl: string | null
  ausschussNr: string | null
  /** The Landtag's Beschluss, `BeschlussDatum`. */
  beschluss: string | null
  /** „16." and „6. Session" — the Landtag's period and session, for citing the Beilagen. */
  periode: string | null
  session: string | null
  /** From the older collection (`LgblEntry.older`). */
  older?: true
}

/** What stands before an Anlage's name where RIS shows its file's: „sa_2025_116 Anlage I", „02Anlage 2". */
const FILE_PREFIX_RE = /^(?:\w+_\d\S*\s+|\d+)(?=Anlage)/
/** Explanations filed as an Anlage („Anlage 1 - Erläuterungen"): no part of the law, so nothing of it goes uncompared. */
const EXPLANATIONS_RE = /\bErl(?:äuterungen|\.)/
const byNumber = new Intl.Collator('de', { numeric: true })

/**
 * The Anlagen in the order of their numbers: RIS lists them by the letters
 * of the name, „1, 10, 11, 2" and „IV, IX, V". Roman only where one of them
 * is „II": an „Anlage I" may be the letter after H.
 */
function inOrder(annexes: LandAnnexRef[]): LandAnnexRef[] {
  const roman = annexes.some((a) => /\bII\b/.test(a.name))
  const key = (a: LandAnnexRef) => (roman ? a.name.replace(/\b[IVX]+\b/g, (n) => String(romanToInt(n) ?? n)) : a.name)
  return [...annexes].sort((a, b) => byNumber.compare(key(a), key(b)))
}

/* eslint-disable @typescript-eslint/no-explicit-any -- RIS's envelope */
function recordOf(ref: any): LgblRecord | null {
  const meta = ref?.Data?.Metadaten?.Landesrecht
  const nr = meta?.LgblAuth?.Lgblnummer
  if (typeof nr !== 'string') return null
  let xmlUrl: string | null = null
  const annexes: LandAnnexRef[] = []
  for (const content of asArray<any>(ref?.Data?.Dokumentliste?.ContentReference)) {
    const urls = asArray<any>(content?.Urls?.ContentUrl).map((u) => u?.Url).filter((u): u is string => typeof u === 'string')
    if (content?.ContentType !== 'Attachment') {
      xmlUrl ??= safeExternalUrl(urls.find((u) => u.endsWith('.xml')) ?? null)
      continue
    }
    const annexUrl = urls[0] ? safeExternalUrl(urls[0]) : null
    const name = String(content?.Name ?? '').replace(/\s+/g, ' ').trim().replace(FILE_PREFIX_RE, '') || 'Anlage'
    if (annexUrl && !EXPLANATIONS_RE.test(name)) annexes.push({ label: `${nr}, ${name}`, name, url: annexUrl })
  }
  const a = meta?.LgblAuth ?? {}
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  return {
    nr,
    datum: str(meta?.Kundmachungsdatum),
    url: str(a.EuropeanLegislationIdentifier) ? safeExternalUrl(a.EuropeanLegislationIdentifier) : null,
    xmlUrl,
    annexes: inOrder(annexes),
    vorlageUrl: str(a.RegierungsvorlageLink) ? safeExternalUrl(a.RegierungsvorlageLink) : null,
    vorlageNr: str(a.Regierungsvorlage),
    ausschussUrl: str(a.AusschussberichtLink) ? safeExternalUrl(a.AusschussberichtLink) : null,
    ausschussNr: str(a.Ausschussbericht),
    beschluss: str(a.BeschlussDatum),
    periode: str(a.Gesetzgebungsperiode),
    session: /(\d+)\.\s*Session/.exec(String(a.Sitzungsnummer ?? ''))?.[1] ?? /\/(\d+)Session\//.exec(String(a.RegierungsvorlageLink ?? ''))?.[1] ?? null,
  }
}

/** One Landesgesetzblatt by its number („LGBl. Nr. 57/2026"); null where RIS does not hold it. */
export async function lgblRecord(land: LandCode, nr: string): Promise<LgblRecord | null> {
  const number = /(\d+\/\d{4})/.exec(nr)?.[1]
  if (!number) return null
  const params = new URLSearchParams({ Applikation: 'LgblAuth', [`Bundesland_SucheIn${RIS_LAND[land]}`]: 'true', Lgblnummer: number })
  const result = await risJson<any>(`${LANDESRECHT_API}?${params}`, INDEX_POLICY)
  for (const ref of asArray<any>(result?.OgdDocumentResults?.OgdDocumentReference)) {
    const rec = recordOf(ref)
    if (rec?.nr === nr.replace(/LGBI/, 'LGBl')) return rec
  }
  return null
}

/** Every Landesgesetzblatt of a Land with its document addresses, from the index's own pages: for a harness that must know them without one search per number. */
export async function lgblIndexRecords(land: LandCode): Promise<LgblRecord[]> {
  const read = await readIndexPages(land)
  return read.flatMap((page) => asArray<any>(page?.OgdDocumentResults?.OgdDocumentReference)).map(recordOf).filter((r): r is LgblRecord => r !== null)
}

/** The Landesgesetzblätter whose text contains `phrase` — RIS's full-text search, first hundred hits. */
export async function lgblFullText(land: LandCode, phrase: string): Promise<LgblRecord[]> {
  const params = new URLSearchParams({ Applikation: 'LgblAuth', [`Bundesland_SucheIn${RIS_LAND[land]}`]: 'true', Suchworte: `"${phrase}"`, DokumenteProSeite: 'OneHundred' })
  const result = await risJson<any>(`${LANDESRECHT_API}?${params}`, INDEX_POLICY)
  return asArray<any>(result?.OgdDocumentResults?.OgdDocumentReference).map(recordOf).filter((r): r is LgblRecord => r !== null)
}
/* eslint-enable @typescript-eslint/no-explicit-any */
