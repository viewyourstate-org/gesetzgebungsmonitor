/**
 * An Anlage that one text prints behind its last § and the other files as a
 * document of its own (27.12.2026).
 *
 * PURE MODULE.
 *
 * A draft is one PDF, its Anlagen at its end; a sixth of the
 * Landesgesetzblätter in RIS name theirs beside the law, as signed PDFs that
 * no reader opens. Compared as read, the Anlage stood as struck from the
 * draft's last § although the Landesgesetzblatt carries it (Burgenland LGBl.
 * Nr. 9/2021, „TARIF über das Ausmaß der Verwaltungsabgaben"). So the text
 * that prints it is compared without it, and the page says that the Anlagen
 * are not compared and links them (`annexesUnread`).
 *
 * Only where the other text files Anlagen apart and prints none itself: a
 * law that has none any more lost it, and shows so.
 */
import type { LawUnit, TextBlock } from '../lawtext/lawUnits'

/** RIS's class of an Anlage's heading, which the reader of a draft's PDF gives its own. */
export const ANNEX_CLS = 'ueberschrift/anlage'

/** What a comparison needs of a text as read (`ReadText`). */
export interface TextWithAnnexes {
  units: LawUnit[] | null
  annexes?: readonly unknown[]
}

const opensAnnex = (b: TextBlock): boolean => b.cls === ANNEX_CLS

/** Where the Anlagen begin in the text's last unit; -1 where it prints none behind its law. */
function annexAt(units: readonly LawUnit[]): number {
  return units.at(-1)?.blocks.findIndex(opensAnnex) ?? -1
}

/** The units without the Anlagen printed behind the law. */
function withoutAnnexes(units: LawUnit[]): LawUnit[] {
  const last = units.at(-1)!
  const blocks = last.blocks.slice(0, annexAt(units))
  return [...units.slice(0, -1), { ...last, blocks, text: blocks.map((b) => b.text).join(' ') }]
}

/** Both texts' units, each without the Anlagen that the other files apart. */
export function withoutAnnexesApart(texts: readonly [TextWithAnnexes, TextWithAnnexes]): [LawUnit[] | null, LawUnit[] | null] {
  const [from, to] = texts
  const without = (text: TextWithAnnexes, other: TextWithAnnexes): LawUnit[] | null =>
    text.units && other.units && other.annexes?.length && annexAt(text.units) > 0 && annexAt(other.units) < 0 ? withoutAnnexes(text.units) : text.units
  return [without(from, to), without(to, from)]
}
