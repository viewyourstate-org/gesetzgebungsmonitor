/**
 * The rail's model: what a station is, what one of its rows tells, and what
 * a list of stations says to the eye and to the ear. Every rail and strip
 * reads it: a detail page's (`SpineRail.vue`), the EU's (`euRail.ts`), a
 * Landtag motion's (`landAntraege.ts`) and a list row's (`entryPath.ts`).
 *
 * Which stations a procedure has and what each of them tells is built per
 * kind of page in `spine.ts`; how they are drawn stands in `railMarks.ts`.
 *
 * Pure module: no Nuxt auto-imports.
 */
import type { LinkedSentence } from './entwurfFrame'

export type StationId = 'entwurf' | 'begutachtung' | 'rv' | 'parlament' | 'bgbl'

/** done: happened. current: where the procedure is now. open: still ahead.
 *  never: can no longer be reached, by a record that proves it (the GP is
 *  over, the text was voted down or withdrawn before it), where `joinEnd`
 *  marks the lack of a record — and, since 10.11.2026, the pale
 *  Begutachtung of a law without a draft: a step that did not take place
 *  or cannot be told (`begutachtungStation`). The SpineRail draws it hollow
 *  and grey, the facts say which in words.
 *  unknown: nobody can tell from here whether the text got there, because
 *  the monitor has no record of the station (30.12.2026, a Land's draft past
 *  its Begutachtung); its facts say whose gap it is. The strip of a list's
 *  row knew the state first (`entryPath.ts`). */
export type StationState = 'done' | 'current' | 'open' | 'never' | 'unknown'

/** All three are in use since 17.09.2026: the diff endpoint takes a pair of
 *  stations (`?von=…&bis=…`), so the Parlament station hands out the
 *  comparison it produced — but only where a committee or plenary text
 *  exists, because that is when there is something to compare. */
export type ComparisonId = 'vorschlag' | 'begutachtung' | 'parlament'

/**
 * One line of a rail row: the day, then the facts. On every rail the day
 * opens the line, so a reader's eye runs down one edge and reads the
 * procedure as a timeline.
 */
export interface RailLine {
  /**
   * The day the source dates the line's event with, formatted („21.10.2026",
   * the Begutachtung's Frist as its range, „21.10.–10.11.2026"), and its ONE
   * home: no fact of the line repeats it. Null where no day was read, never
   * a guessed one.
   *
   * NOT A DAY, and so a fact in its own words: a deadline without a range
   * („Frist bis …"), a state that lasts („im Ausschuss seit …", „seit …
   * nicht kundgemacht"), a count of days („7 Tage nach Fristende"). There
   * „bis", „seit" and „ab" say something; „am" and „vom" only attach a
   * date. `tests/railDay.test.ts` holds the rule and lists the phrases.
   */
  day: string | null
  /** Plain-text facts, rendered joined by " · ". */
  facts: string[]
}

/** What a rail row tells, on the national rail and on the EU's (`EuRailStation`). */
export interface RailFacts {
  /** The day of the row's one line (`RailLine.day`); absent where it has none. */
  day?: string | null
  /**
   * Plain-text facts, rendered joined by " · ". Temporal, never causal:
   * "nach der Begutachtung", not "durch die Stellungnahmen" (framing rule).
   * Empty where the station tells its facts in lines (`factLines`): read
   * them through `stationFacts` or `railSpeech`, never here alone.
   */
  facts: string[]
  /**
   * The facts in lines, where a station has more than one thing to tell
   * (08.12.2026): the Parlament row, one line per step the item reached
   * (`parliamentLinesDe`). Then the ONE home of its facts and their days —
   * `day` and `facts` stay empty (`lined`), so no spread that changes one
   * can leave the other behind; the flat list is derived where it is read
   * (`stationFacts`). Absent: the facts are one line, in `day` and `facts`.
   */
  factLines?: RailLine[]
}

export interface Station extends RailFacts {
  id: StationId
  name: string
  state: StationState
  /** The comparison this station produced, as the question it answers; null
   *  where none exists or none can be shown. */
  comparison: { id: ComparisonId; question: string } | null
  /**
   * The comparison of the text that ARRIVED at this station, where it is
   * not the station's own (16.11.2026): a motion enters at „Parlament", so
   * its „Was ändert der Entwurf?" moves there with it and stands before the
   * station's own question. Absent everywhere else.
   */
  arrivalComparison?: { id: ComparisonId; question: string }
  /**
   * Where the station's own record stands, when that is not on this page:
   * a Verordnung's Kundmachung lives in RIS and nowhere here, so the row
   * links out rather than into a section. `lead` is the sentence the link
   * finishes, where the link alone would not say why it is there.
   */
  source?: { lead: string | null; href: string; label: string }
  /**
   * What followed the station on another page of the site, as one detail
   * line — the Bundesgesetzblatt station's „In 3 Entwürfen der Länder
   * ausgeführt →". `links` stand between `before` and `after`, read as a
   * German enumeration („A, B und C"); empty where the line is a plain
   * fact. In-page, except on a motion's Begutachtung station, which links
   * the drafts it carries whole or the item a committee's motion relates to
   * (22.12.2026, docs/decisions/ui.md, „Five stations").
   */
  followUp?: LinkedSentence
  /**
   * Only on the Begutachtung station of a law without a draft: whether the
   * procedure did not pass a Begutachtung (`not-walked`, a known „ohne
   * Begutachtung") or whether nobody can tell (`unknown`, „nicht
   * feststellbar"). Absent: an ordinary station. The rail says it in a
   * word for screen readers, beside the facts. Since 16.11.2026 also on a
   * motion's Regierungsvorlage (`not-walked`): the route has none, it
   * enters at „Parlament".
   */
  trail?: 'not-walked' | 'unknown'
  /**
   * On the row where the monitor stops following the text: the current row
   * of a Land's draft where the monitor's own join stopped
   * (`LandStage.joined`, Kärnten and Steiermark), and since 27.12.2026 the
   * Regierungsvorlage of a closed law that only RIS lists
   * (`risLawStations`). What lies past it was not found or not looked for,
   * not pending, so the rows behind it show nothing and are unknown: the
   * line into them is drawn so (`beyondJoinEnd`, `railMarks.ts`), as on the
   * row of a list, and a screen reader hears „unbekannt" (`railSpeech`).
   */
  joinEnd?: true
}

/** Empty slots are dropped rather than rendered, so a row never reads "· ·". */
export const kept = (...facts: (string | null | undefined)[]): string[] =>
  facts.filter((f): f is string => Boolean(f))

/** A line that says something: a day, a fact, or both. */
const says = (l: RailLine): boolean => l.day !== null || l.facts.length > 0

/** A station's facts in lines (`RailFacts.factLines`), their one home;
 *  an empty line is dropped, so no line stands blank. */
export function lined(lines: readonly RailLine[]): RailFacts {
  return { day: null, facts: [], factLines: lines.filter(says) }
}

/** What a station tells, in lines: its `factLines`, or its `day` and `facts` as one line; none where it has none. */
export function stationLines(s: RailFacts): RailLine[] {
  return s.factLines ?? [{ day: s.day ?? null, facts: s.facts }].filter(says)
}

/** A station's facts as one list, line after line, each line's day before its
 *  facts: a reader that knows no lines loses no date. */
export function stationFacts(s: RailFacts): string[] {
  return stationLines(s).flatMap((l) => kept(l.day, ...l.facts))
}

/** What one row of the rail says: its visible facts, and the word only a
 *  screen reader hears where it shows none. */
export interface RailSpeech {
  /** Behind a station the text has not reached, or past where the monitor's own join stopped (`joinEnd`), so it shows nothing. */
  silent: boolean
  /** The visible lines, each its day and its facts (`RailLine`); empty
   *  where the row shows none. */
  lines: RailLine[]
  /** „ausstehend", „nicht erreicht" or „unbekannt" where the row shows no
   *  fact — the state in words, never the hollow dot alone. */
  announce: string | null
}

/**
 * Whether station `i` lies where the monitor follows the text no further:
 * not reached, and at or behind the row its join stopped at (`joinEnd`).
 * The way into it is unknown, to the eye (`spineMarks`) and to the ear
 * (`railSpeech`), as the row of a list draws it (`unknownAfter`,
 * `entryPath.ts`).
 */
export function beyondJoinEnd(list: readonly Pick<Station, 'state' | 'joinEnd'>[], i: number): boolean {
  const s = list[i]!
  return s.state !== 'done' && s.state !== 'current' && list.slice(0, i + 1).some((to) => to.joinEnd)
}

/**
 * The rail's display rule (`SpineRail.vue`), pure so it can be tested: only
 * the NEXT station that has not happened says anything; the ones behind it
 * fall silent and keep their state in sr-only words.
 *
 * A station that WAS reached speaks even behind one that was not — the
 * Initiativantrag route skips the Vorlage and still reaches the house and
 * the Bundesgesetzblatt (30.09.2026). And the pale Begutachtung of a law
 * without a draft (`trail`, 10.11.2026) silences nothing: it is a route the
 * law did not take, not a station the text is stuck before. Until
 * 14.11.2026 it did, on every page of a Vorlage or Antrag: the
 * Bundesgesetzblatt row showed nothing and announced „ausstehend" while the
 * Parlament row above it said „seit … nicht kundgemacht" — the screen
 * reader heard a promise the page had withdrawn.
 *
 * Past the row where the monitor's own join stopped (`joinEnd`, a Land's
 * „kein Beschluss gefunden"), a row shows nothing and announces „unbekannt":
 * what did not come is not found, never pending. Until 17.12.2026 the
 * Landesgesetzblatt row there announced „ausstehend", and until 28.12.2026
 * nothing, while the same station on a list's row was „Unbekannt"
 * (maintainer's decision: one word for it on both).
 *
 * A station nobody can tell of (`unknown`) says why and silences nothing:
 * behind a Landtag the monitor does not read, it still searched the
 * Landesgesetzblatt.
 */
export function railSpeech(list: readonly Station[]): RailSpeech[] {
  const reached = (s: Station) => s.state === 'done' || s.state === 'current'
  const ahead = (s: Station) => !reached(s) && s.state !== 'unknown'
  return list.map((s, i) => {
    const before = list.slice(0, i)
    const pastJoin = !reached(s) && before.some((earlier) => earlier.joinEnd)
    const silent = pastJoin || (ahead(s) && before.some((earlier) => ahead(earlier) && !earlier.trail))
    const lines = silent ? [] : stationLines(s)
    return {
      silent,
      lines,
      announce: lines.length ? null : pastJoin || s.state === 'unknown' ? 'unbekannt' : s.state === 'open' ? 'ausstehend' : s.state === 'never' ? 'nicht erreicht' : null,
    }
  })
}

/**
 * Where the text is now: the station the procedure stands on, and once it
 * stands on none, the last one it reached. Exactly one per bar — this is
 * what the yellow dot marks.
 */
export function markedStation(list: readonly Station[]): StationId | null {
  const current = list.find((s) => s.state === 'current')
  if (current) return current.id
  const done = list.filter((s) => s.state === 'done')
  return done[done.length - 1]?.id ?? null
}

/* There was a `stationPositionDe` here that rendered „Station 2 von 5" on
 * the detail page, on the claim that the mark otherwise rode on colour
 * alone. Removed 18.09.2026, because none of that claim survived contact
 * with the three things that carry it already:
 *
 *  - `reached` states form a PREFIX of the list, so the marked station is
 *    always the last row the bar sets in `font-medium text-ink`. That
 *    boundary is weight, not colour. (One exception since 30.09.2026: the
 *    Initiativantrag route skips the Vorlage row, and the headline names
 *    that route in words — „Gesetz geworden – als Initiativantrag".)
 *  - `procedureStatusDe` heads the same card and names the station in
 *    words — that is the sentence that takes the mark off colour.
 *  - The bar is an <ol> with `aria-current="step"`, so assistive tech
 *    announces the position per row without being told.
 *
 * What was left was a number counting the list the reader is looking at,
 * for a line of card height. If it ever comes back, it belongs ON the
 * marked row, not above or below the list. */
