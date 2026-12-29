/**
 * The title of a Petition, a Bürgerinitiative or a Volksbegehren where no
 * page stands around it: in the picture of a shared link and in the words for
 * whoever does not see that picture (`shareImages.ts`).
 *
 * The title is what its signatories demand („Entlassung der Bundesregierung
 * …"), and beside the monitor's name it would read as the monitor's own
 * demand. So it stands in quotation marks.
 *
 * Pure module.
 */

/** Parliament's note on an item taken over from the last period: „… - Verhandlungsgegenstand gem. § 21 Abs. 1a GOG". */
const CARRIED_OVER = /\s+[-–]\s+Verhandlungsgegenstand gem\..*$/
/** „Volksbegehren "Kein NATO-Beitritt"": the name inside the marks. */
const NAMED_IN_MARKS = /^(?:Volksbegehren )?["„“]([^"„“”]+)["“”]$/

/** The demand alone, without Parliament's note and without marks of its own around the whole. */
export function demandOf(title: string): string {
  const demand = title.replace(CARRIED_OVER, '')
  return NAMED_IN_MARKS.exec(demand)?.[1] ?? demand
}

/** A quotation mark of any kind at the start of a word, and any other one. The apostrophe is none. */
const OPENING_MARK = /(?<=^|[\s(])["„“”»«]/g
const MARK = /["„“”»«]/g

/** The text in quotation marks, its own ones made single. */
export function inMarks(text: string): string {
  return `„${text.replace(OPENING_MARK, '‚').replace(MARK, '‘')}“`
}
