/**
 * The picture of one draft, law, petition or act (29.12.2026): its title, and
 * under it what kind of thing it is and whose. Nothing that changes while it
 * goes its way (`shared/utils/shareImages.ts`).
 *
 * Pure module.
 */
import { demandOf } from '../../../shared/utils/demandTitle'
import type { Face } from './face'
import { setInLines } from './lines'
import { DETAIL_HEADLINE, LINE_BELOW, pictureSvg } from './picture'
import { PICTURE_LINE_DE } from './pictureCopy'

export interface DetailPictureText {
  title: string
  /** The short name the title gives, where the page or the lists use one. */
  name?: string | null
  below: string
  /** The title is somebody's demand: it stands in quotation marks (`demandPicture`). */
  quoted?: boolean
}

/**
 * A name that says it is one, in a word: „Hebeanlagenverordnung 2027".
 * „BuStAG" is a name to whoever knows it, and what stands last in
 * parentheses is often none („… der Autonomen Provinz Bozen (Südtirol)"); in
 * a picture the title says more than either.
 */
const NAMES_A_NORM = /gesetz|ordnung|novelle|paket/i

/**
 * „Verordnung der Bundesministerin für Arbeit, Soziales, Gesundheit, Pflege
 * und Konsumentenschutz, mit der …": the office alone fills the three lines,
 * and what the draft is about is cut. Left out, the title reads as many
 * others do, „Verordnung, mit der …"; whole it stands beside the picture.
 * A second office („im Einvernehmen mit dem Bundesminister für …") goes with
 * the first.
 */
const OFFICE = /^(\p{L}+) (?:der|des) (?:Bundesminister|\S+ Landesregierung).*?,? (?=(mit de[rm](?! Bundes(?:minister|kanzler))|über|betreffend|zu[rm]) )/u

function headlineOf({ title, name }: DetailPictureText): string {
  if (name && NAMES_A_NORM.test(name)) return name
  return title.replace(OFFICE, (_, kind: string, next: string) => (next.startsWith('mit') ? `${kind}, ` : `${kind} `))
}

/** A petition or an initiative of citizens: its title is a demand and stands in quotation marks (`demandTitle.ts`). */
export function demandPicture(title: string, below: string): DetailPictureText {
  return { title: demandOf(title), below, quoted: true }
}

/** Behind the number of an act it cites, a title names the institutions once more. */
const INSTITUTIONS = /(?<=\d\/\w+)\sdes\s(?:Europäischen\sParlaments\sund\sdes\s)?Rates/g

/**
 * An act of the EU: its number as the headline and what it is about below, as
 * on its page. The titles are long, 282 characters in the median (29.12.2026),
 * so the institutions of the acts it changes are left out.
 */
export function euActPicture(label: string, subject: string | null): DetailPictureText {
  return { title: label, below: subject?.replace(INSTITUTIONS, '') ?? PICTURE_LINE_DE.euAct }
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
  if (name || !opening || !initial || !rest || !subject) return { title, name, below: PICTURE_LINE_DE.euProposal }
  return euActPicture(`${opening} ${initial.toUpperCase()}${rest.toLowerCase()}`, subject)
}

/** Null where the title cannot be set (`setInLines`); the caller shows the picture of the level then. */
export function detailPictureSvg(text: DetailPictureText, face: Face): string | null {
  const headline = setInLines(headlineOf(text), DETAIL_HEADLINE, face, text)
  const lines = setInLines(text.below, LINE_BELOW, face)
  return headline && lines && pictureSvg(headline, DETAIL_HEADLINE, lines)
}
