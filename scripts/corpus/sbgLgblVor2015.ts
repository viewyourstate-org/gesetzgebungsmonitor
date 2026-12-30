#!/usr/bin/env vite-node
/**
 * Which Landesgesetzblatt became of each of Salzburg's drafts from before
 * 2015, held against EVERY Landesgesetzblatt of its years (30.12.2026).
 * Writes `data/salzburg-lgbl-vor-2015.json`, which the server lays over its
 * title search (`server/utils/laender/lgblChecked.ts`).
 *
 *   pnpm corpus:sbg-lgbl-vor-2015                # compare, print, change nothing
 *   pnpm corpus:sbg-lgbl-vor-2015 -- --write
 *
 * STRENGTH of a pair, in runs of five words: the share of the draft that
 * stands in the Landesgesetzblatt, or of a Landesgesetzblatt of at least 60
 * runs that stands in the draft, whichever is more. The second, because many
 * a draft's PDF brings its Erläuterungen and the law is the small part.
 *
 * DECIDED, by rules alone and never by a reading, a person's or a model's
 * (`/ueber` says that ordinary software works out what a page shows):
 *
 *  - `strong`: a strength of at least 0.6, and either twice the next one's,
 *    or, against each rival nearer than that, the runs of the draft which
 *    only one of the two holds stand with the best (at least ten or a tenth of
 *    the draft's, and four times the rival's), with no other year in its
 *    title.
 *  - `rewritten`: a strength of at least 0.4, for a text the Landtag or the
 *    Regierung rewrote. Its title shares a word with the draft's and names no
 *    other year, no draft holds it by the first rule, and it has no rival of
 *    more than half its strength, or is the first of them after the draft's
 *    day: the Verordnungen set anew each year.
 *
 * A Gesetz's draft becomes a Landesgesetz only: its page says „Gesetz
 * geworden", which an agreement under Art. 15a B-VG filed among them is not.
 *
 * Checked on 30.12.2026: the server's own reading had decided 286 of the
 * strong ones, each the same; 71 drafts the first rule leaves were read side
 * by side with their Landesgesetzblatt, and the second contradicts none of
 * them. What neither decides is printed, and stays with the server's search.
 *
 * The drafts' PDFs come from the harness caches alone: Salzburg's site is
 * not asked for them in a row. What is not there is counted („fehlt"), and
 * what the file held for it stays. The two register pages and RIS's texts
 * are fetched once and kept.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { LandConsultation, LandDraftKind } from '../../shared/types'
import { LGBL_AUTHENTIC_FROM } from '../../shared/utils/lgblCollections'
import { DERIVED_CACHE } from '../../server/utils/cache/base'
import { parseSalzburgRegister, salzburgDrafts, SALZBURG_REGISTERS } from '../../server/utils/laender/salzburg'
import { filedAsLaw, filedAt, lgblWords, matchLgbl, namesOtherYear, type LgblEntry } from '../../server/utils/laender/lgblSearch'
import { draftSource, pagesOfBytes } from '../../server/utils/laender/texts/read'
import { MIN_SHINGLES, shingles, VORLAGE_CONTAINED } from '../../server/utils/laender/vorlageMatch'
import { argFlag } from '../lib/args'
import { pool } from '../lib/async'
import { cachedText } from '../lib/diskCache'
import { installFetchCache } from '../lib/harnessCache'
import { getText } from '../lib/http'

const FILE = 'data/salzburg-lgbl-vor-2015.json'
const CACHE = process.env.HARNESS_CACHE ?? '.harness-cache'
const REGISTER = '.cache/laender-ohne-begutachtung/sbg'
const PDF_DIRS = ['.harness-cache/land-guard-docs', '.harness-cache/land-stations-docs', '.cache/eu-laender/docs', '.cache/laender-ohne-begutachtung/docs']
const HTTP = { script: 'corpus/sbgLgblVor2015', attempts: 3, backoffMs: (n: number) => 2000 * n, timeoutMs: 60_000 }

installFetchCache(CACHE)
Object.assign(globalThis, {
  defineCachedFunction: <A extends unknown[], T>(fn: (...a: A) => Promise<T>) => fn,
  DERIVED_CACHE,
  createError: (input: { statusMessage?: string }) => new Error(input.statusMessage ?? 'upstream'),
})
const { fetchDraftLgblIndex, lgblIndexRecords, olderRecord } = await import('../../server/utils/laender/lgblIndex')
const { lawText } = await import('../../server/utils/laender/texts/kundmachung')

const DAY_MS = 86_400_000
/** From a draft's day in the register: its law can be older where that day is not the start (`byRegisterDay`), and three years cover the slowest. */
const windowOf = (filed: string, byRegisterDay: boolean) => ({ from: Date.parse(filed) - (byRegisterDay ? 1000 : 90) * DAY_MS, to: Date.parse(filed) + 1100 * DAY_MS })
/** A Landesgesetzblatt of fewer runs is a formula and a day: its share in a draft says nothing. */
const MIN_LAW_RUNS = 60
/** The runs that must stand with the best alone against a near rival (see the head): of a draft of a page, a share. */
const toldFrom = (own: ReadonlySet<string>) => Math.min(10, own.size / 10)
/** What a rewritten text must still share with its draft (see the head). */
const REWRITTEN_FROM = 0.4

async function pagesOf(url: string): Promise<string[]> {
  const key = createHash('sha1').update(url).digest('hex')
  const file = [...PDF_DIRS.map((d) => `${d}/${key}.pdf`), `${CACHE}/${key}.bin`].find(existsSync)
  if (!file) throw new Error('fehlt')
  return pagesOfBytes(new Uint8Array(readFileSync(file)))
}

mkdirSync(REGISTER, { recursive: true })
const register = (kind: LandDraftKind) => cachedText(`${REGISTER}/register-${kind}.html`, () => getText(SALZBURG_REGISTERS[kind], HTTP))
const drafts = (await Promise.all((['gesetz', 'verordnung'] as const).map(async (kind) => salzburgDrafts(parseSalzburgRegister(await register(kind), SALZBURG_REGISTERS[kind]), kind)))).flat()
  .filter((d) => (filedAt(d) ?? '9') < LGBL_AUTHENTIC_FROM.sbg)

const index = await fetchDraftLgblIndex('sbg')
const authentic = new Map((await lgblIndexRecords('sbg')).map((r) => [r.nr, r.xmlUrl]))
interface Text { entry: LgblEntry; runs: Set<string>; at: number }
const texts: Text[] = []
await pool(index.filter((e) => e.datum < '2018'), 3, async (entry) => {
  const url = entry.older ? olderRecord(entry).xmlUrl : authentic.get(entry.nr)
  if (url) texts.push({ entry, runs: shingles((await getText(url, HTTP)).replace(/<[^>]+>/g, ' ')), at: Date.parse(entry.datum) })
})
const searched = matchLgbl(drafts, index, '9999')

interface Scored extends Text { strength: number }
interface Read { draft: LandConsultation; own: ReadonlySet<string>; scored: Scored[] }

/** The best Landesgesetzblatt where the texts alone decide (`strong`, see the head). */
function strong({ draft, own, scored: [best, ...others] }: Read): LgblEntry | null {
  if (!best || best.strength < VORLAGE_CONTAINED) return null
  const rivals = others.filter((o) => o.strength > best.strength / 2)
  if (!rivals.length) return best.entry
  const only = (a: Text, b: Text) => [...own].filter((run) => a.runs.has(run) && !b.runs.has(run)).length
  const told = rivals.every((r) => only(best, r) >= toldFrom(own) && only(r, best) <= only(best, r) / 4)
  return told && !namesOtherYear(draft.title, best.entry.titel) ? best.entry : null
}

/** The best Landesgesetzblatt of a draft whose text was rewritten (`rewritten`, see the head); `taken`: those a draft holds by the first rule. */
function rewritten({ draft, scored: [best, ...others] }: Read, taken: ReadonlySet<string>): LgblEntry | null {
  if (!best || best.strength < REWRITTEN_FROM || taken.has(best.entry.nr) || namesOtherYear(draft.title, best.entry.titel)) return null
  const words = lgblWords(draft.title)
  if (![...lgblWords(best.entry.titel)].some((w) => words.has(w))) return null
  const rivals = others.filter((o) => o.strength > best.strength / 2 && !namesOtherYear(draft.title, o.entry.titel))
  const from = draft.startedAt ? Date.parse(draft.startedAt) : null
  const first = from !== null && best.at >= from && rivals.every((r) => r.at < from || r.at > best.at)
  return !rivals.length || first ? best.entry : null
}

const kept = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, string>
const found: Record<string, string> = {}
const open: string[] = []
const said: string[] = []
const count: Record<string, number> = {}
const tally = (key: string) => { count[key] = (count[key] ?? 0) + 1 }
const read: Read[] = []
for (const draft of drafts) {
  const text = await draftSource(draft.documents, '', pagesOf)?.read().catch(() => null)
  if (!text) {
    tally('fehlt')
    if (kept[draft.id]) found[draft.id] = kept[draft.id]!
    continue
  }
  const own = shingles(lawText(text))
  const { from, to } = windowOf(filedAt(draft)!, draft.fristGap === 'registerDay')
  const scored: Scored[] = texts
    .filter((t) => own.size >= MIN_SHINGLES && t.at >= from && t.at <= to && (draft.kind !== 'gesetz' || filedAsLaw(t.entry)))
    .map((t) => {
      let both = 0
      for (const run of t.runs) if (own.has(run)) both++
      return { ...t, strength: Math.max(both / own.size, t.runs.size >= MIN_LAW_RUNS ? both / t.runs.size : 0) }
    }).sort((a, b) => b.strength - a.strength)
  read.push({ draft, own, scored })
}
const byText = new Map(read.map((r) => [r.draft.id, strong(r)]))
const taken = new Set([...byText.values()].flatMap((e) => (e ? [e.nr] : [])))
for (const r of read) {
  const { draft, own, scored } = r
  const entry = byText.get(draft.id) ?? rewritten(r, taken)
  const search = searched.get(draft.id)
  const title = search?.state === 'gefunden' && search.stage.detail ? search.stage.detail : null
  if (!entry) {
    tally('offen')
    open.push(`${draft.id} ${filedAt(draft)} ${own.size} Folgen, Titelsuche ${title ?? '—'} | ${draft.title.slice(0, 150)}\n${scored.slice(0, 2).map((s) => `    ${s.strength.toFixed(2)} ${s.entry.nr} ${s.entry.datum} ${s.entry.titel.slice(0, 110)}`).join('\n')}`)
    continue
  }
  // An authentic one the search found is the server's to confirm: it reads the Regierungsvorlage too, and with it the Landtag's part.
  if (!entry.older && title === entry.nr) { tally('entscheidet der Server'); continue }
  tally(byText.get(draft.id) ? 'nach dem Text' : 'umgeschrieben')
  if (title && title !== entry.nr) said.push(`${draft.id}: ${entry.nr} statt ${title} | ${draft.title.slice(0, 120)}`)
  if (draft.startedAt && entry.datum < draft.startedAt) said.push(`BEGINN ${draft.id}: kundgemacht am ${entry.datum}, vor dem ${draft.startedAt} des Registers (\`FILED_LATE\`, salzburg.ts)`)
  found[draft.id] = entry.nr
}

const number = (id: string) => Number(id.slice('sbg-'.length))
const inOrder = Object.fromEntries(Object.entries(found).sort(([a], [b]) => number(a) - number(b)))
const changed = [...new Set([...Object.keys(kept), ...Object.keys(found)])].filter((id) => kept[id] !== found[id])
console.log([
  `${drafts.length} Entwürfe von vor ${LGBL_AUTHENTIC_FROM.sbg.slice(0, 4)}, ${texts.length} Landesgesetzblätter, ${Object.keys(found).length} zugeordnet`,
  ...Object.entries(count).map(([k, n]) => `${n}  ${k}`),
  '', ...said,
  '', `ANDERS ALS IN DER DATEI: ${changed.length}`, ...changed.map((id) => `${id}: ${kept[id] ?? '—'} → ${found[id] ?? '—'}`),
  '', 'OFFEN', ...open,
].join('\n'))
if (argFlag('write')) writeFileSync(FILE, `${JSON.stringify(inOrder, null, 1)}\n`)
