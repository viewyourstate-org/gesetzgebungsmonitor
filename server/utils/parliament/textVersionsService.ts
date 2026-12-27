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
import { withinBudget } from '../http/budget'
import { committeeTextOf, REPORT_BUDGET_MS } from './committeeReportService'
import type { RawDocumentGroup, RawPhase } from './detailJson'
import { getGegenstand } from './drafts'
import { lawTextGroupOf, versionListOf, versionRecordsOf } from './textVersions'
import { pageKindOf } from './vorlageDetailAssembly'

/** As much of the item's record as the question needs. */
export interface VersionsContent {
  doktyp?: string | null
  phase?: RawPhase[] | null
  statements?: { documents?: RawDocumentGroup[] | null } | null
}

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
  const { reportUrl, decision, changedInPlenary } = records
  const [committee, beschluss] = await Promise.all([
    reportUrl ? committeeTextOf(reportUrl, item) : { changed: false, text: null },
    changedInPlenary ? getGegenstand(decision.gp, 'BNR', decision.inr) : null,
  ])
  // The endpoint has answered with another item of the same number before (`docs/api-exploration.md`).
  const own = beschluss?.content?.ityp === 'BNR' && Number(beschluss.content.inr) === decision.inr
  return versionListOf(committee, { changed: changedInPlenary, text: own ? lawTextGroupOf(beschluss.content?.documents) : null })
}

/** The same for a page, which waits as long as for the report's other facts; `unread` where the answer did not come. */
export async function textVersionsWithin(content: VersionsContent, item: ProcedureRoot): Promise<{ documents: RawDocumentGroup[] | null; unread: boolean }> {
  const read = await withinBudget(textVersionsOf(content, item).then((documents) => ({ documents, unread: false })), REPORT_BUDGET_MS)
  return read ?? { documents: null, unread: true }
}

/** The item's record with that list in the place Parliament keeps its own, for the readers of it (`findLawStations`, `itemTextEvolution`). */
export function withVersions<C extends VersionsContent>(content: C, documents: RawDocumentGroup[] | null): C {
  return { ...content, statements: { ...content.statements, documents } }
}
