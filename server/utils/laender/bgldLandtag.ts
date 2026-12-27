/**
 * What became of a Burgenland draft in the Landtag (27.12.2026): its
 * Regierungsvorlage, the committee and its report, the vote and the text the
 * Landtag passed, read off the Landtag's register, whose views and items the
 * motions' reader reads too (`antraege/burgenland.ts`: the pages, the
 * paging, the timeline).
 *
 * Pure: no Nitro, so the tests and `pnpm harness:bgld-landtag` run it. What
 * is asked, when and at which pace: `sources.ts` and `bgldLandtagStore.ts`.
 */
import type { LandAnnexRef, LandChainGap, LandConsultation, LandDraftDetail, LandLandtag, LandProcedureStep, LandStage } from '#shared/types'
import { formatDateDe } from '#shared/utils/format'
import { gapDe } from '#shared/utils/gaps'
import { landDocumentName } from './documentName'
import { LandEntryError, LandSourceError } from './gate'
import { BGLD_KLUBS, BGLD_PERIODS, bgldItemUrl, bgldSteps, bgldViewPages, isBgldOldPageForm, VORLAGE_KIND, type BgldRow, type BgldStep } from './antraege/burgenland'
import type { AntragFetch } from './antraege/common'
import { isLawEntry } from './landLaws'
import { lawDecidedAt, lgblWords, type LgblEntry } from './lgblSearch'
import { motionLabel } from './motionLabel'
import { UpstreamHttpError } from '../upstream/fetch'

export interface BgldDocument {
  label: string
  url: string
}

/** A motion to change the text, moved in the plenary, as the register files it under „Behandlung im Landtag". */
export interface BgldMotion {
  date: string
  /** The Klub that moved it, where the register names one of the Klubs. */
  club: string | null
  /** „mehrheitlich abgelehnt", in the register's word; null where it gives none, or one not read. */
  outcome: string | null
  url: string | null
}

/** A Regierungsvorlage as the chain needs it. No name of a person but the one a vote may carry (`VOTERS`). */
export interface BgldVorlage {
  unid: string
  /** The Landtag's Zahl, as the register writes it: „22 - 1992", „2100-0343". */
  number: string
  /** „XXII", „XXIII". */
  period: string
  title: string
  /** The day it was filed. */
  filed: string
  text: BgldDocument | null
  /** The Anlagen filed beside the Vorlage's text. */
  annexes: LandAnnexRef[]
  /** „Rechtsausschuss + Finanz-, Budget- und Haushaltsausschuss": as the register writes it. */
  committee: string | null
  /** The committee's report: its Beilage's number, the key RIS names too. */
  report: { nr: string; date: string; url: string } | null
  motions: BgldMotion[]
  decision: {
    date: string
    accepted: boolean
    /** The register's vote (`bgldVoteOf`); null where its form is not read. */
    vote: string | null
    text: BgldDocument | null
    annexes: LandAnnexRef[]
  } | null
  /** Every step the register lists, by its own title, for the folded record; each with its one document, where it has one. */
  steps: { date: string; label: string; url: string | null }[]
}

/** Whether a row of the view is a law's: „Gesetzentwurf, mit dem …", not „Beschlussantrag, mit dem der Bericht nach dem …gesetz …". */
export const isBgldLawRow = (row: Pick<BgldRow, 'betreff'>): boolean => /^\s*Gesetz/i.test(row.betreff)

/* ------------------------------------------------------------------ *
 * The vote
 * ------------------------------------------------------------------ */

/**
 * Who votes, as the register writes it, and the name the page gives: the
 * Klubs, and the one deputy who sat without a Klub in the periods read.
 *
 * A CLOSED LIST: the register names a deputy with a Klub too, where the Klub
 * voted apart (22 - 936: three of the FPÖ's, beside „FPÖ" at the other votes
 * of that sitting), and does not say which it is. Only a vote cast without a
 * Klub is the member's own (`docs/decisions/legal.md`, „A holder of public
 * office is named …"), so a vote with any other name is null. A new deputy
 * without a Klub shows as a vote not read in `pnpm harness:bgld-landtag`.
 */
const VOTERS: ReadonlyMap<string, string> = new Map([
  ...[...BGLD_KLUBS].map((klub) => [klub, klub] as const),
  ['Grüne', 'GRÜNE'],
  ['Géza Molnár', 'Géza Molnár'],
  ['Molnár', 'Géza Molnár'],
])

/** „SPÖ ; Grüne ; Molnár" → „SPÖ, GRÜNE, Géza Molnár"; null where one is not on the list. */
function votersOf(list: string): string | null {
  const names = list.split(';').map((n) => VOTERS.get(n.replace(/\s+/g, ' ').trim()))
  return names.every((n) => n !== undefined) ? names.join(', ') : null
}

/*
 * What a part of a split vote may be called: a § or an Artikel by number, a
 * law by its short name, „Rest", „Gesetz als Ganzes" (22 - 1732, 22 - 1807).
 */
const PART_WORD_RE = /^(?:§§?|Abs\.?|Z|Art\.?|Artikel|Ziffer|Teil|Anlagen?|Gesetz|als|Ganzes|Rest|und|bis|sowie|\d+[a-z]?|[IVXLC]+|\p{L}+(?:gesetz|ordnung))$/u

const RESULT_RE = /^(angenommen|abgelehnt)\s*\(dafür:\s*([^():]+?)(?:\s*,\s*dagegen:\s*([^():]+?))?\s*\)/

/** One „angenommen (dafür: …, dagegen: …)" → the same with even spacing, and what it leaves of the text. */
function resultOf(text: string): { label: string; rest: string } | null {
  const m = RESULT_RE.exec(text)
  if (!m) return null
  if (m[2] === 'einstimmig') return m[3] === undefined ? { label: `einstimmig ${m[1]}`, rest: text.slice(m[0].length).trim() } : null
  const pro = votersOf(m[2]!)
  const contra = m[3] === undefined ? '' : votersOf(m[3])
  if (!pro || contra === null) return null
  return { label: `${m[1]} (dafür: ${pro}${contra ? `; dagegen: ${contra}` : ''})`, rest: text.slice(m[0].length).trim() }
}

/**
 * The vote at the Beschluss in the register's words, with the Klubs and the
 * deputy without one: „Angenommen (dafür: SPÖ, GRÜNE; dagegen: FPÖ, ÖVP)";
 * where the parts were voted on apart, each part: „§ 17 angenommen (…); Rest
 * angenommen (…); Gesetz als Ganzes angenommen (…)".
 *
 * FAIL-SAFE, as every Landtag's vote (`docs/decisions/laender.md`, „Only the
 * forms read are passed, never half a vote"): one word outside these forms
 * and the vote is null (`VOTERS`).
 */
export function bgldVoteOf(step: Pick<BgldStep, 'text'>): string | null {
  const text = step.text.replace(/\s+/g, ' ').trim()
  const whole = /^Abstimmungsergebnis:\s*(.*)$/.exec(text)
  if (whole) {
    const r = resultOf(whole[1]!)
    return r && !/\bdafür:|\bdagegen:/.test(r.rest) ? capital(r.label) : null
  }
  const parts: string[] = []
  let rest = text
  for (let m; (m = /^Getrennte Abstimmung Teil \d+ - ([^:]{1,80}):\s*(.*)$/.exec(rest));) {
    const r = resultOf(m[2]!)
    if (!r || !m[1]!.split(/[\s,]+/).filter(Boolean).every((w) => PART_WORD_RE.test(w))) return null
    parts.push(`${m[1]} ${r.label}`)
    rest = r.rest
  }
  return parts.length && !/\bdafür:|\bdagegen:|Getrennte Abstimmung Teil/.test(rest) ? capital(parts.join('; ')) : null
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/* ------------------------------------------------------------------ *
 * One item
 * ------------------------------------------------------------------ */

/** „Zahl 22 - 1230 Anlage 1.pdf" → „Anlage 1"; its short name ends where the file's does. */
const ANNEX_RE = /\b(?:An|Bei)lagen?\b[^.]*/i

function annexOf(l: BgldDocument): LandAnnexRef[] {
  const name = ANNEX_RE.exec(l.label)?.[0].trim()
  return name ? [{ label: l.label.replace(/\s*\.pdf$/i, ''), name, url: l.url }] : []
}

/** „Zahl 22 - 1992 Sammelgesetz (fertig).pdf" → the file that is the text: the one whose name carries `mark`. */
function textOf(links: readonly BgldDocument[], mark: RegExp): { text: BgldDocument | null; annexes: LandAnnexRef[] } {
  const marked = links.filter((l) => mark.test(l.label))
  const text = marked.length === 1 ? marked[0]! : null
  return { text, annexes: text ? links.filter((l) => l !== text).flatMap(annexOf) : [] }
}

/** The register's own marks: „(Vert).pdf", „(Vert.).pdf", „(Verteilung) .pdf" the text as filed, „(fertig).pdf" the text as passed. */
const FILED_RE = /\(\s*Vert(?:eilung|\.)?\s*\)?\s*\.pdf/i
const PASSED_RE = /\(\s*fertig\s*\)?\s*\.pdf/i
/** „ab 0065 (zahl 2100-0030).pdf" */
const REPORT_RE = /^ab\s*0*(\d+)\s*\(zahl\s/i

function motionOf(step: BgldStep): BgldMotion | null {
  if (!/^Behandlung im Landtag\b/.test(step.title) || !/\bAbgeänderter Antrag\b/.test(step.text)) return null
  const mover = /Eingebracht von:\s*(.+?)\s+Betreff:/.exec(step.text)?.[1] ?? ''
  const result = /Abstimmung über Abänderungsantrag:\s*((?:einstimmig |mehrheitlich )?(?:angenommen|abgelehnt))\b/i.exec(step.text)?.[1]
  return { date: step.date, club: BGLD_KLUBS.has(mover) ? mover : null, outcome: result?.toLowerCase() ?? null, url: step.links[0]?.url ?? null }
}

/**
 * One item's page → the Vorlage. The gate is the motions' (`parseBgldItem`):
 * `LandSourceError` where the page is no item, `LandEntryError` where it is
 * another's, stands only in the old page form, or has a step without a day.
 */
export function parseBgldVorlage(html: string, row: BgldRow, period: string): BgldVorlage {
  const url = bgldItemUrl(row.unid)
  if (isBgldOldPageForm(html)) throw new LandEntryError('bgld', `Gegenstand ${row.number} nur in der alten Seitenform`)
  if (!/<title>BGLD Timeline<\/title>/.test(html)) throw new LandSourceError('bgld', `Seite eines Gegenstands erwartet: ${row.number}`)
  if (!html.includes(`<h1>Vorlage ${row.number}</h1>`)) throw new LandEntryError('bgld', `Gegenstand ${row.number} zeigt einen anderen`)
  const steps = bgldSteps(html, url)
  const filed = steps.find((s) => s.title === 'Einbringung')
  if (!filed?.date || steps.some((s) => !s.date || !s.title)) throw new LandEntryError('bgld', `Gegenstand ohne lesbare Zeitleiste: ${row.number}`)

  const assigned = steps.find((s) => /^Zuweisung an Ausschuss: ./.test(s.title)) ?? steps.find((s) => /^Behandlung im Ausschuss: ./.test(s.title))
  const reported = steps.find((s) => s.links.some((l) => REPORT_RE.test(l.label)))
  const report = reported?.links.find((l) => REPORT_RE.test(l.label))
  const beschluss = steps.findLast((s) => /^Beschluss\b/.test(s.title))
  // The register's result stands in bold, and in the vote's last part where the parts were voted on apart.
  const word = beschluss?.bold ?? /Abstimmungsergebnis:\s*(\p{L}+)/u.exec(beschluss?.text ?? '')?.[1] ?? ''
  const decided = beschluss && /^(?:angenommen|abgelehnt)$/i.test(word) ? beschluss : null
  return {
    unid: row.unid,
    number: row.number,
    period,
    title: row.betreff.replace(/\s+/g, ' ').trim(),
    filed: filed.date,
    ...textOf(filed.links, FILED_RE),
    committee: assigned?.title.replace(/^[^:]+: /, '').trim() || null,
    report: reported && report ? { nr: REPORT_RE.exec(report.label)![1]!, date: reported.date, url: report.url } : null,
    motions: steps.flatMap((s) => motionOf(s) ?? []),
    decision: decided ? { date: decided.date, accepted: /^angenommen$/i.test(word), vote: bgldVoteOf(decided), ...textOf(decided.links, PASSED_RE) } : null,
    // „Vertagungsgrund: …" is the committee's free text: only the step's word passes, as at the motions.
    steps: steps.map((s) => ({ date: s.date, label: /^Vertagungsgrund\b/.test(s.title) ? 'Im Ausschuss vertagt' : s.title, url: s.links.length === 1 ? s.links[0]!.url : null })),
  }
}

/* ------------------------------------------------------------------ *
 * The join
 * ------------------------------------------------------------------ */

const DAY_MS = 86_400_000

/** What was read of the register (`readBgldVorlagen`). */
export interface BgldRegister {
  vorlagen: BgldVorlage[]
  /** The laws' Vorlagen whose item could not be read, as the view names them. */
  unread: Pick<BgldVorlage, 'number' | 'title'>[]
  /** From this day on no Vorlage is missing: what is older stands in the register's old page form. */
  completeFrom: string
}

export type BgldPeriod = (typeof BGLD_PERIODS)[number]

/** How the register is read: a period's rows page by page, and one item; `alt`: only the old page form's stub came (`isBgldOldPageForm`). */
export interface BgldRegisterReads {
  pages: (period: BgldPeriod) => AsyncIterable<BgldRow[]>
  item: (period: BgldPeriod, row: BgldRow) => Promise<BgldVorlage | 'alt'>
}

/** The reads straight from the register, each a request. */
export const bgldRegisterReads = (fetch: AntragFetch): BgldRegisterReads => ({
  pages: (period) => bgldViewPages(fetch, period.view, VORLAGE_KIND),
  item: async (period, row) => {
    const html = await fetch.text(bgldItemUrl(row.unid))
    return isBgldOldPageForm(html) ? 'alt' : parseBgldVorlage(html, row, period.name)
  },
})

const MAX_FAILED_ITEMS = 3
const dayAfter = (iso: string) => new Date(Date.parse(iso) + DAY_MS).toISOString().slice(0, 10)

/**
 * Every law's Vorlage of the periods read, newest first, down to the first
 * item in the old page form: the view lists by number, and a number is given
 * on arrival, so what follows is older (`readPeriod` in
 * `antraege/burgenland.ts`, the motions' same end). An item that cannot be
 * read is named (`unread`); three in a row are the site or a new form, and
 * throw, as a view that cannot be read does.
 */
export async function readBgldVorlagen(reads: BgldRegisterReads): Promise<BgldRegister> {
  const register: BgldRegister = { vorlagen: [], unread: [], completeFrom: '' }
  let failed = 0
  read: for (const period of [...BGLD_PERIODS].reverse()) {
    for await (const page of reads.pages(period)) {
      for (const row of page) {
        if (!isBgldLawRow(row)) continue
        try {
          const item = await reads.item(period, row)
          if (item === 'alt') break read
          register.vorlagen.push(item)
          failed = 0
        } catch (err) {
          const ofItem = err instanceof LandEntryError || (err instanceof UpstreamHttpError && ![403, 429].includes(err.status))
          if (!ofItem || ++failed >= MAX_FAILED_ITEMS) throw err
          console.warn('[laender] bgld Landtag: Vorlage nicht gelesen:', err.message)
          register.unread.push({ number: row.number, title: row.betreff })
        }
      }
    }
  }
  const oldest = register.vorlagen.map((v) => v.filed).sort()[0]
  if (!oldest) throw new LandSourceError('bgld', 'keine lesbare Regierungsvorlage im Register des Landtags')
  // One more of that day may stand in the old form.
  return { ...register, completeFrom: dayAfter(oldest) }
}

/** RIS's „XXIII." and „0065", the register's „XXIII" and „65": one key. */
export function bgldReportKey(period: string | null | undefined, report: string | null | undefined): string | null {
  const p = /^[IVXL]+(?=\.?$)/.exec(period?.trim() ?? '')?.[0]
  const nr = /^0*([1-9]\d*)$/.exec(report?.trim() ?? '')?.[1]
  return p && nr ? `${p}|${nr}` : null
}

/**
 * A title as the two sides give it: the draft „Entwurf eines Gesetzes, mit
 * welchem …", the Vorlage „Gesetzesentwurf, mit dem …" — both „gesetz mit dem …".
 */
export function bgldTitleKey(title: string): string {
  return title
    .replace(/^\s*Entwurf\s+eine[rs]\s+/i, '')
    .replace(/^\s*(\p{L}*?gesetz)(?:es|entwurf|esentwurf)?(?!\p{L})/iu, '$1')
    .replace(/\bmit\s+welchem\b/gi, 'mit dem')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/**
 * When a draft's Vorlage comes, counted from the end of its Frist: 90 of
 * the 95 joined by the report's number were filed between that day and 101
 * days after it, one 217 (27.12.2026). Six weeks before it, for a Vorlage
 * filed while the Frist still runs (`docs/decisions/framing.md` calls that a
 * finding); 120 days after it, since a later one of the same title is the
 * next amendment (22 - 1139 for the draft of 22 - 908).
 */
const FILED_BEFORE_DAYS = 42
const FILED_WITHIN_DAYS = 120
/** Both titles hold this share of the other's distinctive words. */
const TITLE_SHARE = 0.8

const shareOf = (a: ReadonlySet<string>, b: ReadonlySet<string>) => (a.size ? [...a].filter((w) => b.has(w)).length / a.size : 0)
const inWindow = (filed: string, deadline: string) => {
  const days = (Date.parse(filed) - Date.parse(deadline)) / DAY_MS
  return days >= -FILED_BEFORE_DAYS && days <= FILED_WITHIN_DAYS
}

type TitledDraft = Pick<LandConsultation, 'id' | 'title' | 'deadline' | 'kind'>

/**
 * A draft's Vorlage by its title, or why there is none: `mehrere`, several fit
 * and none is taken; `ungelesen`, one of its title stands in the register
 * and could not be read; `vorher`, the draft is older than what the register
 * was read of.
 */
export type BgldFind =
  | { state: 'gefunden'; vorlage: BgldVorlage }
  | { state: 'mehrere' | 'ungelesen'; numbers: string[] }
  | { state: 'keine' | 'vorher' }

const nearlyOneTitle = (a: ReadonlySet<string>, b: ReadonlySet<string>) => shareOf(a, b) >= TITLE_SHARE && shareOf(b, a) >= TITLE_SHARE
const titleWords = (title: string) => lgblWords(bgldTitleKey(title))
/** „Gesetz vom 2. März 2023, mit dem …" → without its day, which no Vorlage has. */
const undated = (title: string) => title.replace(/^(\s*\p{L}*gesetz)\s+vom\s+\d{1,2}\.\s*\p{L}+\s+\d{4}/iu, '$1')

/** By what a law of RIS is a Vorlage's (`LandKundmachungCertainty`). */
type LawTie = 'ausschussbericht' | 'beschluss'

/**
 * Whether a law of RIS is a Vorlage's, and by what: RIS and the register name
 * one committee report. Where either names none — the session of 2.3.2023 has no
 * report in the register, the two laws of 12.12.2024 none in RIS —, the day
 * of the Beschluss and nearly the same title.
 */
function lawTie(law: LgblEntry, v: BgldVorlage): LawTie | null {
  const inRis = bgldReportKey(law.meta?.periode, law.meta?.ausschuss)
  const inRegister = bgldReportKey(v.period, v.report?.nr)
  if (inRis && inRegister) return inRis === inRegister ? 'ausschussbericht' : null
  return v.decision && v.decision.date === lawDecidedAt(law) && nearlyOneTitle(titleWords(v.title), titleWords(undated(law.titel))) ? 'beschluss' : null
}
const only = <T>(hits: readonly T[]): T | null => (hits.length === 1 ? hits[0]! : null)

/** The Vorlage of a law that stands in RIS; null where none is its, or two. */
export const bgldVorlageOfLaw = (law: LgblEntry, register: BgldRegister): BgldVorlage | null => only(register.vorlagen.filter((v) => lawTie(law, v)))
/** The law a Vorlage became; null where RIS holds none of it yet, or two. */
export const bgldLawOfVorlage = (v: BgldVorlage, index: readonly LgblEntry[]): LgblEntry | null => only(index.filter((e) => isLawEntry(e) && lawTie(e, v)))

/**
 * Per Gesetzesentwurf its Vorlage by the title: the same title, else the one
 * whose words nearly equal it, filed around the end of its Frist
 * (`inWindow`). A Vorlage goes to the last draft of its title before it, and
 * to one draft: what a draft has by the same title no other gets by a near
 * one, and what several have by a near one is nobody's. A draft with two of
 * the same title takes the first. `drafts`: all of the Land's, or a rival is
 * not seen. A draft too old for any Vorlage read is not compared.
 */
export function bgldFindsByTitle(drafts: readonly TitledDraft[], register: BgldRegister): Map<string, BgldFind> {
  const finds = new Map<string, BgldFind>()
  const vorlagen = register.vorlagen.map((v) => ({ v, key: bgldTitleKey(v.title), words: titleWords(v.title) }))
  const since = new Date(Date.parse(register.completeFrom) - (FILED_WITHIN_DAYS + 1) * DAY_MS).toISOString().slice(0, 10)
  const laws = drafts.filter((d): d is TitledDraft & { deadline: string } => d.kind === 'gesetz' && d.deadline !== null).flatMap((d) => {
    if (d.deadline >= since) return [{ d, key: bgldTitleKey(d.title), words: titleWords(d.title) }]
    finds.set(d.id, { state: 'vorher' })
    return []
  })
  const nextOf = (x: (typeof laws)[number]) => laws.filter((o) => o.key === x.key && o.d.deadline > x.d.deadline).map((o) => o.d.deadline).sort()[0]
  const fitting = laws.map((x) => {
    const next = nextOf(x)
    const open = vorlagen.filter((y) => inWindow(y.v.filed, x.d.deadline) && !(next && inWindow(y.v.filed, next)))
      .sort((a, b) => a.v.filed.localeCompare(b.v.filed))
    return { x, open, same: open.find((y) => y.key === x.key) }
  })
  const held = new Set(fitting.flatMap(({ same }) => (same ? [same] : [])))
  const near = fitting.map((f) => ({ ...f, near: f.same ? [] : f.open.filter((y) => !held.has(y) && nearlyOneTitle(f.x.words, y.words)) }))
  const wanted = near.filter((f) => f.near.length === 1).map((f) => f.near[0]!)
  for (const { x, same, near: hits } of near) {
    const own = same ?? (hits.length === 1 && wanted.filter((y) => y === hits[0]).length === 1 ? hits[0] : undefined)
    const unread = own || hits.length > 1 ? [] : register.unread.filter((u) => bgldTitleKey(u.title) === x.key)
    finds.set(x.d.id, own
      ? { state: 'gefunden', vorlage: own.v }
      : hits.length > 1
        ? { state: 'mehrere', numbers: hits.map((y) => y.v.number) }
        : unread.length
          ? { state: 'ungelesen', numbers: unread.map((u) => u.number) }
          : { state: x.d.deadline >= register.completeFrom ? 'keine' : 'vorher' })
  }
  return finds
}

/* ------------------------------------------------------------------ *
 * The draft's way
 * ------------------------------------------------------------------ */

/** The day the register's new page form begins; what the Landtag passed before has its Vorlage in the old one, which is not read. */
const REGISTER_SINCE = '2022-01-25'

/** Where the join stopped, said at the Vorlage (`LandDraftDetail.chainGap`), as Steiermark's (`STMK_CHAIN_GAP_DE`). */
export const BGLD_CHAIN_GAP_DE = {
  unavailable: gapDe('unavailable', 'die Regierungsvorlagen im Register des Landtags, unter denen der Monitor die zu diesem Entwurf sucht. Er liest sie nach und nach ein.'),
  periodOver: (period: string) => `Keiner gefunden. Im Register des Landtags steht die Vorlage ohne Beschluss, und die ${period}. Gesetzgebungsperiode, in der sie eingebracht wurde, ist zu Ende.`,
  notFound: `Keine gefunden. Der Monitor sucht die Regierungsvorlage im Register des Landtags über den Titel des Entwurfs, bis ${FILED_WITHIN_DAYS} Tage nach dem Ende der Frist; eine spätere oder eine unter einem anderen Titel findet er nicht.`,
  before: gapDe('outOfScope', `die Regierungsvorlage zu diesem Entwurf. Der Monitor liest das Register des Burgenländischen Landtags ab ${formatDateDe(REGISTER_SINCE)}.`),
  unread: (numbers: readonly string[]) => gapDe('unreadable', `Unter dem Titel dieses Entwurfs steht im Register des Landtags die Zahl ${numbers.join(', ')}; die Seite dazu kann der Monitor nicht lesen.`),
  ambiguous: (numbers: readonly string[]) => gapDe('unreadable', `Zu diesem Entwurf passen ${numbers.length} Regierungsvorlagen des Landtags (Zahl ${numbers.join(', Zahl ')}); welche ihn umsetzt, entscheidet der Monitor nicht.`),
} as const

/** What the chain gives the draft's record. */
export interface BgldChain {
  stage: LandStage
  procedure: LandProcedureStep[]
  landtag: LandLandtag | null
}

/** What the Landtag's register adds to a draft: its way, or where the join stopped; both null where nothing is to be said. */
export interface BgldWay {
  chain: BgldChain | null
  gap: LandChainGap | null
}

const NOTHING: BgldWay = { chain: null, gap: null }

/** A step's label with its vote, as Oberösterreich's record prints it: „Beschluss, angenommen (dafür: SPÖ, GRÜNE; dagegen: FPÖ, ÖVP)". */
const beschlussLabel = (vote: string | null) => (vote ? `Beschluss, ${vote.replace(/^Angenommen|^Einstimmig angenommen|^Abgelehnt/, (w) => w.toLowerCase())}` : 'Beschluss')

/**
 * The draft's way from its Vorlage: the register's steps, the committee, the
 * vote. `law`: the Landesgesetzblatt that names the Vorlage's report, whose
 * day the way ends with; a Vorlage the register shows without a Beschluss
 * although RIS holds the law (2100-0485, 2100-0491) takes RIS's day, without
 * a vote. `stage`: the draft's Kundmachung where the Land names it; else the
 * station the register gives. A Vorlage without a Beschluss is „in
 * Behandlung" only in the running period: one the last period left so is
 * said as that, and its steps are not shown as if they went on.
 */
export function bgldChainOf(v: BgldVorlage, law: LgblEntry | null, stage: LandStage | null, searched: string | null): BgldWay {
  const d = v.decision
  const running = v.period === BGLD_PERIODS.at(-1)!.name
  const procedure: LandProcedureStep[] = v.steps.map((s) => {
    if (s.label === 'Einbringung') return { date: s.date, label: `Regierungsvorlage, Zahl ${v.number}, eingebracht`, documentName: landDocumentName('Regierungsvorlage', `Zahl ${v.number}`), url: v.text?.url ?? null, station: 'rv', ...(v.annexes.length ? { annexes: v.annexes } : {}) }
    if (d && /^Beschluss\b/.test(s.label) && s.date === d.date) {
      const label = beschlussLabel(d.vote)
      // A Vorlage voted down passes no station, and its text is none the Landtag passed.
      return d.accepted ? { date: s.date, label, documentName: { label: `Beschluss vom ${formatDateDe(d.date)}` }, url: d.text?.url ?? null, station: 'parlament', ...(d.annexes.length ? { annexes: d.annexes } : {}) } : { date: s.date, label, url: null }
    }
    return { date: s.date, label: s.label, url: s.url }
  })
  const lawDay = law ? lawDecidedAt(law) : null
  if (!d && lawDay) procedure.push({ date: lawDay, label: 'Beschluss des Landtags, laut Landesgesetzblatt', url: null, station: 'parlament' })
  if (law) procedure.push({ date: law.datum, label: `Kundmachung, ${law.nr}`, url: law.url, station: 'bgbl' })
  const own: LandStage = law
    ? { station: 'bgbl', label: 'Kundgemacht', detail: law.nr, date: law.datum, url: law.url, via: 'suche', unique: true, certainBy: lawTie(law, v) ?? 'beschluss', ...(searched && searched !== law.nr ? { searched } : {}) }
    : d?.accepted
      // RIS does not name the report at every law, so what it does not show is „nicht gefunden", never pending (`LandStage.joined`).
      ? { station: 'parlament', label: 'Im Landtag beschlossen', detail: null, date: d.date, joined: true }
      : d
        ? { station: 'rv', label: 'Im Landtag abgelehnt', detail: null, date: d.date, refused: true }
        : { station: 'rv', label: 'Regierungsvorlage', detail: `Zahl ${v.number}`, date: v.filed, ...(running ? {} : { joined: true as const }) }
  if (!d && !law && !running) {
    return { chain: { stage: own, procedure: procedure.slice(0, 1), landtag: null }, gap: { station: 'parlament', kind: 'notFound', text: BGLD_CHAIN_GAP_DE.periodOver(v.period) } }
  }
  const chain: BgldChain = {
    stage: stage ?? own,
    procedure,
    landtag: {
      committee: v.committee,
      subcommittee: false,
      report: v.report ? { date: v.report.date, label: `Ausschussbericht, Beilage ${v.report.nr}`, documentName: landDocumentName('Ausschussbericht', `Beilage ${v.report.nr}`), url: v.report.url, linkText: `Beilage ${v.report.nr}` } : null,
      motions: v.motions.map((m) => ({ date: m.date, label: motionLabel('Abänderungsantrag', m.club, 'landtag', m.outcome), url: m.url })),
      decision: d ? { date: d.date, vote: d.vote, ...(d.accepted ? {} : { refused: true as const }) } : lawDay ? { date: lawDay, vote: null } : null,
      ...(d ? {} : lawDay ? { decisionFrom: 'ris' as const } : {}),
    },
  }
  return { chain, gap: null }
}

/**
 * A closed Gesetzesentwurf's way through the Landtag.
 *
 * Where the Land names its Landesgesetzblatt (`LandStage.via` absent): the
 * Vorlage of that law; without one the record of RIS's fields stays. A
 * number the monitor replaced (`LandStage.named`) stays as it is too: the
 * Nationalparkgesetz of the draft of 2024 came with a second Vorlage, 513
 * days after its Frist.
 *
 * Where nothing is known, or only the title search's find: the Vorlage by the
 * title (`bgldFindsByTitle`), and the law it became. A find of the search
 * that is not that law is another draft's.
 */
export function bgldWayOf(draft: Pick<LandConsultation, 'id' | 'stage'>, register: BgldRegister, finds: ReadonlyMap<string, BgldFind>, index: readonly LgblEntry[]): BgldWay {
  const stage = draft.stage ?? null
  if (stage === 'unknown' || stage?.named) return NOTHING
  if (stage && stage.via !== 'suche') {
    const law = index.find((e) => e.nr === stage.detail)
    const v = law ? bgldVorlageOfLaw(law, register) : null
    return v ? bgldChainOf(v, law!, stage, null) : NOTHING
  }
  const find = finds.get(draft.id)
  const gap = (kind: LandChainGap['kind'], text: string): BgldWay => ({ chain: null, gap: { station: 'rv', kind, text } })
  if (find?.state === 'mehrere') return gap('ambiguous', BGLD_CHAIN_GAP_DE.ambiguous(find.numbers))
  if (find?.state === 'ungelesen') return gap('ambiguous', BGLD_CHAIN_GAP_DE.unread(find.numbers))
  if (find?.state === 'keine') return gap('notFound', BGLD_CHAIN_GAP_DE.notFound)
  if (find?.state === 'vorher') return gap('notSearched', BGLD_CHAIN_GAP_DE.before)
  return find?.state === 'gefunden' ? bgldChainOf(find.vorlage, bgldLawOfVorlage(find.vorlage, index), null, stage?.detail ?? null) : NOTHING
}

/** Whether every Vorlage of this draft would stand in the register's old page form (`inWindow`). */
const isBeforeRegister = (deadline: string | null) => deadline !== null && Date.parse(deadline) + FILED_WITHIN_DAYS * DAY_MS < Date.parse(REGISTER_SINCE)

/**
 * What a draft's page says while the register is not read: at the Vorlage,
 * or, where the Land names the Landesgesetzblatt and RIS's fields draw the
 * way, at the vote. Of a draft from before the register's new form what it
 * says once the register is read (`bgldWayOf`), and nothing of a law passed
 * before it, whose vote is not read later either.
 */
export function bgldUnreadGap(record: Pick<LandDraftDetail, 'enacted' | 'landtag'> & { draft: Pick<LandConsultation, 'deadline'> }): Pick<LandDraftDetail, 'chainGap'> {
  if (record.enacted) {
    return (record.landtag?.decision?.date ?? '') < REGISTER_SINCE ? {} : { chainGap: { station: 'parlament', kind: 'unavailable', text: BGLD_CHAIN_GAP_DE.unavailable } }
  }
  return { chainGap: isBeforeRegister(record.draft.deadline)
    ? { station: 'rv', kind: 'notSearched', text: BGLD_CHAIN_GAP_DE.before }
    : { station: 'rv', kind: 'unavailable', text: BGLD_CHAIN_GAP_DE.unavailable } }
}

/** Whether the register may give a list's row its station: a closed Gesetzesentwurf without a Landesgesetzblatt its Land names. */
const isPlacedByRegister = (row: LandConsultation) =>
  !row.active && row.kind === 'gesetz' && row.stage !== 'unknown' && (!row.stage || row.stage.via === 'suche')

/** A list's rows with the station the register gives them (`bgldWayOf`). */
export function bgldListStages<D extends LandConsultation>(rows: readonly D[], register: BgldRegister, finds: ReadonlyMap<string, BgldFind>, index: readonly LgblEntry[]): D[] {
  return rows.map((row) => {
    if (!isPlacedByRegister(row)) return row
    const { chain } = bgldWayOf(row, register, finds, index)
    return chain ? { ...row, stage: chain.stage } : row
  })
}

/** A list's rows while the register is not read: each it may place says so, but none from before its new form, which it would not place either (`isBeforeRegister`). */
export function bgldListUnread<D extends LandConsultation>(rows: readonly D[], landtagUnread: NonNullable<LandConsultation['landtagUnread']>): D[] {
  return rows.map((row) => (isPlacedByRegister(row) && !isBeforeRegister(row.deadline) ? { ...row, landtagUnread } : row))
}
