/**
 * Salzburg's Landtag, read off the Landesgesetzblatt a draft became
 * (23.10.2026): RIS links each one to its Regierungsvorlage and the
 * committee's report, and the report says the rest in its own sentences —
 *
 *   „Bericht des Verfassungs- und Verwaltungsausschusses zur Vorlage der
 *    Landesregierung (Nr. 148 der Beilagen) … hat sich in der Sitzung vom
 *    14. Dezember 2022 mit der Vorlage befasst. …
 *    Beschluss des Salzburger Landtages vom 14. Dezember 2022: Der Antrag
 *    wurde einstimmig zum Beschluss erhoben."
 *
 * — the facts Oberösterreich's Landtag record gives (`LandLandtag`), in the
 * same shape, so the page shows both alike. The report itself carries no
 * law text: what the Landtag changed is read against the Kundmachung
 * (`rv → lgbl`).
 *
 * PURE except `salzburgLandtag`, which fetches the report.
 */
import type { LandAmendment, LandDocumentName, LandLandtag, LandProcedureStep } from '#shared/types'
import { LAND_AMENDMENT_OUTCOME_DE, landMotionStepDe } from '#shared/utils/landAmendments'
import { documentStep } from '../documentName'
import type { LgblRecord } from '../lgblIndex'
import { pdfPages } from './read'
import { reportMotions } from './salzburgMotions'
import { voteOf } from './salzburgVote'

const MONTHS = ['jänner', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'dezember']

/** „14. Dezember 2022" → „2022-12-14"; null for anything else. */
export function germanDate(text: string): string | null {
  const m = /(\d{1,2})\.\s*(Jänner|Januar|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember)\s+(\d{4})/i.exec(text)
  if (!m) return null
  const month = MONTHS.indexOf(m[2]!.toLowerCase().replace('januar', 'jänner')) + 1
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
}

export interface ReportFacts {
  committee: string | null
  sitting: string | null
  vote: string | null
  decided: string | null
  /** The motions to change the text the report records, in its order (`reportMotions`). */
  motions: LandAmendment[]
}

/** The sentence a match ends in, from its last sentence boundary: a full stop or colon before a capital. */
function sentenceBefore(text: string, end: number, reach = 400): string {
  const window = text.slice(Math.max(0, end - reach), end)
  const starts = [...window.matchAll(/[.:]\s+(?=\p{Lu})/gu)]
  return starts.length ? window.slice(starts.at(-1)!.index! + starts.at(-1)![0].length) : window
}

/** The committee, its sitting, the motions, and the Landtag's Beschluss with its vote, from the report's text. */
export function reportFacts(text: string): ReportFacts {
  // A line-break hyphen closes the word — „Ausschus- ses" — but not before
  // „und": „Verfassungs- und Verwaltungsausschuss".
  const t = text.replace(/\s+/g, ' ').replace(/(\p{L})-\s(?!und\b|oder\b|bzw\.|sowie\b)(?=\p{Ll})/gu, '$1')
  const committee = /Bericht de[rs] (.{3,120}?(?:ausschuss(?:es)?|Ausschuss(?:es)?))\b/u.exec(t)?.[1]?.replace(/ausschusses$/i, 'ausschuss').replace(/^(.)/, (c) => c.toUpperCase()) ?? null
  const sitting = germanDate(/in (?:seiner|der) Sitzung vom (.{6,30}?\d{4})/.exec(t)?.[1] ?? '')
  // The Beschluss and its vote: the first „zum Beschluss erhoben" after it
  // whose sentence carries one — with or without the full stop the report
  // sometimes leaves off, and past a plenary amendment's text, whose own
  // „mit folgender Änderung zum Beschluss erhoben" carries none (r41).
  const head = /Beschluss des Salzburger Landtages vom ([^:]{6,30}\d{4}):\s*/.exec(t)
  let vote: string | null = null
  if (head) {
    const note = t.slice(head.index + head[0].length)
    for (const e of note.matchAll(/zum Beschluss erhoben/g)) {
      vote = voteOf(sentenceBefore(note, e.index!))
      if (vote) break
    }
  }
  return {
    committee,
    sitting,
    vote,
    decided: head ? germanDate(head[1]!) : null,
    motions: reportMotions(t, head ? head.index : -1),
  }
}

/** A motion as a step of the procedure: „Abänderungsantrag der ÖVP zu § 4 im Ausschuss, einstimmig angenommen". */
export function motionStep(m: LandAmendment, date: string | null): LandProcedureStep {
  // A vote on the text as the motion changed it is not the motion's own (`votedAsAmended`); one in the report's words opens with how it went.
  const how = m.votedAsAmended ? null : m.vote ? ('einstimmig' in m.vote ? 'einstimmig' : 'mehrstimmig') : m.voteText?.split(',')[0]!.toLowerCase()
  const outcome = m.outcome && [how, LAND_AMENDMENT_OUTCOME_DE[m.outcome].toLowerCase()].filter(Boolean).join(' ')
  return { date, label: landMotionStepDe(m, outcome), url: null }
}

/**
 * „Nr 148 der Beilagen (6. Session der 16. GP)". The session is the
 * document's own, from its address („…/17Gesetzgebungsperiode/2Session/531.pdf"):
 * RIS gives one session per law, that of its Beschluss, and a Vorlage of the
 * session before is then another document's number (18 of 374 Vorlagen,
 * 27.12.2026: LGBl. Nr. 85/2024 is Nr. 531 of the 2nd session, not the 3rd).
 */
function beilage(nr: string | null, record: LgblRecord, url: string | null): string {
  const own = /\/(\d+)Gesetzgebungsperiode\/(\d+)Session\//.exec(url ?? '')
  const periode = own?.[1] ?? record.periode?.replace(/\.$/, '')
  const session = own?.[2] ?? record.session
  const where = session && periode ? ` (${session}. Session der ${periode}. GP)` : ''
  return nr ? `Nr ${nr} der Beilagen${where}` : ''
}

/** The Beilage by its name, which cites the session; its number alone does not. */
function beilageName(kind: string, nr: string | null, record: LgblRecord, url: string | null): LandDocumentName {
  return nr ? { label: `${kind}, ${beilage(nr, record, url)}`, number: `Nr ${nr} der Beilagen`, citable: true } : { label: kind }
}

/**
 * The procedure and the Landtag's facts, where the Landesgesetzblatt names a
 * Regierungsvorlage. A report that cannot be read leaves its facts out and
 * says so in `reads` — the procedure stands, held only as long as a failed
 * read is (`texts/kundmachung.ts`).
 */
export async function salzburgLandtag(record: LgblRecord, reads?: { complete: boolean }): Promise<{ procedure: LandProcedureStep[]; landtag: LandLandtag | null } | null> {
  if (!record.vorlageUrl) return null
  let reportRead = Boolean(record.ausschussUrl)
  const pages = record.ausschussUrl
    ? await pdfPages(record.ausschussUrl).catch(() => {
        if (reads) reads.complete = false
        reportRead = false
        return [] as string[]
      })
    : []
  const facts = record.ausschussUrl ? reportFacts(pages.join(' ')) : null
  const reportName = beilageName('Ausschussbericht', record.ausschussNr, record, record.ausschussUrl)
  const report: LandLandtag['report'] = record.ausschussUrl
    ? { date: facts?.sitting ?? null, ...documentStep(reportName), url: record.ausschussUrl, linkText: beilage(record.ausschussNr, record, record.ausschussUrl) }
    : null
  const decided = facts?.decided ?? record.beschluss
  // The committee's motions in its sitting, the plenary's on the day of the Beschluss.
  const amendments = facts?.motions ?? []
  const vorlageName = beilageName('Regierungsvorlage', record.vorlageNr, record, record.vorlageUrl)
  const procedure: LandProcedureStep[] = [
    { date: null, ...documentStep(vorlageName), url: record.vorlageUrl, station: 'rv' },
    ...(report ? [report] : []),
    ...amendments.map((m) => motionStep(m, m.where === 'ausschuss' ? facts!.sitting : decided)),
    // The Beschluss is the station „Parlament", as in Oberösterreich's record (`ooeStationSteps`).
    ...(decided ? [{ date: decided, label: `Beschluss des Salzburger Landtages${facts?.vote ? `, ${facts.vote.replace(/^./, (c) => c.toLowerCase())}` : ''}`, url: null, station: 'parlament' as const }] : []),
    ...(record.datum ? [{ date: record.datum, label: `Kundmachung, ${record.nr}`, url: record.url, station: 'bgbl' as const }] : []),
  ]
  return {
    procedure,
    landtag: {
      committee: facts?.committee ?? null,
      subcommittee: false,
      report,
      motions: [],
      ...(amendments.length ? { amendments } : {}),
      decision: decided ? { date: decided, vote: facts?.vote ?? null } : null,
      ...(record.ausschussUrl ? { reportRead } : {}),
    },
  }
}
