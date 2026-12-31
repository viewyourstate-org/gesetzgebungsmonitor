/**
 * A Land law's name as a key: the draft's instructions decline it („Das
 * Steiermärkische Feuerwehrgesetz … wird geändert"), RIS titles it with its
 * abbreviation, its year or in another word order. Moved here from the
 * reader of the Textgegenüberstellung (`server/utils/laender/landTgu.ts`) on
 * 31.12.2026, when the page needed the same key for the Begründungen.
 *
 * Pure: no Vue, no Nuxt.
 */

/** „Salzburger Schulorganisations-Ausführungsgesetz 1995 – SchuOG 1995" → the name without its abbreviation. */
export function lawName(name: string): string {
  return name.replace(/\s+[–-]\s+[\p{L}.\s-]*\d*\s*$/u, '').replace(/\s*\([^)]*\)\s*$/, '').trim()
}

/**
 * „ - K-JG", „-K-FG", „ – K-LGlBG 2022", „, K-LPG": an abbreviation after a
 * dash or a comma, two capitals at least. The comma is Kärnten's too —
 * „Kärntner Landes-Pflanzenschutzmittelgesetz, K-LPG" (25.10.2026).
 */
const ABBREVIATION_RE = /\s*[,–-]\s*([\p{Lu}][\p{L}.\d-]{0,15})(?:\s+\d{4})?$/u

/** The name without the abbreviation behind it. */
export function withoutAbbreviation(name: string): string {
  const abbreviation = ABBREVIATION_RE.exec(name)
  return abbreviation && (abbreviation[1]!.match(/\p{Lu}/gu) ?? []).length >= 2 ? name.slice(0, abbreviation.index).trim() : name
}

/**
 * A law's name as a key, the forms RIS and the drafts use folded into one
 * (lower case):
 *  - without its abbreviation — „Kärntner Fischereigesetz-K-FG", „… 2000 -
 *    K-JG", „Kärntner Bauvorschriften- K-BV";
 *  - in the drafts' word order where RIS turns it round — „Bauordnung 2022,
 *    Tiroler" (Tirol, 24.10.2026), „Gemeinde-Investitionsfonds, Gesetz über
 *    den";
 *  - without „Gesetz über …" in front — „Gesetz über die Geschäftsordnung
 *    des Kärntner Landtages" is the „Geschäftsordnung des Kärntner Landtages"
 *    RIS names;
 *  - without the ending of an adjective in front — „Das Steiermärkische
 *    Baugesetz", „Steiermärkisches Baugesetz" (23.12.2026).
 */
export function bareLawName(name: string): string {
  let n = withoutAbbreviation(lawName(name).replace(/\s+/g, ' ').trim())
  n = n.replace(/^(.+),\s*(Tiroler|Kärntner|Salzburger|Wiener|Oö\.)$/u, '$2 $1')
  n = n.replace(/^(.+),\s*Gesetz(?:\s+(?:über|zur|zum)(?:\s+(?:den|die|das|dem))?)?$/u, '$1')
  n = n.replace(/^Gesetz\s+(?:über|zur|zum)(?:\s+(?:den|die|das|dem))?\s+/u, '')
  n = n.replace(/^(\p{Lu}\p{L}*ische)[nrs]\s+/u, '$1 ')
  return n.toLowerCase()
}

/** A key without the year behind it: „tiroler jagdgesetz 2004". */
export const withoutYear = (key: string): string => key.replace(/\s+\d{4}$/, '')

/**
 * `bareLawName`, looser: the name a draft gives a law and the one RIS titles
 * it with, held against each other where both are at hand. A Land's drafts
 * decline every adjective — „Das Oö. Land- und forstwirtschaftliche
 * Schulgesetz", „Das Allgemeine-Energiewende-Gesetz" —, and RIS leaves the
 * Land out of some: „Bezirkshauptmannschaftengesetz". Read by `bareLawName`
 * until 31.12.2026, one Steiermark draft lost 440 of its Begründungen.
 *
 * Not for the question which law of RIS a draft amends: that asks among all
 * of a Land's laws, where the looser key can name two.
 */
export function looseLawName(name: string): string {
  return bareLawName(name.replace(/–/g, '-'))
    .replace(/^(?:oö\.|salzburger|wiener|steiermärkische|stmk\.|vorarlberger|burgenländische|kärntner|tiroler)\s+/, '')
    .replace(/\bu\.\s/g, 'und ')
    .replace(/(\p{L}(?:isch|lich|mein)e)[nrs](?=[\s-])/gu, '$1')
}
