#!/usr/bin/env vite-node
/**
 * The drafts the two Länder harnesses measure, as the site shows them today
 * (30.12.2026): the list of GP XXVIII and each draft's detail, from the
 * site's own API into `.cache/eu-laender/server`.
 *
 *   pnpm harness:land-population -- --site=<address of a running copy>
 *
 * Until this file only `corpus:eu-laender` wrote that cache, and only what it
 * lacked: a list once fetched stayed. The round of 30.12.2026 measured the
 * drafts of 04.11., and the comparisons Burgenland, Steiermark and
 * Vorarlberg have had since December stood in no figure, because the details
 * in the cache were older than their readers.
 *
 * NEVER A LAND'S SITE, only ours: it reads the Länder at its own pace. Its
 * door lets one address ask for `RATE_RULES.landDraft` drafts a minute, and
 * this stays below that, so a run takes 20 minutes and more.
 *
 * ONLY WHOLE ANSWERS ARE KEPT. A Land the list could not read, and the run
 * ends before it writes anything. A draft whose Landtag the site is still
 * reading says so (`chainGap`, „unavailable") and offers no comparison yet:
 * it is asked again, `PASSES` times. The first run of 30.12.2026 kept such
 * answers for 33 of Steiermark's 42 drafts, and the round counted the Land's
 * comparisons without them.
 *
 * The answers are kept in `server-neu` until every one is there, then copied
 * over the old ones with the list last, so an aborted run changes nothing and
 * a second one of the same day goes on where it stopped. A draft that has
 * left the list stays in `landGuard.ts`'s population
 * (`land-guard-drafts/items.json`), whose documents say what they said;
 * `landStations.ts` measures what the site offers, so there it is out.
 *
 * Vorarlberg's documents are fetched here too: the Land allows them only
 * while an answer of the same run links them (`landDocuments.ts`), and the
 * harnesses run later. So its drafts are asked for in every run, a resumed
 * one too. Every other PDF the harnesses fetch themselves, on their first
 * run without `--cached-only`.
 */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import type { LaenderResponse, LandCode, LandDraftDetail } from '../../shared/types'
import { LAND_DRAFTS_CLOSED } from '../../shared/utils/laender'
import { RATE_RULES } from '../../server/utils/http/rateLimit'
import { argAssigned } from '../lib/args'
import { getJson } from '../lib/http'
import { landDocuments, linkedNowOnly } from '../lib/landDocuments'
import { TGU_LANDS } from '../lib/landGuardReport'

const site = argAssigned('site')?.replace(/\/$/, '')
if (!site) {
  console.error('Usage: pnpm harness:land-population -- --site=<address of a running copy>')
  process.exit(1)
}

const SERVER = '.cache/eu-laender/server'
const NEW = '.cache/eu-laender/server-neu'
const KEPT = '.harness-cache/land-guard-drafts'
const LIST_PATH = '/api/laender?gp=XXVIII&status=all'
/** Tirol's Verordnungen bring neither a Textgegenüberstellung nor stages a harness reads. */
const LANDS = (['vbg', 'ooe', 'sbg', 'w', 'bgld', 'noe', 'stmk'] as LandCode[]).filter((l) => !LAND_DRAFTS_CLOSED.includes(l))
const PAUSE_MS = Math.ceil(60_000 / (RATE_RULES.landDraft.perMinute * 0.8))
/** A draft's part of the Landtag is read behind its answer, so the second or third one has it. */
const PASSES = 8
const HTTP = { script: 'harness/land-population', attempts: 3, backoffMs: () => 30_000, retryOnHttpError: true, timeoutMs: 90_000 }

type Item = LaenderResponse['items'][number]
const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')
const fileOf = (dir: string, path: string) => `${dir}/${sha1(path)}.json`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const pathOf = (item: Item) => `/api/laender/${item.land}/${encodeURIComponent(item.id.slice(item.id.indexOf('-') + 1))}`
const isWhole = (detail: LandDraftDetail) => detail.chainGap?.kind !== 'unavailable'

for (const dir of [SERVER, KEPT]) mkdirSync(dir, { recursive: true })
if (existsSync(NEW) && statSync(NEW).birthtime.toDateString() !== new Date().toDateString()) rmSync(NEW, { recursive: true })
mkdirSync(NEW, { recursive: true })

const list = await getJson<LaenderResponse>(`${site}${LIST_PATH}`, HTTP)
const notRead = list.sources.filter((s) => LANDS.includes(s.land) && s.state !== 'ok')
if (notRead.length) {
  console.error(`ABBRUCH: Die Liste hat ${notRead.map((s) => `${s.land} (${s.state})`).join(', ')} nicht gelesen. Nichts geschrieben; später noch einmal.`)
  process.exit(1)
}
const items = list.items.filter((i) => LANDS.includes(i.land)).sort((a, b) => LANDS.indexOf(a.land) - LANDS.indexOf(b.land))

let fetched = 0
const linkedNow = new Set<string>()
const documents = landDocuments({ keepIn: '.harness-cache/land-guard-docs', cachedOnly: false, linkedNow })
const documentsFailed: string[] = []
/** Every document a harness reads of the draft: the Land's own and those of its stages, never a Stellungnahme. */
async function keepDocuments(item: Item, detail: LandDraftDetail): Promise<void> {
  const urls = [...detail.draft.documents.map((d) => d.url), ...(detail.procedure ?? []).flatMap((s) => (s.url ? [s.url] : []))].filter(linkedNowOnly)
  for (const url of urls) {
    linkedNow.add(url)
    // One the Land does not hold, or one that failed: the harness says so at its draft.
    if (!documents.has(url)) await documents.bytesOf(url).catch((err) => documentsFailed.push(`${item.id}: ${String(err)}`))
  }
}

let waiting = items
for (let pass = 1; waiting.length && pass <= PASSES; pass++) {
  if (pass > 1) console.log(`${pass}. Durchgang: ${waiting.length} Entwürfe, deren Landtag die Seite noch liest`)
  const unread: Item[] = []
  for (const [n, item] of waiting.entries()) {
    const file = fileOf(NEW, pathOf(item))
    const stored = pass === 1 && item.land !== 'vbg' && existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as LandDraftDetail) : null
    let detail = stored
    if (!detail || !isWhole(detail)) {
      detail = await getJson<LandDraftDetail>(`${site}${pathOf(item)}`, HTTP)
      writeFileSync(file, JSON.stringify(detail))
      fetched++
      await sleep(PAUSE_MS)
    }
    await keepDocuments(item, detail)
    if (!isWhole(detail)) unread.push(item)
    if ((n + 1) % 25 === 0) console.log(`${n + 1} von ${waiting.length}`)
  }
  waiting = unread
}
if (documentsFailed.length) console.log(`Dokumente, die nicht kamen:\n${documentsFailed.join('\n')}`)
if (waiting.length) {
  console.error(`ABBRUCH: ${waiting.length} Entwürfe nach ${PASSES} Durchgängen noch ohne ihren Landtag (${waiting.map((i) => i.id).join(', ')}). Die Antworten liegen in ${NEW}; ein zweiter Lauf am selben Tag fragt nur diese und Vorarlbergs Entwürfe.`)
  process.exit(1)
}

const listFile = fileOf(SERVER, LIST_PATH)
const keptFile = `${KEPT}/items.json`
const kept = (existsSync(keptFile) ? JSON.parse(readFileSync(keptFile, 'utf8')) : []) as Item[]
const before = existsSync(listFile) ? (JSON.parse(readFileSync(listFile, 'utf8')) as LaenderResponse).items : []
const known = new Set([...list.items, ...kept].map((i) => i.id))
const left = before.filter((i) => LANDS.includes(i.land) && TGU_LANDS.includes(i.land) && !known.has(i.id))
writeFileSync(keptFile, JSON.stringify([...kept, ...left]))
cpSync(NEW, SERVER, { recursive: true })
writeFileSync(listFile, JSON.stringify(list))
rmSync(NEW, { recursive: true })
console.log(`Liste vom ${new Date().toISOString().slice(0, 10)}: ${items.length} Entwürfe (${LANDS.join(', ')}), ${fetched} Antworten und ${documents.fetched.length} Dokumente in diesem Lauf geholt; nicht mehr gelistet und behalten: ${left.map((i) => i.id).join(', ') || 'keiner'}`)
