import type { LandDocumentName } from '#shared/types'

/**
 * The name of a Landtag document from its kind and its number:
 * „Regierungsvorlage, Beilage 980/2024", or the kind alone where the record
 * gives no number. `citable`: such a number names this one document
 * (`LandDocumentName.citable`).
 */
export function landDocumentName(kind: string, number: string | null = null, citable = false): LandDocumentName {
  if (!number) return { label: kind }
  return { label: `${kind}, ${number}`, number, ...(citable ? { citable: true } : {}) }
}
