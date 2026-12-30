/**
 * The signature stamp of Steiermark's older documents (23.12.2026): „Das
 * elektronische Original dieses Dokumentes wurde amtssigniert. Hinweise zur
 * Prüfung …", set upright in the right margin of every page. pdf.js reads it
 * after the page's last line and on the same one, so it stood inside the law
 * wherever a sentence runs over the page's end („sind undDas elektronische
 * Original …"): the draft's wording did not hold a § the Textgegenüberstellung
 * prints right, and against the Vorlage the stamp read as text struck.
 * Measured over the 802 cached Land PDFs: 60 pages of 14 documents, 2015
 * to 2024, in two wordings, every one Steiermark's and every one at the end
 * of its page.
 */
const STAMP_RE = /[ \t]*Das elektronische Original dieses Dokumentes wurde amtssigniert\.\s+Hinweise zur Prüfung (?:dieser\s+elektronischen Signatur bzw\.\s+der Echtheit des Ausdrucks )?finden Sie unter:?\s+https:\/\/as\.stmk\.gv\.at\.?/g

const STAMP_LINES = 'Das elektronische Original dieses Dokumentes wurde amtssigniert. Hinweise zur Prüfung dieser elektronischen Signatur bzw. der Echtheit des Ausdrucks finden Sie unter: https://as.stmk.gv.at Hinweise zur Prüfung finden Sie unter https://as.stmk.gv.at.'
/** The margin the stamp stands in begins here, as a share of the page's width (measured: 0.945 and 0.96; the law's text ends at 0.86). */
const STAMP_MARGIN = 0.93

/** A page's runs without the stamp's, for a reader that takes the runs and not the text. */
export function withoutStampRuns<R extends { s: string; x: number }, P extends { width: number; runs: R[] }>(page: P): P {
  return { ...page, runs: page.runs.filter((r) => r.x < page.width * STAMP_MARGIN || !STAMP_LINES.includes(r.s.trim())) }
}

/**
 * What Wien's electronic signature prints below the text of each document it
 * signs, one line each (30.12.2026); the first can stand behind the text's
 * last word without a space, „… 2027 in Kraft.“Dieses Dokument wurde
 * amtssigniert." (2026007).
 */
const WIEN_STAMP_LINES = [
  'Dieses Dokument wurde amtssigniert.',
  'Diese Amtssignatur gilt für Wien als Gemeinde und Land.',
  'Information zur Prüfung des elektronischen Siegels',
  'bzw. der elektronischen Signatur finden Sie unter:',
  'https://www.wien.gv.at/amtssignatur',
]
const WIEN_STAMP_RE = new RegExp(WIEN_STAMP_LINES.map((line) => line.replace(/\./g, String.raw`\$&`).replaceAll(' ', String.raw`\s+`)).join(String.raw`\s+`), 'g')

/** Whether a line is one of Wien's stamp, for a reader that takes the lines and not the text. */
export const isWienStampLine = (line: string): boolean => WIEN_STAMP_LINES.includes(line)

/** A page's text without either stamp. */
export const withoutSignatureStamp = (page: string): string => page.replace(STAMP_RE, '').replace(WIEN_STAMP_RE, '')
