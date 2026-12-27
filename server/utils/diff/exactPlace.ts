/**
 * The one place of a law an instruction is about, as a key: „In § 13 Abs. 1 Z 2
 * wird …" and „§ 13 Abs. 1 Z 2 entfällt" have the same, „Nach § 13 wird …" and
 * „Die Überschrift zu § 13 lautet" each another.
 *
 * PURE MODULE: relative imports only.
 *
 * For `pairOtherTexts` in `lawDiff.ts`, which says of two instructions that
 * they stand at the same place with nothing else to bear it out. So the key
 * holds the whole address the instruction opens with, down to the Satz, and
 * every place of an enumeration; whatever stands before the § and is no bare
 * preposition; and whether the instruction puts something beside the place or
 * changes the place itself. A § alone is no close address: what the
 * instruction names further on belongs to it, „In § 18 wird in der
 * Überschrift …" and „In § 18 werden nach Abs. 4 …" are two places. An
 * instruction whose place this does not read has none (null), and stays apart.
 *
 * Beside `placesNamed` (`laender/instructionPlaces.ts`), which asks another
 * question: every place that stands anywhere in a line, for two lines read
 * together with what else they say. It knows no „Nach § 13", no Überschrift
 * and no Schlussteil, on which the difference between two places hangs here.
 */
import { articleNumberKey } from '../text/designation'
import { PARAGRAPH_NUMBER } from '../../../shared/utils/paragraphNumber'

const ORDINALS = ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste', 'siebte', 'achte', 'neunte', 'zehnte']
/** One part of an address, behind its first §: a list goes on, a designation, a number, a Litera („b", „aa"), a Satz. */
const ADDRESS_PART = String.raw`(?:,|und\b|bis\b|sowie\b|§§?|Abs(?:ätze[ns]?|atz(?:es)?|\.)?(?!\p{L})|Z(?:iffer)?\b|(?:sub)?lit\b\.?|(?:Halb|Schluss|Einleitungs)?satz(?:es)?\b|Satz(?:es)?\b|Teilstrich\b|(?:${ORDINALS.join('|')}|(?:vor)?letzte)[rsnm]?\b|\d+[a-z]*\b\.?|([a-z])\1?(?![\p{L}\d.]))`
const ADDRESS_RE = new RegExp(String.raw`§§?\s*${PARAGRAPH_NUMBER}(?!\p{L})(?:\s*${ADDRESS_PART})*`, 'u')
/** What an instruction may open with and still be about the bare place behind it. */
const BARE_LEAD_RE = /^(?:\(Verfassungsbestimmung\)\s*)?(?:In|Im|Dem|An|Der|Die)?$/
const BESIDE_LEAD_RE = /^(?:\(Verfassungsbestimmung\)\s*)?(?:Nach|Vor)(?:\s+de[mrn])?$/
const NEW_PARAGRAPH_RE = new RegExp(String.raw`\bfolgender?\s+§\s*(${PARAGRAPH_NUMBER})(?!\p{L})`, 'u')
/** A place inside the § or Anlage an instruction names behind its address, where that names no more than the number. */
const INNER_PLACE_RE = new RegExp(String.raw`(?:Abs(?:ätze[ns]?|atz(?:es)?|\.)?(?!\p{L})|\bZ(?:iffer)?\b|\blit\b\.?)\s*[\da-z.]+(?:\s*${ADDRESS_PART})*|(?:Paragraph(?:en)?)?[üÜ]berschrift|(?:Schluss|Einleitungs)(?:satz|teil)|(?:\d+\.|\b(?:${ORDINALS.join('|')}|(?:vor)?letzte)[rsnm]?)\s+Satz`, 'gu')
const QUOTED_RE = /„[^“”"]*[“”"]|"[^"]*"/g
const CONTENTS_RE = /Inhaltsverzeichnis(?:ses)?\b/
const CONTENTS_WHOLE_RE = /^Das Inhaltsverzeichnis (?:lautet|wird wie folgt geändert|wird durch folgendes Inhaltsverzeichnis ersetzt)\b/
const ANNEX_RE = new RegExp(String.raw`^(?:In\s+(?:der\s+|de[mn]\s+)?|Die\s+|Der\s+|Im\s+)?(An(?:lage|hang))(?:\s+(\d+[a-z]?|[IVX]+))?(?![\p{L}\d])((?:\s*${ADDRESS_PART})*)`, 'u')

/** An address as a key: its parts without spaces, „1. Satz" as „erster Satz" names it, no list left open at the end. */
function addressKey(address: string): string {
  return address
    .replace(/Abs(?:ätze[ns]?|atz(?:es)?|\.)?(?!\p{L})/gu, 'Abs')
    .replace(/\bZiffer\b/g, 'Z')
    .replace(/\blit\b\.?/g, 'lit')
    .replace(/§§?/g, '§')
    .replace(/(\d+)\.\s*(?=(?:Halb)?[Ss]atz)/g, (_m, n: string) => `${ORDINALS[Number(n) - 1] ?? n} `)
    .replace(new RegExp(String.raw`\b(${ORDINALS.join('|')}|(?:vor)?letzte)[rsnm]\b`, 'g'), '$1')
    .replace(/(?:\s*(?:,|und|bis|sowie|§))+\s*$/, '')
    .replace(/\s+/g, '')
    .toLowerCase()
}

/** The entry of the Inhaltsverzeichnis an instruction is about; the whole of it; or none that this reads. */
function contentsPlace(heading: string): string | null {
  if (CONTENTS_WHOLE_RE.test(heading)) return 'inhaltsverzeichnis'
  const address = ADDRESS_RE.exec(heading)
  if (!address) return null
  const beside = /\b(?:nach|vor)\b/i.test(heading.slice(0, address.index)) ? 'neben ' : ''
  return `inhaltsverzeichnis ${beside}${addressKey(address[0])}`
}

/** The instruction itself, without the text it announces; its number stands apart (`novaoHeading`, which also cuts it for the page). */
const lineOf = (text: string): string => (text.split(/:(?=\s|$)/)[0] ?? text)

/** The places named behind an address that names a § or an Anlage and no more; nothing behind a closer one. */
function innerPlaces(address: string, rest: string): string {
  if (/Abs|Z|lit|[Ss]atz/.test(address)) return ''
  return [...rest.replace(QUOTED_RE, ' ').matchAll(INNER_PLACE_RE)].map((m) => ` ${addressKey(m[0])}`).join('')
}

/** `text`: the instruction's whole text, as a unit of the comparison carries it. */
export function exactPlaceOf(text: string | null): string | null {
  // „§ 82 (neu) (= bisheriger § 60) Abs. 3": the brackets are no address.
  const h = lineOf(text ?? '').replace(/\s*\((?:neu|=[^)]*)\)/g, '').trim()
  if (CONTENTS_RE.test(h.slice(0, 60))) return contentsPlace(h)
  const annex = ANNEX_RE.exec(h)
  if (annex) {
    const inner = annex[3] ?? ''
    return `anlage ${annex[2] ? articleNumberKey(annex[2]) ?? annex[2] : ''} ${addressKey(inner)}`.trim() + innerPlaces(inner, h.slice(annex[0].length))
  }
  const address = ADDRESS_RE.exec(h)
  if (!address) return null
  const created = NEW_PARAGRAPH_RE.exec(h)
  if (created) return `§${created[1]!.toLowerCase()}`
  const lead = h.slice(0, address.index).trim()
  const place = addressKey(address[0]) + innerPlaces(address[0], h.slice(address.index + address[0].length))
  if (BESIDE_LEAD_RE.test(lead)) return `neben ${place}`
  return BARE_LEAD_RE.test(lead) ? place : `${lead.toLowerCase()} ${place}`
}
