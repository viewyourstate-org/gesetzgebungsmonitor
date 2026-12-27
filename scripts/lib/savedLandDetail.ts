import { readFileSync } from 'node:fs'
import type { LandDraftDetail } from '../../shared/types'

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
