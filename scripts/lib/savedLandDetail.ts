import { readFileSync } from 'node:fs'
import type { LandDraftDetail } from '../../shared/types'
import { splitGap } from '../../shared/utils/gaps'

/**
 * A draft's detail as `/api/laender/…` answered it on the day it was saved
 * (`.cache/eu-laender/server`). An answer saved before 27.12.2026 has steps
 * without their document's name (`LandDocumentName`): there the step's label
 * stands in, so that the round still runs. No figure rests on a name.
 */
export function savedLandDetail(file: string): LandDraftDetail {
  const detail = JSON.parse(readFileSync(file, 'utf8')) as LandDraftDetail
  for (const step of [...(detail.procedure ?? []), ...(detail.landtag?.report ? [detail.landtag.report] : [])]) step.documentName ??= { label: step.label }
  return detail
}

/**
 * Whether an answer holds the draft's whole way, or the site was still
 * reading a part of it: Steiermark's Landtag, read behind the page's answer,
 * or Vorarlberg's page per Gesetzesvorhaben, without which the draft comes
 * from the open list and has no stages. Such an answer offers too few
 * comparisons and says nothing of it, so it counts as none (30.12.2026: 33 of
 * Steiermark's 42).
 */
export function isWholeAnswer(detail: Pick<LandDraftDetail, 'draft' | 'chainGap' | 'procedure' | 'statementsGap'>): boolean {
  if (detail.chainGap?.kind === 'unavailable') return false
  return !(detail.draft.land === 'vbg' && detail.procedure === null && splitGap(detail.statementsGap)?.kind === 'unavailable')
}
