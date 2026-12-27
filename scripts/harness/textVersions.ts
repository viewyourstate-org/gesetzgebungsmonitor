#!/usr/bin/env vite-node
/**
 * The versions of an item's law text read from its report and its Beschluss
 * where Parliament's record lists none (27.12.2026,
 * `server/utils/parliament/textVersions.ts`): is the rule right where
 * Parliament's own list can answer, what does it say where there is none,
 * and is a text it calls unchanged really the same.
 *
 *   pnpm harness:text-versions \
 *     [--root <checkout>] [--gp XXVI,XXVII,XXVIII] [--texts] [--fill] [--out <file.tsv>]
 *
 * THE POPULATION: every Regierungsvorlage, Antrag and committee's motion of
 * the periods that the Nationalrat decided and whose record is on disk, read
 * where `committeeVote.ts` reads it.
 *
 * THE MEASUREMENT, through the production's readers:
 *  1. where Parliament lists the versions: the stations the rule finds
 *     without that list against the stations the list names, and the
 *     addresses: the committee's text is the one the report carries, the
 *     plenary's stands at the Beschluss the Verlauf links. Every one that
 *     differs is printed;
 *  2. where it does not: what the rule answers, by kind, and every item it
 *     has no answer for; and of both, every item the committee changed whose
 *     report carries no text;
 *  3. with `--texts`: where the plenary changed nothing by the rule, the text
 *     before it (the committee's where that changed it, else the item's own)
 *     against the text of the Beschluss, through the page's comparison
 *     (`compareStationPair`). Every pair with a § that differs is printed,
 *     to be read by eye: `--out` writes all of them.
 *
 * MEASURED: see the head of `textVersions.ts`, which states the figures.
 *
 * Cached only, but for `--fill`, which fetches the Beschlüsse and texts
 * `--texts` lacks, once each, into `<harness cache>/text-versions`.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ProcedureItemKind } from '../../shared/types'
import { summarizeDiff } from '../../server/utils/diff/lawDiff'
import { compareStationPair } from '../../server/utils/diff/stationPair'
import { findLawStations } from '../../server/utils/diff/stationDocuments'
import { parseLawUnits } from '../../server/utils/lawtext/lawUnits'
import { committeeChangedTextOf } from '../../server/utils/parliament/committeeAmendments'
import { reportItemOf } from '../../server/utils/parliament/committeeHearing'
import { namesItem } from '../../server/utils/parliament/committeeVote'
import { amendedStationsOf, type RawDocumentGroup, type RawPhase, type RawStage } from '../../server/utils/parliament/detailJson'
import { mainItemsOfReport, type ReportReference } from '../../server/utils/parliament/mergedInto'
import { lawTextGroupOf, versionListOf, versionRecordsOf, type VersionRecords, type VersionStep } from '../../server/utils/parliament/textVersions'
import { pageKindOf } from '../../server/utils/parliament/vorlageDetailAssembly'
import { argFlag, argPair } from '../lib/args'
import { pool } from '../lib/async'
import { getParliamentHtml, getText, PARLIAMENT } from '../lib/http'

const root = argPair('root') ?? '.'
const gps = (argPair('gp') ?? 'XXVI,XXVII,XXVIII').split(',').map((g) => g.trim().toUpperCase()).filter(Boolean)
const withTexts = argFlag('texts')
const fill = argFlag('fill')
const out = argPair('out')
const cache = join(process.env.HARNESS_CACHE ?? '.harness-cache', 'text-versions')
mkdirSync(cache, { recursive: true })
const http = { script: 'harness/textVersions', attempts: 3, backoffMs: (n: number) => n * 2_000 }

// ---------------------------------------------------------------------------
// The records on disk
// ---------------------------------------------------------------------------

interface ItemRecord {
  gp_code?: string
  ityp?: string
  inr?: number | string
  doktyp?: string
  update?: string
  phase?: RawPhase[] | null
  stages?: RawStage[] | null
  documents?: RawDocumentGroup[] | null
  reference?: ReportReference
  statements?: { documents?: RawDocumentGroup[] | null } | null
}

const records = new Map<string, ItemRecord>()
const keyOf = (gp: string, ityp: string, inr: number | string) => `${gp}-${ityp}-${Number(inr)}`

function readDir(dir: string, name: RegExp): void {
  if (!existsSync(dir)) return
  for (const file of readdirSync(dir)) {
    if (!name.test(file)) continue
    let content: ItemRecord | undefined
    try {
      const json = JSON.parse(readFileSync(join(dir, file), 'utf8')) as { content?: ItemRecord; value?: { content?: ItemRecord } }
      content = json.value?.content ?? json.content
    } catch {
      continue
    }
    if (!content?.doktyp || !content.gp_code || !content.ityp || content.inr == null) continue
    const key = keyOf(content.gp_code, content.ityp, content.inr)
    const held = records.get(key)
    if (!held || (content.update ?? '') > (held.update ?? '')) records.set(key, content)
  }
}
for (const gp of gps) {
  readDir(join(root, '.cache/anhoerungen', gp), /^(?:AB|RV)-\d+\.json$/)
  readDir(join(root, '.cache/begutachtung-skipped', gp), /^[AI]-\d+\.json$/)
  readDir(join(root, '.nuxt/cache/nitro/functions/gegenstand'), new RegExp(`^${gp}-(?:I|A)-\\d+\\.json$`))
}

/** A document or a record of Parliament, from the cache or, with `--fill`, once from upstream; null where it is not there. */
async function cached(path: string, load: (url: string) => Promise<string>): Promise<string | null> {
  const url = new URL(path, PARLIAMENT).href
  const file = join(cache, createHash('sha1').update(url).digest('hex'))
  if (existsSync(file)) return readFileSync(file, 'utf8')
  if (!fill) return null
  const body = await load(url)
  writeFileSync(file, body)
  return body
}

async function beschlussOf({ gp, inr }: VersionRecords['decision']): Promise<RawDocumentGroup | null | undefined> {
  const body = await cached(`/gegenstand/${gp}/BNR/${inr}?json=True`, (url) => getText(url, http))
  if (body === null) return undefined
  const { content } = JSON.parse(body) as { content?: ItemRecord }
  return content?.ityp === 'BNR' && Number(content.inr) === inr ? lawTextGroupOf(content.documents) : null
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

const count = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1)
const table = (title: string, m: Map<string, number>) => {
  console.log(`\n${title}`)
  for (const [k, n] of [...m].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${k}`)
}
const htmlOf = (group: RawDocumentGroup | null | undefined) => {
  const link = group?.documents?.find((d) => (d.type ?? '').toUpperCase() === 'HTML')?.link
  return link ? new URL(link, PARLIAMENT).pathname : null
}
const listedAs = (documents: RawDocumentGroup[], step: string) => documents.find((g) => (g.title ?? '').startsWith(step)) ?? null
const stationsDe = (stations: readonly string[] | null) => (stations === null ? 'keine Antwort' : stations.join(' + ') || 'unverändert')

interface Item {
  name: string
  kind: ProcedureItemKind
  content: ItemRecord
  ityp: 'A' | 'I'
  records: VersionRecords
  committee: VersionStep
}

const items: Item[] = []
const skipped = new Map<string, number>()
for (const content of records.values()) {
  const { gp_code: gp, ityp, inr } = content
  if (ityp !== 'A' && ityp !== 'I') continue
  const kind = pageKindOf(ityp, content.doktyp)
  const of = kind && versionRecordsOf(content, kind)
  if (!of) continue
  const ref = of.reportUrl ? reportItemOf(of.reportUrl) : null
  const report = ref ? records.get(keyOf(ref.gp, 'I', ref.inr)) : null
  if (of.reportUrl && !report) {
    count(skipped, `${kind}: Bericht nicht auf der Platte`)
    continue
  }
  const onItem = report && namesItem(mainItemsOfReport(report.reference), { gp: gp!, ityp, inr: Number(inr) })
  const committee: VersionStep = !of.reportUrl
    ? { changed: false, text: null }
    : onItem ? { changed: committeeChangedTextOf(report.stages), text: lawTextGroupOf(report.documents) } : { changed: null, text: null }
  items.push({ name: `${Number(inr)}${ityp === 'A' ? '/A' : ' d.B.'} ${gp}`, kind, content, ityp, records: of, committee })
}
console.log(`${items.length} beschlossene Vorlagen und Anträge (${gps.join(', ')})`)
if (skipped.size) table('Nicht gemessen', skipped)

const listed = items.filter((i) => Array.isArray(i.content.statements?.documents))
const unlisted = items.filter((i) => !Array.isArray(i.content.statements?.documents))

// 1. Against Parliament's own list. The plenary's text is not asked for here: its address is.
const agreement = new Map<string, number>()
const addresses = new Map<string, number>()
const apart: string[] = []
for (const { name, kind, content, committee, records: of } of listed) {
  const documents = content.statements!.documents!
  const plenary = { changed: of.changedInPlenary, text: listedAs(documents, 'Geändert im Plenum') ?? { documents: [] } }
  const said = stationsDe(amendedStationsOf(versionListOf(committee, plenary)))
  const theirs = stationsDe(amendedStationsOf(documents))
  count(agreement, `${kind}: ${said === theirs ? 'gleich' : 'anders'}`)
  if (said !== theirs) apart.push(`  ${name}: Liste „${theirs}", Regel „${said}"`)
  const inCommittee = htmlOf(listedAs(documents, 'Geändert im Ausschuss'))
  if (inCommittee && committee.text) count(addresses, `Ausschuss: ${inCommittee === htmlOf(committee.text) ? 'dieselbe Adresse wie beim Bericht' : `eine andere (${name})`}`)
  const inPlenary = htmlOf(listedAs(documents, 'Geändert im Plenum'))
  if (inPlenary) count(addresses, `Plenum: ${inPlenary.includes(`/${of.decision.gp}/BNR/${of.decision.inr}/`) ? 'steht beim Beschluss aus dem Verlauf' : `steht woanders (${name})`}`)
}
table(`1. Mit Liste des Parlaments: ${listed.length}`, agreement)
if (apart.length) console.log(`Verschieden:\n${apart.join('\n')}`)
table('Adressen', addresses)

// 2. Without a list.
const answers = new Map<string, number>()
const open: string[] = []
const read = await pool(unlisted, 3, async (item) => {
  const { records: of, committee } = item
  // Asked for the text only where the page asks for it, and for the third part.
  const beschluss = of.changedInPlenary || withTexts ? await beschlussOf(of.decision) : null
  return { item, beschluss, versions: versionListOf(committee, { changed: of.changedInPlenary, text: beschluss ?? null }) }
})
for (const { item, beschluss, versions } of read) {
  const { name, kind, records: of } = item
  if (of.changedInPlenary && beschluss === undefined) {
    count(answers, `${kind}: Beschluss nicht auf der Platte (--fill)`)
    continue
  }
  count(answers, `${kind}: ${stationsDe(amendedStationsOf(versions))}`)
  if (versions === null) open.push(name)
}
table(`2. Ohne Liste: ${unlisted.length}`, answers)
if (open.length) console.log(`Keine Antwort: ${open.join(', ')}`)
// With and without a list: Parliament's own leaves the committee's text out there too.
const missing = items.filter(({ committee }) => committee.changed && !committee.text)
if (missing.length) console.log(`Vom Ausschuss geändert, sein Bericht ohne Gesetzestext: ${missing.map((i) => i.name).join(', ')}`)

// 3. The text before the plenary against the Beschluss, where the rule says the plenary changed nothing.
if (withTexts) {
  const results = new Map<string, number>()
  const lines: string[] = []
  const tsv = ['Gegenstand\tArt\tText davor\tParagraphen\tverändert\tredaktionell\tneu\tentfallen\tdavor\tBeschluss']
  await pool(read.filter(({ item }) => !item.records.changedInPlenary), 3, async ({ item, beschluss }) => {
    const { name, kind, committee, content, ityp } = item
    const before = committee.changed ? htmlOf(committee.text) : findLawStations(content, ityp).get(ityp === 'A' ? 'antrag' : 'rv')?.html ?? null
    const after = htmlOf(beschluss)
    const [fromHtml, toHtml] = await Promise.all([before, after].map((path) => path && cached(path, (url) => getParliamentHtml(url, http))))
    if (!fromHtml || !toHtml) {
      const here = before && (after || beschluss === undefined)
      return void count(results, `${kind}: ${here ? 'nicht auf der Platte (--fill)' : `kein Text beim Parlament (${name})`}`)
    }
    const pair = compareStationPair(parseLawUnits(fromHtml), parseLawUnits(toHtml), { from: 'ausschuss', to: 'plenum', bundled: false, rvCount: 1 }, null)
    if (pair.refused) return void count(results, `${kind}: nicht vergleichbar (${pair.refused}, ${name})`)
    const { total, unchanged, changed, editorial, inserted, removed } = summarizeDiff(pair.diff.units)
    count(results, `${kind}: ${unchanged === total ? 'gleich' : 'verschieden'}`)
    if (unchanged !== total) lines.push(`  ${name}: ${changed} verändert, ${editorial} redaktionell, ${inserted} neu, ${removed} entfallen von ${total}`)
    tsv.push([name, kind, committee.changed ? 'Ausschuss' : 'eingebracht', total, changed, editorial, inserted, removed, before, after].join('\t'))
  })
  table('3. Vom Nationalrat nicht geändert: der Text davor gegen den Beschluss', results)
  if (lines.length) console.log(`Verschieden:\n${lines.sort().join('\n')}`)
  if (out) writeFileSync(out, `${tsv.join('\n')}\n`)
}
