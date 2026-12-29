/**
 * The picture of one draft (29.12.2026): its title, and under it what kind of
 * draft it is and whose. Nothing that changes while the draft goes its way
 * (`shared/utils/shareImages.ts`).
 *
 * Pure module.
 */
import type { Face } from './face'
import { setInLines } from './lines'
import { DRAFT_HEADLINE, LINE_BELOW, pictureSvg } from './picture'

export interface DraftPictureText {
  title: string
  /** The short name the title gives, where the page heads the draft with one. */
  name: string | null
  below: string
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

function headlineOf({ title, name }: DraftPictureText): string {
  if (name && SPELT_OUT.test(name)) return name
  return title.replace(OFFICE, (_, kind: string, next: string) => (next.startsWith('mit') ? `${kind}, ` : `${kind} `))
}

/** Null where the title cannot be set (`setInLines`); the caller shows the picture of the level then. */
export function draftPictureSvg(text: DraftPictureText, face: Face): string | null {
  const headline = setInLines(headlineOf(text), DRAFT_HEADLINE, face)
  const lines = setInLines(text.below, LINE_BELOW, face)
  return headline && lines && pictureSvg(headline, DRAFT_HEADLINE, lines)
}
