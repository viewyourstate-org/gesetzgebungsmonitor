/**
 * „Neu" on a list's row, and the line of the Stand box it stands on
 * (`EntryState`): the chip, the station's name, the strip of dots.
 *
 * TWO RULES NAME A ROW'S STATION, AND THEY DIFFER. The list's (`DraftStation`,
 * the tabs) counts what happened: a draft whose Vorlage arrived stands at
 * „Regierungsvorlage". The dot's is the page rail's (`markedStation`): the
 * station the text is on, and that Vorlage is before the house, so the dot
 * stands on „Parlament". Until 27.12.2026 the chip said its station itself,
 * „Neu: Regierungsvorlage"; since then it stands beside the dot's name, and
 * „Neu" has to be true of THAT name. Mostly it is: the event that makes the
 * row new is the one that put the dot there. Where it is not, the chip keeps
 * its own word (`standLineOf`), because „Neu" beside „Landesgesetzblatt"
 * would say a law was published that the Landtag has only passed.
 *
 * A module of its own: `EntryState` stands on pages without a list, and
 * `entryView.ts` is a list's bundle. Pure: no Nuxt auto-imports.
 */
import type { DraftStation } from '#shared/types'
import type { EntryPath } from './entryPath'
import type { StationId } from './spine'

/** What reached a station inside the window (`isWithinNewWindow`). */
export interface NewMark {
  /** The station the event belongs to, by the list's rule. A motion's arrival is the house's. */
  station: DraftStation
  /**
   * What the event is called on its own: the station in the words of the
   * row's level („Landesgesetzblatt"), a motion by its kind („Initiativantrag").
   */
  word: string
}

/**
 * On which of the way's stations „Neu" is true after an event: where the
 * event itself brought the text. A Vorlage's arrival is the Vorlage and its
 * entry into the house, in one day. A Beschluss is the house's, never the
 * Gazette's, which only waits for it; and nothing later makes a running
 * Begutachtung new.
 */
const NEW_AT: Record<DraftStation, readonly StationId[]> = {
  begutachtung: ['begutachtung'],
  rv: ['rv', 'parlament'],
  parlament: ['parlament'],
  bgbl: ['bgbl'],
}

/** The words of the box's first line. */
export interface StandLine {
  /** „Neu", or „Neu: Landtag" where „Neu" would be false of `name`; null on a row that is not new. */
  chip: string | null
  /** The station the yellow dot marks; without a strip the word of what is new. */
  name: string | null
}

/** The first line of a row's Stand box, null where the row has neither a way nor news. */
export function standLineOf(path: EntryPath | null | undefined, mark: NewMark | null | undefined): StandLine | null {
  if (!path && !mark) return null
  const dot = path?.find((d) => d.marked) ?? null
  if (!mark) return { chip: null, name: dot?.name ?? null }
  if (!dot) return { chip: 'Neu', name: mark.word }
  return { chip: NEW_AT[mark.station].includes(dot.id) ? 'Neu' : `Neu: ${mark.word}`, name: dot.name }
}
