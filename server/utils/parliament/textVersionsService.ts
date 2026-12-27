/**
 * The versions of an item's law text, for the page and the comparison alike:
 * Parliament's own list where the record has one, else the list its report
 * and its Beschluss give (`textVersions.ts`, which carries the evidence).
 *
 * At most two records more, both cached: the committee's report is the one
 * the page reads for the vote (`committeeReportService.ts`), the Beschluss is
 * asked for only where the plenary changed the text.
 */
import type { ProcedureRoot } from '#shared/types'
import type { ChangedStation } from '#shared/utils/lawStations'
import { withinBudget } from '../http/budget'
import { committeeTextOf, REPORT_BUDGET_MS } from './committeeReportService'
import type { RawDocumentGroup, RawPhase } from './detailJson'
import { getGegenstand } from './drafts'
import { lawTextGroupOf, versionListOf, versionRecordsOf, type VersionRecords, type VersionStep } from './textVersions'
import { pageKindOf } from './vorlageDetailAssembly'

/** As much of the item's record as the question needs. */
export interface VersionsContent {
  doktyp?: string | null
  phase?: RawPhase[] | null
  statements?: { documents?: RawDocumentGroup[] | null } | null
}

/** What the committee's report says of the item's text; „unchanged" where the plenary had it without one. */
const committeeStepOf = ({ reportUrl }: VersionRecords, item: ProcedureRoot): Promise<VersionStep> =>
  reportUrl ? committeeTextOf(reportUrl, item) : Promise.resolve({ changed: false, text: null })

/**
 * The list, null where nobody can say. Throws where a record did not arrive:
 * a failure is not an answer, and a page waits for this within its budget.
 */
export async function textVersionsOf(content: VersionsContent, item: ProcedureRoot): Promise<RawDocumentGroup[] | null> {
  const listed = content.statements?.documents
  if (Array.isArray(listed)) return listed
  if (item.ityp === 'ME') return null
  const records = versionRecordsOf(content, pageKindOf(item.ityp, content.doktyp))
  if (!records) return null
  const { decision, changedInPlenary } = records
  const [committee, beschluss] = await Promise.all([
    committeeStepOf(records, item),
    changedInPlenary ? getGegenstand(decision.gp, 'BNR', decision.inr) : null,
  ])
  // The endpoint has answered with another item of the same number before (`docs/api-exploration.md`): that is no answer.
  if (beschluss && (beschluss.content?.ityp !== 'BNR' || Number(beschluss.content.inr) !== decision.inr)) {
    throw new Error(`Another item answered for ${decision.inr}/BNR ${decision.gp}`)
  }
  return versionListOf(committee, { changed: changedInPlenary, text: lawTextGroupOf(beschluss?.content?.documents) })
}

/**
 * Whether a step's own record says it changed the text, list or none: for
 * the comparison that finds no text of that step. Throws where the
 * committee's report did not arrive.
 */
export async function changedByOwnRecord(content: VersionsContent, item: ProcedureRoot, step: ChangedStation): Promise<boolean> {
  const records = item.ityp === 'ME' ? null : versionRecordsOf(content, pageKindOf(item.ityp, content.doktyp))
  if (!records) return false
  return step === 'plenum' ? records.changedInPlenary : (await committeeStepOf(records, item)).changed === true
}

/** The versions as a page read them (`textVersionsWithin`). */
export interface TextVersionsRead {
  documents: RawDocumentGroup[] | null
  unread: boolean
}

/** The same for a page, which waits as long as for the report's other facts; `unread` where the answer did not come. */
export async function textVersionsWithin(content: VersionsContent, item: ProcedureRoot): Promise<TextVersionsRead> {
  const read = await withinBudget(textVersionsOf(content, item).then((documents) => ({ documents, unread: false })), REPORT_BUDGET_MS)
  return read ?? { documents: null, unread: true }
}

/** The item's record with that list in the place Parliament keeps its own, for the readers of it (`findLawStations`, `itemTextEvolution`). */
export function withVersions<C extends VersionsContent>(content: C, documents: RawDocumentGroup[] | null): C {
  return { ...content, statements: { ...content.statements, documents } }
}
