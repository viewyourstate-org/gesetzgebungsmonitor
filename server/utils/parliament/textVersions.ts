/**
 * The versions of an item's law text where its record lists none
 * (27.12.2026): the committee's and the Nationalrat's, from the records the
 * item's Verlauf links.
 *
 * WHY. Parliament's list of versions (`content.statements.documents`) is
 * missing on 307 Vorlagen and Anträge of GP XXVII the Nationalrat decided,
 * and the pages said „Nicht veröffentlicht". The texts are published, each at
 * its own step:
 *
 *   „Geändert im Ausschuss"  the „Gesetzestext" of the committee's report
 *   „Geändert im Plenum"     the „Gesetzestext" of the Nationalrat's Beschluss
 *
 * Where Parliament does list them, these are the very documents: the same
 * address on 270 of 270 and on 241 of 241.
 *
 * A DOCUMENT IS NO PROOF OF A CHANGE. An Antrag's report carries a
 * „Gesetzestext" whether or not the committee changed it, and every Beschluss
 * carries one. What says that a step changed the text is its own record: the
 * committee's report recommends the „veränderten Gesetzesvorschlag"
 * (`committeeChangedTextOf`), and the Verlauf names an Abänderungsantrag the
 * Nationalrat adopted (`findPlenaryAmendments`). On 808 of 808 records with a
 * list, the two name the stations the list names, and so do they and the list
 * on the Ministerialentwurf of a single Vorlage (106 of 106 without a list on
 * the Vorlage, GP XXVI and XXVII). Where neither says so, the
 * list is empty, which is „unverändert beschlossen": of 245 texts the plenary
 * left alone by this rule, 236 are the Beschluss word for word, and the nine
 * others, read by hand, hold corrected slips and §§ our reader cuts
 * differently, no change of the Nationalrat's (`pnpm harness:text-versions`,
 * GP XXVI to XXVIII).
 *
 * PURE MODULE — only relative imports.
 */
import type { ProcedureItemKind } from '../../../shared/types'
import { findCommitteeReport, findHouseDecision, findPlenaryAmendments, type RawDocumentGroup, type RawPhase } from './detailJson'
import { stripHtmlToText } from './htmlText'

/** The kinds measured. A treaty's text is not changed, a motion of the Bundesrat was never decided in the measured periods. */
const KINDS: ReadonlySet<ProcedureItemKind> = new Set(['regierungsvorlage', 'initiativantrag', 'ausschussantrag'])

/** „Gesundheitsausschuss: Fristsetzung für Berichterstattung: 24.05.2021": the plenary takes the item up without a report. */
const DEADLINE_SET = /\bFristsetzung für Berichterstattung\b/

/** The records that answer for the versions of an item the Nationalrat decided. */
export interface VersionRecords {
  /** The committee's report; null where the plenary had the item without one, so no committee changed it. */
  reportUrl: string | null
  /** The Nationalrat's Beschluss, „20/BNR". */
  decision: { gp: string; inr: number }
  /** The Nationalrat adopted an Abänderungsantrag in plenary. */
  changedInPlenary: boolean
}

/**
 * Which records to read for an item without a list, or null where the
 * question does not arise or cannot be answered: a kind not measured, no
 * Beschluss yet, no report and no word of why.
 */
export function versionRecordsOf(content: { phase?: RawPhase[] | null }, kind: ProcedureItemKind | null): VersionRecords | null {
  const decision = kind && KINDS.has(kind) ? findHouseDecision(content.phase) : null
  if (!decision) return null
  // A committee's own motion is its report: no committee comes after it.
  const reportUrl = kind === 'ausschussantrag' ? null : findCommitteeReport(content.phase)?.url ?? null
  const withoutReport = kind === 'ausschussantrag' ||
    (content.phase ?? []).some((p) => (p?.stages ?? []).some((s) => DEADLINE_SET.test(stripHtmlToText(s?.text ?? ''))))
  if (!reportUrl && !withoutReport) return null
  return { reportUrl, decision, changedInPlenary: (findPlenaryAmendments(content.phase)?.amendments.length ?? 0) > 0 }
}

/** The document group of a record that holds its law text, by the exact title both records give it. */
export function lawTextGroupOf(groups: RawDocumentGroup[] | null | undefined): RawDocumentGroup | null {
  return groups?.find((g) => (g?.title ?? '').trim() === 'Gesetzestext' && g?.documents?.length) ?? null
}

/** What a step's record says: whether it changed the text (null: it does not say), and the text it carries. */
export interface VersionStep {
  changed: boolean | null
  text: RawDocumentGroup | null
}

/**
 * The list as Parliament would write it, under its own titles
 * (`lawStationOf`): empty where neither step changed the text, null where a
 * step does not say. A step that changed the text and carries none leaves its
 * row out, as in Parliament's own list of the budget laws (55 and 380 d.B.
 * XXVII, 67 and 68 d.B. XXVIII): the page then names the gap
 * (`missingVersionsOf`), and so does the comparison (`changedByOwnRecord`).
 */
export function versionListOf(committee: VersionStep, plenary: VersionStep): RawDocumentGroup[] | null {
  if (committee.changed === null || plenary.changed === null) return null
  return [
    ...(committee.changed && committee.text ? [{ ...committee.text, title: 'Geändert im Ausschuss' }] : []),
    ...(plenary.changed && plenary.text ? [{ ...plenary.text, title: 'Geändert im Plenum' }] : []),
  ]
}
