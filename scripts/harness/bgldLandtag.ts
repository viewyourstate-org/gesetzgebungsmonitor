#!/usr/bin/env vite-node
/**
 * Burgenland's drafts in the Landtag's register (27.12.2026): which draft
 * finds its Regierungsvorlage by the production's rules
 * (`server/utils/laender/bgldLandtag.ts`), and whether both of them agree.
 *
 *   pnpm harness:bgld-landtag -- [--fill] [--texts <n>] [--details <dir>] [--cache <dir>] [--out <file>]
 *
 * THE FILL (`--fill`). The register's view „nach Zahl" of the XXIII. and the
 * XXII. period, every page, and the item of every Regierungsvorlage whose
 * Betreff is a law's; one request every five seconds, the production's pace.
 * Each answer lands in the cache directory (default
 * `$HARNESS_CACHE/bgld-landtag`) and is not asked again. The drafts and
 * RIS's index are `pnpm harness:bgld-archive -- --fill`'s. Without `--fill`
 * the run asks nothing and says what is missing.
 *
 * THE MEASUREMENT:
 *  - what the parser reads of each Vorlage: text, committee, report, vote,
 *    text as passed, motions — and by number each one it could not read;
 *  - every law of the Landesgesetzblatt that RIS routes to a
 *    Regierungsvorlage since the register is read (`completeFrom`), against
 *    the report's number: is its Vorlage there, with the same day of the
 *    Beschluss and the same matter;
 *  - the join by title (`bgldFindsByTitle`) against the join by the report,
 *    on every draft that has both: the same Vorlage, another, or none.
 * The TSV (`--out`, default `<cache>/way.tsv`) holds every draft with its
 * Vorlage by either way, to be read by hand.
 *
 * THE COMPARISON (`--details <dir>`) writes every draft with its way as the
 * page's own record, in the shape `landStations.ts` reads with `--server
 * <dir> --land bgld`: Entwurf → Regierungsvorlage and Regierungsvorlage →
 * Plenarfassung. `--texts <n>` takes a fixed random sample of n of them and,
 * with `--fill`, fetches their documents into that harness's cache at the
 * same pace.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LandConsultation } from '../../shared/types'
import { todayIso } from '../../shared/utils/format'
import { bgldArchiveUrl, parseBgldPage } from '../../server/utils/laender/burgenland'
import { bgldStands } from '../../server/utils/laender/bgldKundmachung'
import { BGLD_PERIODS, bgldItemUrl } from '../../server/utils/laender/antraege/burgenland'
import type { AntragFetch } from '../../server/utils/laender/antraege/common'
import { bgldFindsByTitle, bgldRegisterReads, bgldVorlageOfLaw, bgldWayOf, readBgldVorlagen, type BgldRegister } from '../../server/utils/laender/bgldLandtag'
import { lawDecidedAt, matchLgbl, sameMatter, type LgblEntry } from '../../server/utils/laender/lgblSearch'
import { argFlag, argPair } from '../lib/args'
import { getBytes, getText } from '../lib/http'

const root = process.env.HARNESS_CACHE ?? '.harness-cache'
const cache = argPair('cache') ?? join(root, 'bgld-landtag')
const out = argPair('out') ?? join(cache, 'way.tsv')
const fill = argFlag('fill')
mkdirSync(cache, { recursive: true })
const script = 'harness/bgldLandtag'

/** The production's pace for this host (`BGLD_LANDTAG_PACER`). */
const PACE_MS = 5_000
let last = 0
async function turn(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, last + PACE_MS - Date.now())))
  last = Date.now()
}
class NotOnDisk extends Error {}

/** The production's reads over the disk: a view's pages in the order they are turned, an item by its document id. */
const pages = new Map<string, number>()
const fetchKept: AntragFetch = {
  async text(url, init) {
    const unid = /documentId=([0-9A-F]{32})/.exec(url)?.[1]
    const view = /\/(VorlZahl_GP[IVXL]+)\.xsp/.exec(url)?.[1] ?? ''
    if (!unid) pages.set(view, (pages.get(view) ?? 0) + 1)
    const path = join(cache, unid ? `item-${unid}.html` : `${view}-${String(pages.get(view)).padStart(2, '0')}.html`)
    if (existsSync(path)) return readFileSync(path, 'utf8')
    if (!fill) throw new NotOnDisk(path)
    await turn()
    const html = await getText(url, { script, attempts: 2, backoffMs: () => 10_000, timeoutMs: 30_000, ...(init?.form ? { method: 'POST' as const, form: init.form } : {}) })
    writeFileSync(path, html)
    return html
  },
}

const register: BgldRegister = await readBgldVorlagen(bgldRegisterReads(fetchKept))
const { vorlagen } = register
console.log(`Register seit ${register.completeFrom}: ${vorlagen.length} Regierungsvorlagen mit einem Gesetz (${BGLD_PERIODS.map((p) => `${p.name}: ${vorlagen.filter((v) => v.period === p.name).length}`).join(', ')})`)
const passed = vorlagen.filter((v) => v.decision)
const count = (what: string, of: readonly unknown[], n: number) => console.log(`  ${what}: ${n} von ${of.length}`)
count('Text der Vorlage', vorlagen, vorlagen.filter((v) => v.text).length)
count('beschlossen', vorlagen, passed.length)
count('  mit Abstimmung', passed, passed.filter((v) => v.decision!.vote).length)
count('  mit beschlossenem Text', passed, passed.filter((v) => v.decision!.text).length)
count('  mit Ausschussbericht', passed, passed.filter((v) => v.report).length)
console.log(`  Abänderungsanträge im Plenum: ${vorlagen.flatMap((v) => v.motions).length}`)
for (const v of vorlagen) {
  const lacks = [!v.text && 'Text der Vorlage', !v.committee && 'Ausschuss', v.decision && !v.decision.vote && 'Abstimmung', v.decision && !v.decision.text && 'beschlossener Text'].filter(Boolean)
  if (lacks.length) console.log(`    ${v.number} ohne ${lacks.join(', ')}: ${bgldItemUrl(v.unid)}`)
}

const saved = <T>(file: string) => JSON.parse(readFileSync(join(root, 'bgld-archive', file), 'utf8')) as T
const index = saved<LgblEntry[]>('ris-lgbl-index.json')
const byNr = new Map(index.map((e) => [e.nr, e]))
const laws = index.filter((e) => e.meta?.vorlage && (lawDecidedAt(e) ?? '') >= register.completeFrom)
const joined = laws.flatMap((law) => {
  const v = bgldVorlageOfLaw(law, register)
  if (!v) console.log(`    ohne Vorlage: ${law.nr}, RIS nennt Regierungsvorlage ${law.meta!.vorlage}, Ausschussbericht ${law.meta!.ausschuss ?? 'keinen'}: ${law.titel.slice(0, 120)}`)
  return v ? [{ law, v }] : []
})
count('Gesetze über den Ausschussbericht verbunden', laws, joined.length)
for (const { law, v } of joined) {
  if (v.decision?.date !== lawDecidedAt(law)) console.log(`    anderer Tag: ${law.nr} ${lawDecidedAt(law)}, ${v.number} ${v.decision?.date ?? 'ohne Beschluss'}`)
  if (!sameMatter(v.title, law.titel)) console.log(`    anderer Titel: ${law.nr} „${law.titel.slice(0, 100)}", ${v.number} „${v.title.slice(0, 100)}"`)
}

const today = todayIso()
const seen = new Set<string>()
const entries = Array.from({ length: Number(today.slice(0, 4)) - 2020 }, (_, i) => 2021 + i)
  .flatMap((year) => saved<string[]>(`archive-${year}-gesetz.json`).flatMap((html) => parseBgldPage(html, bgldArchiveUrl(year, 'gesetz'), 'gesetz')))
  .filter((e) => !seen.has(e.draft.id) && !!seen.add(e.draft.id))
const stands = bgldStands(entries, index, today)
const found = matchLgbl(entries.map((e) => e.draft), index, today)
const drafts: LandConsultation[] = entries.map((e) => {
  const search = found.get(e.draft.id)
  return { ...e.draft, active: false, stage: e.outcome ? stands[e.draft.id]!.stage : search?.state === 'gefunden' ? search.stage : null }
})
const finds = bgldFindsByTitle(drafts, register)
const n: Record<string, number> = {}
const rows = [['Frist', 'Bericht', 'Titel', 'Tage', 'Station', 'LGBl', 'Titel Entwurf', 'Titel Vorlage', 'id'].join('\t')]
const ways = drafts.filter((d) => d.deadline! >= register.completeFrom).map((d) => {
  const law = d.stage && d.stage !== 'unknown' && d.stage.via !== 'suche' && d.stage.detail ? byNr.get(d.stage.detail) : undefined
  const byReport = law ? bgldVorlageOfLaw(law, register) : null
  const find = finds.get(d.id)!
  const byTitle = find.state === 'gefunden' ? find.vorlage : null
  const verdict = byReport
    ? byTitle ? (byTitle.unid === byReport.unid ? 'beide gleich' : 'TITEL ANDERS') : `nur Bericht (Titel: ${find.state})`
    : `${law ? 'LGBl ohne Bericht' : 'ohne Zeile des Landes'}, Titel: ${find.state}`
  n[verdict] = (n[verdict] ?? 0) + 1
  const way = bgldWayOf(d, register, finds, index)
  const v = byReport ?? byTitle
  const stage = way.chain?.stage
  rows.push([d.deadline, byReport?.number ?? '', byTitle?.number ?? find.state, v ? String(Math.round((Date.parse(v.filed) - Date.parse(d.deadline!)) / 86_400_000)) : '', stage?.station ?? way.gap?.kind ?? '', stage?.detail ?? '', d.title, v?.title ?? '', d.id].join('\t'))
  return { draft: d, ...way }
})
console.log(`\n${ways.length} Gesetzesentwürfe mit Frist seit ${register.completeFrom}:`)
for (const [k, c] of Object.entries(n)) console.log(`  ${k}: ${c}`)
count('mit ihrem Weg durch den Landtag', ways, ways.filter((w) => w.chain).length)
writeFileSync(out, `${rows.join('\n')}\n`)
console.log(`Alle Entwürfe: ${out}`)

const details = argPair('details')
if (details) {
  mkdirSync(details, { recursive: true })
  const sha1 = (text: string) => createHash('sha1').update(text).digest('hex')
  const sample = argPair('texts')
  const withWay = ways.flatMap(({ draft, chain }) => (chain ? [{ draft: { ...draft, stage: chain.stage }, chain }] : []))
  const chosen = sample ? withWay.sort((a, b) => sha1(a.draft.id).localeCompare(sha1(b.draft.id))).slice(0, Number(sample)) : withWay
  const DOCS = '.harness-cache/land-stations-docs'
  mkdirSync(DOCS, { recursive: true })
  for (const { draft, chain } of chosen) {
    const rv = chain.procedure.find((s) => s.station === 'rv')?.url
    const plenum = chain.procedure.find((s) => s.station === 'parlament')?.url
    const own = draft.documents.map((d) => d.url)
    if (fill) for (const url of [...own.slice(0, 1), rv, plenum]) {
      if (!url || [DOCS, '.harness-cache/bgld-archive/docs', '.harness-cache/land-guard-docs', '.cache/eu-laender/docs'].some((dir) => existsSync(join(dir, `${sha1(url)}.pdf`)))) continue
      await turn()
      writeFileSync(join(DOCS, `${sha1(url)}.pdf`), await getBytes(url, { script, attempts: 2, backoffMs: () => 10_000, timeoutMs: 60_000 }))
    }
    const record = { draft, statements: null, statementsUrl: null, statementsGap: null, filing: { kind: 'document' as const }, summary: null, procedure: chain.procedure, landtag: chain.landtag, retentionNote: null, listUrl: '' }
    const comparisons = [...(rv ? [['entwurf', 'rv']] : []), ...(rv && plenum ? [['rv', 'plenum']] : [])]
    writeFileSync(join(details, `${sha1(`/api/laender/bgld/${draft.id.slice('bgld-'.length)}`)}.json`), JSON.stringify({ ...record, comparisons }))
  }
  writeFileSync(join(details, `${sha1('/api/laender?gp=XXVIII&status=all')}.json`), JSON.stringify({ items: chosen.map((c) => c.draft), sources: [] }))
  console.log(`${chosen.length} Entwürfe für landStations.ts: ${details}`)
}
