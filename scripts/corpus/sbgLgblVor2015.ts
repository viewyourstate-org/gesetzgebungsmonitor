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
 * DECIDED BY TEXT: a strength of at least 0.6, and either twice the next
 * one's, or, against each rival nearer than that, the runs of the draft
 * which only one of the two holds stand with the best (at least ten, and four
 * times the rival's), with no other year in its title. That tells apart the
 * Verordnungen set anew each year. On 30.12.2026 it decided 461 drafts: 286
 * the server's own reading had decided too, each the same, and 175 more,
 * which were read by title.
 *
 * READ BY HAND (`byHand`, kept as it stands): the text was rewritten, or two
 * years' Verordnungen are the same but for a figure; draft and
 * Landesgesetzblatt were read side by side. What neither decides is
 * printed, and stays with the server's search. To add one, read the two and
 * put it into the file.
 *
 * The drafts' PDFs come from the harness caches alone: Salzburg's site is
 * not asked for them in a row. What is not there is counted („fehlt"), and
 * what the file held for it stays. The two register pages and RIS's texts
 * are fetched once and kept.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import type { LandDraftKind } from '../../shared/types'
import { LGBL_AUTHENTIC_FROM } from '../../shared/utils/lgblCollections'
import { DERIVED_CACHE } from '../../server/utils/cache/base'
import { parseSalzburgRegister, salzburgDrafts, SALZBURG_REGISTERS } from '../../server/utils/laender/salzburg'
import { filedAt, matchLgbl, namesOtherYear, type LgblEntry } from '../../server/utils/laender/lgblSearch'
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
/** The best Landesgesetzblatt, where the texts decide (see the head). */
function decided(own: ReadonlySet<string>, title: string, scored: readonly Scored[]): LgblEntry | null {
  const [best, ...others] = scored
  if (!best || best.strength < VORLAGE_CONTAINED) return null
  const rivals = others.filter((o) => o.strength > best.strength / 2)
  if (!rivals.length) return best.entry
  const only = (a: Text, b: Text) => [...own].filter((run) => a.runs.has(run) && !b.runs.has(run)).length
  const told = rivals.every((r) => only(best, r) >= 10 && only(r, best) <= only(best, r) / 4)
  return told && !namesOtherYear(title, best.entry.titel) ? best.entry : null
}

const file = JSON.parse(readFileSync(FILE, 'utf8')) as { byText: Record<string, string>; byHand: Record<string, string> }
const byText: [string, string][] = []
const open: string[] = []
const said: string[] = []
const count: Record<string, number> = {}
const tally = (key: string) => { count[key] = (count[key] ?? 0) + 1 }
for (const d of drafts) {
  const source = draftSource(d.documents, '', pagesOf)
  const read = await source?.read().catch(() => null)
  if (!read) {
    tally('fehlt')
    if (file.byText[d.id]) byText.push([d.id, file.byText[d.id]!])
    continue
  }
  const own = shingles(lawText(read))
  const { from, to } = windowOf(filedAt(d)!, d.fristGap === 'registerDay')
  const scored: Scored[] = texts.filter((t) => t.at >= from && t.at <= to).map((t) => {
    let both = 0
    for (const run of t.runs) if (own.has(run)) both++
    return { ...t, strength: Math.max(both / (own.size || 1), t.runs.size >= MIN_LAW_RUNS ? both / t.runs.size : 0) }
  }).sort((a, b) => b.strength - a.strength)
  const found = own.size < MIN_SHINGLES ? null : decided(own, d.title, scored)
  const search = searched.get(d.id)
  const title = search?.state === 'gefunden' && search.stage.detail ? search.stage.detail : null
  const byHand = file.byHand[d.id]
  if (byHand) {
    tally('von Hand gelesen')
    if (found && found.nr !== byHand) said.push(`WIDERSPRUCH ${d.id}: von Hand ${byHand}, Text ${found.nr}`)
    continue
  }
  if (!found) {
    tally('offen')
    open.push(`${d.id} ${filedAt(d)} ${own.size} Folgen, Titelsuche ${title ?? '—'} | ${d.title.slice(0, 150)}\n${scored.slice(0, 2).map((s) => `    ${s.strength.toFixed(2)} ${s.entry.nr} ${s.entry.datum} ${s.entry.titel.slice(0, 110)}`).join('\n')}`)
    continue
  }
  // An authentic one the search found is the server's to confirm: it reads the Regierungsvorlage too, and with it the Landtag's part.
  if (!found.older && title === found.nr) { tally('entscheidet der Server'); continue }
  tally(title === found.nr ? 'wie die Titelsuche' : title ? 'statt des Funds der Titelsuche' : 'ohne Fund der Titelsuche')
  if (title && title !== found.nr) said.push(`${d.id}: ${found.nr} statt ${title} | ${d.title.slice(0, 120)}`)
  byText.push([d.id, found.nr])
}

const number = ([id]: [string, string]) => Number(id.slice('sbg-'.length))
const inOrder = (entries: [string, string][]) => Object.fromEntries(entries.sort((a, b) => number(a) - number(b)))
const next = { ...file, byText: inOrder(byText), byHand: inOrder(Object.entries(file.byHand)) }
console.log([`${drafts.length} Entwürfe von vor ${LGBL_AUTHENTIC_FROM.sbg.slice(0, 4)}, ${texts.length} Landesgesetzblätter`, ...Object.entries(count).map(([k, n]) => `${n}  ${k}`), '', ...said, '', 'OFFEN', ...open].join('\n'))
if (argFlag('write')) writeFileSync(FILE, `${JSON.stringify(next, null, 1)}\n`)
