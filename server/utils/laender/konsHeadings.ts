/**
 * Which of the headings above a §'s text in RIS's consolidated Landesrecht
 * is the §'s own (30.12.2026).
 *
 * The record of the first § of a division carries the division's heading
 * too: „2. Abschnitt Gemeindevorstand" / „§ 56 Aufgaben" (Oö. GemO 1990).
 * Taken as the first heading, the title of § 56 was „2. Abschnitt
 * Gemeindevorstand" and „Aufgaben" the first word of its text, in 1,561 of
 * the 9,959 records of the harness cache; the second line of a long title
 * went the same way.
 *
 * PURE MODULE.
 */

/** A heading and where RIS sets it: in one element with the „§ N", behind it, or above it, typed there as a §'s heading (`para`) or as another. */
export interface KonsHeading {
  text: string
  at: 'with' | 'behind' | 'para' | 'above'
}

/** A division's heading by its number: „2. Abschnitt Gemeindevorstand", „HAUPTSTÜCK III"; the group is the title on the same line. */
const DIVISION_RE = /^(?:\p{L}+\s+|[\dIVX]+[a-z]?\.\s*)?(?:Unterabschnitt|Abschnitt|Hauptstück|Teil)(?![\p{L}-])\s*(?:[\dIVX]+[a-z]?\.?(?!\p{L}))?\s*(.*)$/iu
const isDivision = (h: KonsHeading): boolean => DIVISION_RE.test(h.text)

/** Where the headings of the § itself begin, by where they stand. */
function ownAt(headings: readonly KonsHeading[]): readonly KonsHeading[] {
  const set = (at: KonsHeading['at']) => headings.filter((h) => h.at === at)
  if (set('with').length) return set('with')
  // „§ 21" / „(entfallen auf Grund LGBl Nr 95/2005)" says what became of the §, and is no title.
  const behind = set('behind').filter((h) => !/^\((?:entf(?:allen|ällt)|aufgehoben)/i.test(h.text))
  if (behind.length) return behind
  const above = headings.filter((h) => h.at !== 'behind')
  const typed = above.slice(above.findLastIndex((h) => h.at !== 'para') + 1)
  // A division RIS types as a §'s heading: „4b. Abschnitt" / „Datenschutz und elektronisches Kommunikationssystem" / „Verarbeitung personenbezogener Daten".
  const division = typed.findLastIndex(isDivision)
  if (division >= 0) return typed.slice(division + (DIVISION_RE.exec(typed[division]!.text)![1] ? 1 : 2))
  // Otherwise typed, the headings are the §'s where none names a division: „Wahlvorschläge" / „(zu § 37)".
  return typed.length || above.some(isDivision) ? typed : above
}

/** The headings of the § itself, in order; none where only a division's stand there. */
export function ownHeadings(headings: readonly KonsHeading[]): readonly KonsHeading[] {
  const own = ownAt(headings)
  // The first line typed otherwise than the second: „Persönliche Voraussetzungen für die Verwendung" / „und für die Beratung".
  const before = headings[headings.indexOf(own[0]!) - 1]
  return before && /^[\p{Ll}(]/u.test(own[0]!.text) && !isDivision(before) ? [before, ...own] : own
}
