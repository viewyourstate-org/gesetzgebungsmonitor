/**
 * Which Landesgesetzblatt is a draft's own, where the Land does not say and
 * only our title search names one (Salzburg). Decided by text, once per draft, and held a week: the list
 * reads the title search, the draft's page reads this.
 *
 *  - A Gesetz: the candidates are the title search's find and every
 *    Landesgesetzblatt after the draft that names the same last amendment of
 *    the law; the one whose Regierungsvorlage — linked in RIS's metadata —
 *    holds the draft's text wins; where none holds enough of it, the one
 *    whose Vorlage names the draft (`salzburgDraftsNamed`, 27.12.2026).
 *    Where no candidate came from a Regierungsvorlage (a law the Landtag moved itself), the title find is
 *    held to `followsOn`.
 *  - A Verordnung has no Regierungsvorlage; its Landesgesetzblatt IS its
 *    text. The candidates are those of the same kind within two years whose
 *    titles nearly equal the find, and the one that holds the draft wins.
 *
 *  - One from before RIS's authentic Landesgesetzblätter names no
 *    Regierungsvorlage either (30.12.2026): a Gesetz of then is decided as a
 *    Verordnung is, by the Landesgesetzblatt's own text, and refuted by it as
 *    a Vorlage refutes.
 *  - What RIS files under a short title of then the title search misses, or
 *    passes over for a later one of the full title: the texts are asked of
 *    those too (`shortTitled`), and there alone a draft without a find gets one.
 *    Not of a Gesetz with a find of the authentic collection: its Vorlage
 *    decides, and asking further after a refuted one found none.
 *  - Not decided here: what was held once against every Landesgesetzblatt of
 *    its years and committed (`lgblChecked.ts`), about half of Salzburg's
 *    drafts from before 2015.
 *
 * Null: nothing is certain, and nothing is compared against it.
 */
import type { LandCode, LandConsultation, LandKundmachungCertainty, LandLandtag, LandProcedureStep, LandStage } from '#shared/types'
import { DERIVED_CACHE } from '../../cache/base'
import { keepIncompleteFor, type Gathered } from '../../cache/gathered'
import { storageKeyOf } from '../../cache/key'
import { staleWithin } from '../../cache/stale'
import { SETTLED_STALE_S, SETTLED_TTL_S } from '../../cache/ttl'
import { upstreamText } from '../../upstream/fetch'
import { amendmentChain, followsOn, lastAmendments, type ChainVerdict } from '../amendmentChain'
import { fetchDraftLgblIndex, lgblFullText, lgblRecord, olderRecord, type LgblRecord } from '../lgblIndex'
import { filedAt, lgblWords, namesOtherYear, shortTitled, type LgblEntry } from '../lgblSearch'
import { containedIn, MIN_SHINGLES, pickByVorlage, SAME_TITLE_JACCARD, shingles, titleJaccard, VORLAGE_CONTAINED } from '../vorlageMatch'
import { salzburgDraftsNamed } from '../salzburg'
import { draftSource, landPdfBytes, pagesOfBytes, pdfLinks, readLgbl, TEXT_POLICY, type ReadText, type TextSource } from './read'
import { keepVerdict, keptVerdict } from './kundmachungStore'
import { salzburgLandtag } from './salzburgLandtag'

/** At most this many documents are read to decide one draft. */
const MAX_CANDIDATES = 5
/** With those of a short title, each a small file of RIS's. */
const MAX_WORDED = 20

export interface ResolvedKundmachung {
  record: LgblRecord
  certainBy: LandKundmachungCertainty
  /** The title search's find, where it was another. */
  searched: string | null
  /** The Landtag's procedure and facts, read off the Landesgesetzblatt's Regierungsvorlage and report (Salzburg). */
  landtag: { procedure: LandProcedureStep[]; landtag: LandLandtag | null } | null
}

/** A read text's law units, headings and text, else the whole text: what the Vorlage oracle scores. */
export const lawText = (draft: Pick<ReadText, 'units' | 'text'>) => (draft.units?.length ? draft.units.map((u) => `${u.heading ?? ''} ${u.text}`).join(' ') : draft.text)

type Decision = Pick<ResolvedKundmachung, 'record' | 'certainBy'>

/**
 * What the texts say about the title search's find: decided (for it or for
 * another), refuted, or neither (null).
 *
 * REFUTED (23.10.2026): the find's own Regierungsvorlage holds less than
 * half of what deciding needs (`REFUTED_BELOW`), no other candidate's does,
 * the draft reads as law text, and every read answered. Until then such a
 * find stood on the page as „Gesetz geworden" though the check had found it
 * was not this draft's (`if (title.vorlageUrl) return null`, „no find").
 *
 * „Reads as law text" (`draft.units`, from `landDraftUnits`) is the guard
 * that matters most: the PDF a Land files as its draft can be another
 * document — Salzburg files a Stellungnahme of the Gemeindeverband as the
 * „Entwurf" of 23088 — and a letter matches no Vorlage, so without the guard
 * it would refute a right find. No text-based decision may refute anything
 * before the draft reads as law.
 */
export type KundmachungVerdict = ResolvedKundmachung | 'widerlegt' | null

/**
 * Half the decision threshold — the margin `pickByVorlage` keeps to a
 * runner-up. Over the 153 title finds of Salzburg's Gesetze in GP XXVII and
 * XXVIII (23.10.2026): 143 at ≥ 0,6; three at 0,54–0,59, reworked after the
 * Begutachtung and right; six at 0,00–0,14 — two decided for another
 * Landesgesetzblatt by its Vorlage, three refuted, and one whose „Entwurf" is
 * a Stellungnahme the Land filed in its place: no law text, so it refutes
 * nothing.
 */
const REFUTED_BELOW = VORLAGE_CONTAINED / 2

/**
 * Whether every read a decision rested on answered. A read that failed is
 * read as empty — what it would have added is missing — and the decision is
 * then held an hour, not a week, and refutes nothing (`cache/gathered.ts`):
 * a Vorlage that timed out holds none of the draft.
 */
export interface Reads { complete: boolean }
function soft<T>(reads: Reads, read: Promise<T>, empty: T): Promise<T> {
  return read.catch(() => {
    reads.complete = false
    return empty
  })
}

/** The Landesgesetzblätter whose titles nearly equal an entry's, the entry among them. */
const likeTitled = (among: readonly LgblEntry[], entry: LgblEntry): LgblEntry[] => {
  const words = lgblWords(entry.titel)
  return among.filter((e) => titleJaccard(lgblWords(e.titel), words) >= SAME_TITLE_JACCARD)
}

/**
 * What a draft's own words are held against, all within two years of it: the
 * title find and those of its kind whose titles nearly equal it, and those
 * of a short title the draft's holds (`shortTitled`), with their likes: RIS
 * writes „Eigenanteils-Verordung Magistrat" for LGBl. Nr. 94/2004, and
 * without it sbg-8157 took the Verordnung of the same name of 2006. None
 * where the search found none and no short title fits: the draft is not read.
 */
function wordingCandidates(index: readonly LgblEntry[], draft: Pick<LandConsultation, 'kind' | 'title' | 'startedAt' | 'deadline'>, startedAt: string, titleNr: string | null): LgblEntry[] {
  const until = `${Number(startedAt.slice(0, 4)) + 2}${startedAt.slice(4)}`
  const within = index.filter((e) => e.datum >= startedAt && e.datum <= until)
  const found = within.find((e) => e.nr === titleNr)
  const likeFound = found ? likeTitled(within.filter((e) => e.typ === found.typ), found).slice(0, MAX_CANDIDATES) : []
  const older = within.filter((e) => e.older)
  const short = shortTitled(draft, older)
  return [...new Set([...likeFound, ...short, ...short.flatMap((e) => likeTitled(older, e))])].slice(0, MAX_WORDED)
}

interface Worded { candidate: LgblRecord | null; titel: string; share: number; chain: ChainVerdict }

/**
 * The candidate whose text holds the draft (`pickByVorlage`). Where two hold
 * it alike, as the Verordnungen set anew each year do (sbg-7583: 0.95 of it
 * in LGBl. Nr. 21/2014, 0.76 in the next year's), those of another year than
 * the draft names are set aside, unless the best of all is one of them.
 */
function pickByWording(scored: readonly Worded[], draftTitle: string): LgblRecord | null {
  const winner = pickByVorlage(scored)
  if (winner) return winner
  const ofYear = scored.filter((s) => !namesOtherYear(draftTitle, s.titel))
  const best = Math.max(...scored.map((s) => s.share))
  return ofYear.some((s) => s.share === best) ? pickByVorlage(ofYear) : null
}

/** Each candidate with the share of the draft its text holds, and whether both follow on from the same amendment. */
function scoredByWording(land: LandCode, candidates: readonly LgblEntry[], draft: ReadText, own: ReadonlySet<string>, reads: Reads): Promise<Worded[]> {
  return Promise.all(candidates.map(async (e) => {
    const record = e.older ? olderRecord(e) : await soft(reads, lgblRecord(land, e.nr), null)
    const xml = record?.xmlUrl ? await soft(reads, upstreamText(record.xmlUrl, TEXT_POLICY), '') : ''
    const text = xml.replace(/<[^>]+>/g, ' ')
    return { candidate: record, titel: e.titel, share: containedIn(own, shingles(text)), chain: amendmentChain(draft.text, text) }
  }))
}

/**
 * By the Landesgesetzblatt's own text: a Verordnung's, and a Gesetz's from
 * before RIS links the Vorlage (`pickByWording`).
 *
 * Only a Gesetz's find is refuted, and by a low share alone never:
 * `REFUTED_BELOW` was measured on Vorlagen, and the law as passed can be
 * rewritten. LGBl. Nr. 4/2012 is the law of sbg-18354 and holds 0.12 of it.
 * The two must also follow on from different amendments, as the two finds
 * that were other laws do (sbg-18538, sbg-18576). A draft without a find has
 * nothing to refute.
 */
async function resolveByWording(land: LandCode, draft: LandConsultation, startedAt: string, titleNr: string | null, source: TextSource, reads: Reads): Promise<Decision | 'widerlegt' | null> {
  const candidates = wordingCandidates(await fetchDraftLgblIndex(land), draft, startedAt, titleNr)
  if (!candidates.length) return null
  const read = await source.read()
  const own = shingles(lawText(read))
  if (own.size < MIN_SHINGLES) return null
  const scored = await scoredByWording(land, candidates, read, own, reads)
  const winner = pickByWording(scored, draft.title)
  if (winner) return { record: winner, certainBy: 'wortlaut' }
  const refuted = titleNr !== null && draft.kind === 'gesetz' && reads.complete && read.units?.length && scored.every((s) => s.candidate?.xmlUrl && s.share < REFUTED_BELOW && s.chain === 'differ')
  return refuted ? 'widerlegt' : null
}

/**
 * A Gesetz's candidates: the title search's find, and every Landesgesetzblatt
 * after the draft that names the same last amendment of the law; of them
 * those with a Regierungsvorlage, at most `MAX_CANDIDATES`. Null where RIS
 * holds no record of the find. Exported for the harness
 * (`scripts/harness/sbgVorlageShare.ts`), which scores the same candidates.
 */
export async function gesetzCandidates(land: LandCode, startedAt: string, titleNr: string, draftText: string, reads: Reads): Promise<{ title: LgblRecord; withVorlage: LgblRecord[] } | null> {
  const title = await lgblRecord(land, titleNr)
  if (!title) return null
  const candidates = new Map<string, LgblRecord>([[title.nr, title]])
  for (const [stamm, last] of lastAmendments(draftText)) {
    for (const rec of await soft(reads, lgblFullText(land, last), [])) {
      if (candidates.has(rec.nr) || rec.nr.endsWith(` ${last}`) || !rec.xmlUrl || (rec.datum ?? '') < startedAt) continue
      const text = await soft(reads, upstreamText(rec.xmlUrl, TEXT_POLICY), '')
      if (lastAmendments(text.replace(/<[^>]+>/g, ' ')).get(stamm) === last) candidates.set(rec.nr, rec)
    }
  }
  return { title, withVorlage: [...candidates.values()].filter((r) => r.vorlageUrl).slice(0, MAX_CANDIDATES) }
}

/** A Vorlage's text and the drafts it names, from one fetch: the text decides, so links that cannot be read cost only the names. */
async function readVorlage(url: string, reads: Reads): Promise<{ text: string; names: Set<string> }> {
  const bytes = await landPdfBytes(url)
  const links = await soft(reads, pdfLinks(bytes), [])
  const text = (await pagesOfBytes(bytes)).join(' ')
  return { text, names: salzburgDraftsNamed(text, links) }
}

/**
 * The Landesgesetzblatt of a Gesetz, by its candidates' Vorlagen. Each is
 * scored by its whole PDF, not by its law text alone: the one Vorlage whose
 * law text was rewritten (Teilhabegesetz, sbg-31514) holds 0.61 of its draft
 * so and 0.38 in the law text, below the threshold, and its law would no
 * longer be found. The other 44 drafts measured are decided alike either way
 * (22.12.2026, `pnpm harness:sbg-vorlage`).
 *
 * A Vorlage rewritten further holds too little of its draft, and can still
 * name it by the address of its Stellungnahmen (`salzburgDraftsNamed`). The
 * name decides only where the shares do not, and only where one candidate
 * carries it: sbg-28633, whose Vorlage of a year later is Nr. 531 of the
 * 2nd session (LGBl. Nr. 85/2024).
 */
async function resolveGesetz(land: LandCode, number: string, startedAt: string, titleNr: string, unique: boolean, draft: ReadText, reads: Reads): Promise<Decision | 'widerlegt' | null> {
  const found = await gesetzCandidates(land, startedAt, titleNr, draft.text, reads)
  if (!found) return null
  const { title, withVorlage } = found
  const own = shingles(lawText(draft))
  const vorlagen = await Promise.all(withVorlage.map(async (record) => ({ record, ...await soft(reads, readVorlage(record.vorlageUrl!, reads), { text: '', names: new Set<string>() }) })))
  const naming = vorlagen.filter((v) => v.names.has(number))
  const named: Decision | null = naming.length === 1 ? { record: naming[0]!.record, certainBy: 'verweis' } : null
  if (withVorlage.length && own.size >= MIN_SHINGLES) {
    const scored = vorlagen.map((v) => ({ candidate: v.record, share: containedIn(own, shingles(v.text)) }))
    const winner = pickByVorlage(scored)
    if (winner) return { record: winner, certainBy: 'vorlage' }
    if (named) return named
    // A title find with a Regierungsvorlage that does not hold the draft is
    // no find — refuted where it holds next to nothing of a draft read as
    // law text; one without falls through to the texts' own rule.
    if (title.vorlageUrl) {
      const titleShare = scored.find((x) => x.candidate.nr === title.nr)?.share ?? 1
      return reads.complete && draft.units?.length && titleShare < REFUTED_BELOW ? 'widerlegt' : null
    }
  }
  if (named) return named
  const chain = amendmentChain(draft.text, (await readLgbl(title.xmlUrl)).text)
  return followsOn(chain, unique) ? { record: title, certainBy: chain === 'same' ? 'kette' : 'treffer' } : null
}

/** What the title search left on a draft: its find, or `null` where it found none; undefined where the Land says itself what became of it, no search answered, or its Landesgesetzblatt is certain already (`lgblChecked.ts`). */
function searchFindOf({ stage, lgblSearch }: LandConsultation): LandStage | null | undefined {
  if (!stage) return lgblSearch === 'nicht-gefunden' ? null : undefined
  return stage !== 'unknown' && stage.station === 'bgbl' && stage.via === 'suche' && !stage.certainBy && stage.detail ? stage : undefined
}

async function resolve(land: LandCode, draft: LandConsultation, reads: Reads): Promise<KundmachungVerdict> {
  const find = searchFindOf(draft)
  const source = draftSource(draft.documents, '')
  const from = filedAt(draft)
  if (find === undefined || !from || !source) return null
  const titleNr = find?.detail ?? null
  const found = draft.kind === 'gesetz' && find && titleNr && !find.older
    ? await resolveGesetz(land, draft.id.slice(land.length + 1), from, titleNr, find.unique === true, await source.read(), reads)
    : await resolveByWording(land, draft, from, titleNr, source, reads)
  if (!found || found === 'widerlegt') return found
  return {
    ...found,
    searched: found.record.nr !== titleNr ? titleNr : null,
    landtag: land === 'sbg' && !found.record.older ? await soft(reads, salzburgLandtag(found.record, reads), null) : null,
  }
}

/**
 * Whose finds are decided by text, and of which kind. Salzburg names no
 * Kundmachung at all; Oberösterreich's Landtag names every Gesetz's, so only
 * its Verordnungen rest on the search — decided by the method measured on
 * Salzburg's 371, which reads the texts and nothing of the Land.
 */
export const RESOLVED: Partial<Record<LandCode, readonly LandConsultation['kind'][]>> = { sbg: ['gesetz', 'verordnung'], ooe: ['verordnung'] }

/**
 * Held a week in the derived layer: the documents do not change once
 * published, and a week bounds how long a fix to the decision takes to
 * reach a draft already read. „Not certain" is held too — a draft whose text
 * no candidate holds stays so until one is published — but a decision that
 * rests on a failed read only an hour (`INCOMPLETE_MS`): until 23.10.2026 a
 * Vorlage that timed out counted as one that holds none of the draft, and
 * that stood for the week. A draft from before RIS's authentic
 * Landesgesetzblätter is decided once and kept on disk (`kundmachungStore.ts`).
 */
const INCOMPLETE_MS = 60 * 60 * 1000
export const resolveKundmachung = defineCachedFunction(
  async (land: LandCode, draft: LandConsultation): Promise<Gathered<KundmachungVerdict>> => {
    if (!RESOLVED[land]?.includes(draft.kind) || searchFindOf(draft) === undefined) return { value: null, complete: true }
    const kept = await keptVerdict(land, draft)
    if (kept !== undefined) return { value: kept, complete: true }
    const reads: Reads = { complete: true }
    const value = await resolve(land, draft, reads)
    if (reads.complete) await keepVerdict(land, draft, value)
    return { value, complete: reads.complete }
  },
  {
    name: 'land-kundmachung',
    base: DERIVED_CACHE,
    // What the search said is in the key: a draft asked about while RIS did
    // not answer is decided anew once it does. The stage's detail is free
    // text („LGBl. Nr. 45/2026"): encoded (`cache/key.ts`).
    getKey: (land: LandCode, draft: LandConsultation) => storageKeyOf(`${land}-${draft.id}-${draft.stage && draft.stage !== 'unknown' ? draft.stage.detail : draft.lgblSearch ?? ''}`),
    // Bounded since 12.11.2026: a decision up to a fortnight old while it is
    // rebuilt, one on a failed read only for its hour — Nitro's plain SWR
    // served both at any age.
    ...staleWithin(SETTLED_TTL_S, SETTLED_STALE_S, keepIncompleteFor(INCOMPLETE_MS)),
  },
)
