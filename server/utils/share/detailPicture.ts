/**
 * The picture of one draft, law, petition or act (29.12.2026): its title, and
 * under it what kind of thing it is and whose. Nothing that changes while it
 * goes its way (`shared/utils/shareImages.ts`).
 *
 * Pure module.
 */
import type { Face } from './face'
import { setInLines } from './lines'
import { DETAIL_HEADLINE, LINE_BELOW, pictureSvg } from './picture'

export interface DetailPictureText {
  title: string
  /** The short name the title gives, where the page or the lists use one. */
  name?: string | null
  below: string
  /** The title is somebody's demand: it stands in quotation marks (`demandPicture`). */
  quoted?: boolean
}

/** A name that spells a word out. „BuStAG" is one to whoever knows it; in a picture the title says more. */
const SPELT_OUT = /\p{Ll}{4}/u

/**
 * „Verordnung der Bundesministerin für Arbeit, Soziales, Gesundheit, Pflege
 * und Konsumentenschutz, mit der …": the office alone fills the three lines,
 * and what the draft is about is cut. Left out, the title reads as many
 * others do, „Verordnung, mit der …"; whole it stands beside the picture.
 */
const OFFICE = /^(\p{L}+) (?:der|des) (?:Bundesminister|\S+ Landesregierung).*?,? (?=(mit de[rm]|über|betreffend|zu[rm]) )/u

function headlineOf({ title, name }: DetailPictureText): string {
  if (name && SPELT_OUT.test(name)) return name
  return title.replace(OFFICE, (_, kind: string, next: string) => (next.startsWith('mit') ? `${kind}, ` : `${kind} `))
}

/** Parliament's note on an item taken over from the last period: „… - Verhandlungsgegenstand gem. § 21 Abs. 1a GOG". */
const CARRIED_OVER = /\s+[-–]\s+Verhandlungsgegenstand gem\..*$/
/** „Volksbegehren "Kein NATO-Beitritt"": the name inside the marks. The line below says what it is. */
const NAMED_IN_MARKS = /^(?:Volksbegehren )?["„“]([^"„“”]+)["“”]$/

/**
 * A petition or an initiative of citizens. Its title is what they demand
 * („Entlassung der Bundesregierung …"), and large under the monitor's name it
 * would read as the monitor's own demand. So it stands in quotation marks.
 */
export function demandPicture(title: string, below: string): DetailPictureText {
  const demand = title.replace(CARRIED_OVER, '')
  return { title: NAMED_IN_MARKS.exec(demand)?.[1] ?? demand, below, quoted: true }
}

/** Behind the number of an act it cites, a title names the institutions once more. */
const INSTITUTIONS = /(?<=\d\/\w+)\sdes\s(?:Europäischen\sParlaments\sund\sdes\s)?Rates/g

/**
 * An act of the EU: its number as the headline and what it is about below, as
 * on its page. The titles are long, 282 characters in the median (29.12.2026),
 * so the institutions of the acts it changes are left out.
 */
export function euActPicture(label: string, subject: string | null): DetailPictureText {
  return { title: label, below: subject?.replace(INSTITUTIONS, '') ?? 'Rechtsakt der Europäischen Union' }
}

/** „Vorschlag für eine VERORDNUNG DES EUROPÄISCHEN PARLAMENTS UND DES RATES zur Änderung …": the kind of act, and what it is about. */
const PROPOSED_ACT = /^((?:Geänderter )?Vorschlag für eine[nrs]?) (\p{L})(\p{L}+) des (?:Europäischen Parlaments und des )?Rates (.+)$/iu

/**
 * A proposal of the Commission: the name its title ends on, where it has one.
 * Else the kind of act above and the subject below, as an act's picture has
 * it, since every title opens with the same line and a half.
 */
export function proposalPicture(title: string, name: string | null): DetailPictureText {
  const [, opening, initial, rest, subject] = PROPOSED_ACT.exec(title.replace(/\s+/g, ' ')) ?? []
  if (name || !opening || !initial || !rest || !subject) return { title, name, below: 'Vorschlag der Europäischen Kommission' }
  return euActPicture(`${opening} ${initial.toUpperCase()}${rest.toLowerCase()}`, subject)
}

/** Null where the title cannot be set (`setInLines`); the caller shows the picture of the level then. */
export function detailPictureSvg(text: DetailPictureText, face: Face): string | null {
  const headline = setInLines(headlineOf(text), DETAIL_HEADLINE, face, text)
  const lines = setInLines(text.below, LINE_BELOW, face)
  return headline && lines && pictureSvg(headline, DETAIL_HEADLINE, lines)
}
