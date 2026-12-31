#!/usr/bin/env vite-node
/**
 * „In … d.B. enthalten" over the measured periods: every draft without a
 * linked Regierungsvorlage whose Gesetzestext stands in the Vorlage of
 * other drafts, through the production rule
 * (`server/utils/parliament/heldInRv.ts`, `buildHeldIndex`), and the table
 * the site reads for the closed periods, `shared/utils/heldInRvTable.ts`
 * (31.12.2026).
 *
 *     pnpm corpus:rv-enthalten                     # all three periods, the report alone
 *     pnpm corpus:rv-enthalten -- --write          # … and the table
 *
 * READS `.cache/begutachtung-skipped`, the lists, records and Gesetzestexte
 * `begutachtungSkipped.ts` and `meAntragJoin.ts` leave there. Run those two
 * first (`meAntragTable.ts`, „To refresh"): a draft's text is taken from
 * their cache alone, where it lies for every draft, read from RIS where
 * Parliament has a PDF alone; a Vorlage's text they did not need is fetched
 * from Parliament and put beside the others.
 *
 * RE-RUN when a period closes, and read every accepted draft by hand before
 * `--write`: the running period is matched live (`namedInRvIndex.ts`), a
 * closed one stands on this table alone.
 *
 * THE FALSE SIDE is printed with it: every pair of a draft and a Vorlage it
 * is not linked to, drafts with a Vorlage of their own included, that the
 * rule would accept, and what the sibling rule turned away.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { DraftSummary, HeldInRv } from '../../shared/types'
import { todayIso } from '../../shared/utils/format'
import { draftFristStart } from '../../shared/utils/fristStart'
import { antragPathFor, carriesDraft } from '../../shared/utils/motionPath'
import formulaeList from '../../shared/data/law-text-formulae.json'
import { gesetzestextIsPdfOnly, gesetzestextLink, lawTextShingles, plainLawText, type LawTextShingles } from '../../server/utils/lawtext/textMatch'
import { findRvLinks, parseStages, type RawDocumentGroup, type RawStage } from '../../server/utils/parliament/detailJson'
import { dedupeDraftList } from '../../server/utils/parliament/draftList'
import { buildHeldIndex, type HeldCandidate, type HeldIndexInput } from '../../server/utils/parliament/heldInRv'
import { absolutizeUrl } from '../../server/utils/parliament/htmlText'
import { mapVorlageRow } from '../../server/utils/parliament/list101'
import { mapDraftRow } from '../../server/utils/parliament/list81'
import type { LinkedDraft, WitnessVorlage } from '../../server/utils/parliament/namedInRv'
import { decodeHtml } from '../../server/utils/upstream/decodeHtml'
import { upstreamBytes } from '../../server/utils/upstream/fetch'
import { argFlag } from '../lib/args'
import { cachedJson } from '../lib/diskCache'
import { PARLIAMENT as BASE, getJson, scriptUserAgent } from '../lib/http'

const SCRIPT = 'corpus/rvEnthalten'
const GPS = ['XXVI', 'XXVII', 'XXVIII'] as const
const CACHE = join('.cache', 'begutachtung-skipped')
const OUT = join('shared', 'utils', 'heldInRvTable.ts')
const CONCURRENCY = 4
const FORMULAE: ReadonlySet<number> = new Set(formulaeList as number[])
const http = { script: SCRIPT, attempts: 3, backoffMs: (n: number) => 500 * n, timeoutMs: 20_000 }

interface Detail {
  content?: {
    stages?: RawStage[] | null
    documents?: RawDocumentGroup[] | null
    preconst?: { gp_code?: string | null; ityp?: string | null; inr?: number | string | null; zitation?: string | null; betreff?: string | null }[] | null
  }
}
const detail = (gp: string, ityp: string, inr: number) =>
  cachedJson<Detail>(join(CACHE, gp, `${ityp}-${inr}.json`), () => getJson<Detail>(`${BASE}/gegenstand/${gp}/${ityp}/${inr}?json=True`, http))

const list = async (gp: string, file: string): Promise<unknown[][]> =>
  ((JSON.parse(await readFile(join(CACHE, gp, file), 'utf8')) as { rows?: unknown[][] }).rows ?? []).filter((r) => Array.isArray(r) && r[0] === gp)
const draftsOf = async (gp: string): Promise<DraftSummary[]> => dedupeDraftList((await list(gp, 'list81.json')).map(mapDraftRow))

/** The cached plain text as shingles; null where none is there or the file is empty. */
async function cachedShingles(gp: string, name: string): Promise<LawTextShingles | null> {
  const text = await readFile(join(CACHE, gp, 'text', `${name}.txt`), 'utf8').catch(() => '')
  return text ? lawTextShingles(text, FORMULAE) : null
}

async function vorlageText(v: WitnessVorlage, det: Detail): Promise<LawTextShingles | null> {
  const kept = await cachedShingles(v.gp, `I-${v.inr}`)
  if (kept) return kept
  const link = gesetzestextLink(det.content?.documents as Parameters<typeof gesetzestextLink>[0])
  const url = link ? absolutizeUrl(link) : null
  if (!url) return null
  const body = await upstreamBytes(url, { timeoutMs: 30_000, retries: 2, userAgent: scriptUserAgent(SCRIPT), maxBytes: Number.POSITIVE_INFINITY })
  const text = plainLawText(decodeHtml(body.bytes, /charset=([\w-]+)/i.exec(body.contentType ?? '')?.[1]))
  if (!text) return null
  await writeFile(join(CACHE, v.gp, 'text', `I-${v.inr}.txt`), text)
  return lawTextShingles(text, FORMULAE)
}

const table: Record<string, Record<number, HeldInRv>> = {}
let whole = true
for (const gp of GPS) {
  const drafts = await draftsOf(gp)
  const vorlagen: WitnessVorlage[] = (await list(gp, 'list101-rv.json')).map(mapVorlageRow)
    .map((v) => ({ gp: v.gp, inr: v.inr, citation: v.citation, date: v.date, url: v.parliamentUrl }))
  const byInr = new Map(drafts.map((d) => [d.inr, d]))
  const links = new Map<number, { gp: string; inr: number }[]>()
  for (const d of drafts) links.set(d.inr, findRvLinks(parseStages((await detail(gp, 'ME', d.inr)).content?.stages)).map((l) => ({ gp: l.gp, inr: l.inr })))
  const linkedDraftsOf = (v: WitnessVorlage, det: Detail): LinkedDraft[] => {
    const named: LinkedDraft[] = (det.content?.preconst ?? [])
      .filter((p) => p?.ityp === 'ME' && p.gp_code && p.inr != null)
      .map((p) => ({ gp: String(p.gp_code), inr: Number(p.inr), citation: String(p.zitation ?? `${p.inr}/ME`), title: String(p.betreff ?? '') }))
    for (const d of drafts) {
      if (links.get(d.inr)?.some((l) => l.gp === v.gp && l.inr === v.inr) && !named.some((n) => n.gp === d.gp && n.inr === d.inr)) {
        named.push({ gp: d.gp, inr: d.inr, citation: d.citation, title: d.title })
      }
    }
    return named
  }
  const read: Omit<HeldIndexInput, 'candidates'> = {
    vorlagen,
    readDraft: async (g, inr) => ({
      text: await cachedShingles(g, `ME-${inr}`),
      fromRis: gesetzestextIsPdfOnly((await detail(g, 'ME', inr)).content?.documents as Parameters<typeof gesetzestextIsPdfOnly>[0]),
    }),
    readVorlage: async (v) => {
      const det = await detail(v.gp, 'I', v.inr)
      return { text: await vorlageText(v, det), linkedDrafts: linkedDraftsOf(v, det) }
    },
    startOf: (l) => {
      const d = l.gp === gp ? byInr.get(l.inr) : undefined
      return d ? draftFristStart(d) : null
    },
    limit: CONCURRENCY,
  }
  const candidate = (d: DraftSummary): HeldCandidate[] => {
    const start = draftFristStart(d)
    return start ? [{ gp: d.gp, inr: d.inr, start, deadline: d.deadline }] : []
  }
  const today = todayIso()
  // The measured table of motions: the script runs without the server's live match.
  const open = drafts.filter((d) => !links.get(d.inr)?.length && !carriesDraft(antragPathFor(gp, d.inr)) && d.deadline !== null && d.deadline < today)

  const result = await buildHeldIndex({ ...read, candidates: open.flatMap(candidate) })
  whole &&= result.complete
  table[gp] = result.held
  console.log(`\nGP ${gp}: ${open.length} Entwürfe ohne Vorlage und ohne Antrag, der sie trägt, ${vorlagen.length} Vorlagen, ohne lesbaren Gesetzestext: ${result.unread.join(', ') || 'keine'}${result.complete ? '' : ' – UNVOLLSTÄNDIG'}`)
  for (const [inr, h] of Object.entries(result.held).sort(([a], [b]) => Number(a) - Number(b))) {
    const d = byInr.get(Number(inr))!
    console.log(`  ${d.citation} ${Math.round(h.draftShare * 100)} % in ${h.rv.citation} (${h.rv.date}; Frist ${d.deadline})${h.draftSource ? ' [RIS]' : ''}, verknüpft: ${h.linkedDrafts.map((l) => l.citation).join(', ') || 'keiner'} — ${d.title}`)
  }
  for (const s of result.siblings) console.log(`  – ${s.inr}/ME ${Math.round(s.draftShare * 100)} % in ${s.vorlage}: der Text steht auch im verknüpften ${s.sibling}`)

  // The false side: the drafts with a Vorlage, a motion or a running Frist of their own.
  const others = await buildHeldIndex({ ...read, candidates: drafts.filter((d) => !open.includes(d)).flatMap(candidate) })
  console.log(`  Gegenprobe, ${drafts.length - open.length} übrige Entwürfe: ${Object.entries(others.held).map(([inr, h]) => `${inr}/ME ${Math.round(h.draftShare * 100)} % in ${h.rv.citation}`).join('; ') || 'kein Treffer'}`)
  for (const s of others.siblings) console.log(`  – ${s.inr}/ME ${Math.round(s.draftShare * 100)} % in ${s.vorlage}: der Text steht auch im verknüpften ${s.sibling}`)
}

if (argFlag('write')) {
  if (!whole) throw new Error('Nicht geschrieben: Ein Text war nicht abzurufen.')
  /** A single-quoted TS string literal — the repo's lint style. */
  const lit = (x: string): string => `'${x.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
  const row = (inr: string, h: HeldInRv) =>
    `    ${inr}: { rv: { gp: ${lit(h.rv.gp)}, inr: ${h.rv.inr}, citation: ${lit(h.rv.citation)}, url: ${lit(h.rv.url)}, date: ${lit(h.rv.date)} }, draftShare: ${h.draftShare}, ` +
    `linkedDrafts: [${h.linkedDrafts.map((l) => `{ gp: ${lit(l.gp)}, inr: ${l.inr}, citation: ${lit(l.citation)}, title: ${lit(l.title)} }`).join(', ')}]${h.draftSource ? ", draftSource: 'ris'" : ''} },`
  await writeFile(OUT, `/**
 * GENERATED by \`scripts/corpus/rvEnthalten.ts\` — do not edit by hand;
 * re-run it when a period closes. What it holds and by which rule:
 * \`server/utils/parliament/heldInRv.ts\`.
 */
import type { HeldInRv } from '../types'

export const HELD_IN_RV: Readonly<Record<string, Readonly<Record<number, HeldInRv>>>> = {
${GPS.map((gp) => `  ${gp}: {\n${Object.entries(table[gp]!).sort(([a], [b]) => Number(a) - Number(b)).map(([inr, h]) => row(inr, h)).join('\n')}\n  },`).join('\n')}
}
`)
  console.log(`\n${OUT} geschrieben`)
}
