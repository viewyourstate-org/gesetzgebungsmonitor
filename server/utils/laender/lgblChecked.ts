/**
 * The Landesgesetzblätter of Salzburg's drafts from before 2015 that the
 * title search does not find, or finds wrongly (30.12.2026).
 *
 * WHY A COMMITTED LIST: which law such a draft became is settled. RIS's
 * older collection is closed and the drafts no longer change, so what is
 * decided once with every text of those years at hand need not be decided
 * again by a server that reads a few. Of the 462 the text alone decides, the
 * title search and the texts of its candidates had decided 286: RIS files many
 * under a title that holds no word of the draft's („Erhöhung
 * Fördermittel …" for „… mit der die Bezüge der Magistratsbeamtinnen …"),
 * and those the register took in late were law before the day the search
 * starts from (`byRegisterDay`).
 *
 * `data/salzburg-lgbl-vor-2015.json` is written by
 * `pnpm corpus:sbg-lgbl-vor-2015`, which holds the rules.
 */
import type { LandCode } from '#shared/types'
import checked from '../../../data/salzburg-lgbl-vor-2015.json'
import { entryFind, type LgblEntry, type LgblResult } from './lgblSearch'

const CHECKED: Partial<Record<LandCode, Readonly<Record<string, string>>>> = { sbg: checked }

/** The checked numbers of a Land's drafts, for the search to give none of them to another draft. */
export const checkedNumbers = (land: LandCode): Readonly<Record<string, string>> => CHECKED[land] ?? {}

/**
 * A Land's checked drafts with their Landesgesetzblatt, as the search gives
 * a find; one the index does not hold is left to the search. `bySearch`: what
 * the title search said, which the page names where it found another.
 */
export function checkedFinds(land: LandCode, index: readonly LgblEntry[], bySearch: ReadonlyMap<string, LgblResult>): Record<string, LgblResult> {
  const byNr = new Map(index.map((e) => [e.nr, e]))
  const finds: Record<string, LgblResult> = {}
  for (const [id, nr] of Object.entries(checkedNumbers(land))) {
    const entry = byNr.get(nr)
    if (!entry) continue
    const search = bySearch.get(id)
    const title = search?.state === 'gefunden' ? search.stage.detail : null
    finds[id] = { state: 'gefunden', stage: { ...entryFind(entry), certainBy: 'abgleich', ...(title && title !== nr ? { searched: title } : {}) } }
  }
  return finds
}
