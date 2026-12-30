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
 * this stays below that, so a run takes 20 minutes, and longer where the
 * site has to read a Landtag first (Steiermark, 16 seconds a draft).
 *
 * The answers are kept in `server-neu` until every one is there, then copied
 * over the old ones with the list last, so an aborted run changes nothing and
 * a second one of the same day goes on where it stopped. A draft that has
 * left the list stays in the population (`land-guard-drafts/items.json`, as
 * `landGuard.ts` keeps them).
 *
 * Vorarlberg's documents are fetched here too: the Land allows them only
 * while an answer of the same run links them (`docs/decisions/foundations.md`,
 * 11.12.2026), and the harnesses run later. Every other PDF the harnesses
 * fetch themselves, on their first run without `--cached-only`.
 */
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import type { LaenderResponse, LandCode, LandDraftDetail } from '../../shared/types'
import { LAND_DRAFTS_CLOSED } from '../../shared/utils/laender'
import { landPdfBytes } from '../../server/utils/laender/texts/read'
import { RATE_RULES } from '../../server/utils/http/rateLimit'
import { argAssigned } from '../lib/args'
import { getJson } from '../lib/http'

const site = argAssigned('site')?.replace(/\/$/, '')
if (!site) {
  console.error('Usage: pnpm harness:land-population -- --site=<address of a running copy>')
  process.exit(1)
}

const SERVER = '.cache/eu-laender/server'
const NEW = '.cache/eu-laender/server-neu'
const KEPT = '.harness-cache/land-guard-drafts'
const DOCS = ['.harness-cache/land-guard-docs', '.cache/eu-laender/docs', '.harness-cache/land-stations-docs']
const LIST_PATH = '/api/laender?gp=XXVIII&status=all'
/** Tirol's Verordnungen bring neither a Textgegenüberstellung nor stages a harness reads. */
const LANDS = (['vbg', 'ooe', 'sbg', 'w', 'bgld', 'noe', 'stmk'] as LandCode[]).filter((l) => !LAND_DRAFTS_CLOSED.includes(l))
const PAUSE_MS = Math.ceil(60_000 / (RATE_RULES.landDraft.perMinute * 0.8))
const HTTP = { script: 'harness/land-population', attempts: 3, backoffMs: () => 30_000, retryOnHttpError: true, timeoutMs: 90_000 }

const sha1 = (s: string) => createHash('sha1').update(s).digest('hex')
const fileOf = (dir: string, path: string) => `${dir}/${sha1(path)}.json`
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

for (const dir of [SERVER, KEPT, ...DOCS]) mkdirSync(dir, { recursive: true })
if (existsSync(NEW) && statSync(NEW).birthtime.toDateString() !== new Date().toDateString()) rmSync(NEW, { recursive: true })
mkdirSync(NEW, { recursive: true })

const list = await getJson<LaenderResponse>(`${site}${LIST_PATH}`, HTTP)
const items = list.items.filter((i) => LANDS.includes(i.land)).sort((a, b) => LANDS.indexOf(a.land) - LANDS.indexOf(b.land))
let fetched = 0
for (const [n, item] of items.entries()) {
  const path = `/api/laender/${item.land}/${encodeURIComponent(item.id.slice(item.id.indexOf('-') + 1))}`
  const file = fileOf(NEW, path)
  if (!existsSync(file)) {
    writeFileSync(file, JSON.stringify(await getJson<LandDraftDetail>(`${site}${path}`, HTTP)))
    fetched++
    await sleep(PAUSE_MS)
  }
  if (item.land === 'vbg') {
    for (const doc of (JSON.parse(readFileSync(file, 'utf8')) as LandDraftDetail).draft.documents) {
      const name = `${sha1(doc.url)}.pdf`
      // An empty file is asked for again: the Land may have put the document there since.
      if (DOCS.some((dir) => existsSync(`${dir}/${name}`) && statSync(`${dir}/${name}`).size > 0)) continue
      writeFileSync(`${DOCS[0]}/${name}`, await landPdfBytes(doc.url))
      await sleep(1_000)
    }
  }
  if ((n + 1) % 25 === 0) console.log(`${n + 1} von ${items.length}`)
}

const listFile = fileOf(SERVER, LIST_PATH)
const keptFile = `${KEPT}/items.json`
const kept = (existsSync(keptFile) ? JSON.parse(readFileSync(keptFile, 'utf8')) : []) as LaenderResponse['items']
const before = existsSync(listFile) ? (JSON.parse(readFileSync(listFile, 'utf8')) as LaenderResponse).items : []
const known = new Set([...list.items, ...kept].map((i) => i.id))
const left = before.filter((i) => LANDS.includes(i.land) && !known.has(i.id))
writeFileSync(keptFile, JSON.stringify([...kept, ...left]))
cpSync(NEW, SERVER, { recursive: true })
writeFileSync(listFile, JSON.stringify(list))
rmSync(NEW, { recursive: true })
console.log(`Liste vom ${new Date().toISOString().slice(0, 10)}: ${items.length} Entwürfe (${LANDS.join(', ')}), ${fetched} Antworten in diesem Lauf geholt; nicht mehr gelistet und behalten: ${left.map((i) => i.id).join(', ') || 'keiner'}`)
