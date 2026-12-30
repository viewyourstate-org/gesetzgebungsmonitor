/**
 * The Landesgesetzblätter of Salzburg's drafts from before 2015 that the
 * title search does not find, or finds wrongly (30.12.2026).
 *
 * WHY A COMMITTED LIST: which law such a draft became is settled. RIS's
 * older collection is closed and the drafts no longer change, so what is
 * decided once with every text of those years at hand need not be decided
 * again by a server that reads a few. Of the 461 decided by text, the title
 * search and the texts of its candidates had decided 286: RIS files many
 * under a title that holds no word of the draft's („Erhöhung
 * Fördermittel …" for „… mit der die Bezüge der Magistratsbeamtinnen …"),
 * and those the register took in late were law before the day the search
 * starts from (`byRegisterDay`).
 *
 * `data/salzburg-lgbl-vor-2015.json` is written by
 * `pnpm corpus:sbg-lgbl-vor-2015`, which holds the rule: `byText` by the
 * texts alone, `byHand` read side by side, because the text was rewritten or
 * two years' Verordnungen are almost the same.
 */
import type { LandCode } from '#shared/types'
import checked from '../../../data/salzburg-lgbl-vor-2015.json'
import { entryFind, type LgblEntry, type LgblResult } from './lgblSearch'

const CHECKED: Partial<Record<LandCode, Readonly<Record<string, string>>>> = { sbg: { ...checked.byText, ...checked.byHand } }

/** A Land's checked drafts with their Landesgesetzblatt, as the search gives a find; one the index does not hold is left to the search. */
export function checkedFinds(land: LandCode, index: readonly LgblEntry[]): Record<string, LgblResult> {
  const byNr = new Map(index.map((e) => [e.nr, e]))
  const finds: Record<string, LgblResult> = {}
  for (const [id, nr] of Object.entries(CHECKED[land] ?? {})) {
    const entry = byNr.get(nr)
    if (entry) finds[id] = { state: 'gefunden', stage: { ...entryFind(entry), certainBy: 'abgleich' } }
  }
  return finds
}
