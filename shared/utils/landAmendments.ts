/**
 * What a Land's motion to change a text is about and what became of it, in
 * the words the frame's row and the Landtag's step share (27.12.2026;
 * `LandAmendment`). One module of copy, so a second language replaces it.
 *
 * PURE MODULE.
 */
import type { LandAmendedPlace, LandAmendment } from '../types'
import { listDe } from './draftList/listDe'

export const LAND_AMENDMENT_OUTCOME_DE: Record<NonNullable<LandAmendment['outcome']>, string> = {
  adopted: 'Angenommen',
  refused: 'Abgelehnt',
  withdrawn: 'Zurückgezogen',
}

function placeDe({ artikel, law, units }: LandAmendedPlace): string {
  const paragraphs = units.filter((u) => u.startsWith('§ ')).map((u) => u.slice(2))
  const said = [
    ...(paragraphs.length > 1 ? [`den §§ ${listDe(paragraphs)}`] : paragraphs.map((n) => `§ ${n}`)),
    ...units.filter((u) => !u.startsWith('§ ')),
  ]
  const inPackage = artikel ? `Artikel ${artikel}${law ? ` (${law})` : ''}` : ''
  return [listDe(said, 'sowie'), inPackage].filter(Boolean).join(' in ')
}

/** Behind „Abänderungsantrag zu": „§ 50 in Artikel 1 (Raumordnungsgesetz 2009)", „den §§ 9, 11 und 13"; null where no place is known. */
export function amendedPlacesDe(places: readonly LandAmendedPlace[]): string | null {
  return places.length ? listDe(places.map(placeDe), 'sowie') : null
}

/** „Abänderungsantrag der ÖVP zu § 4": the Klub as the one that moved it, never beside the outcome alone, which reads as the Klub that refused it. */
export function landMotionDe({ mover, places }: Pick<LandAmendment, 'mover' | 'places'>): string {
  const about = amendedPlacesDe(places)
  return `Abänderungsantrag${mover ? ` der ${mover === 'GRÜNE' ? 'GRÜNEN' : mover}` : ''}${about ? ` zu ${about}` : ''}`
}

/** The motion as a step of the procedure, for every Land alike: „Abänderungsantrag der FPÖ zu § 4 im Landtag, mehrheitlich abgelehnt". */
export const landMotionStepDe = (motion: Pick<LandAmendment, 'mover' | 'places' | 'where'>, outcome: string | null): string =>
  `${landMotionDe(motion)} im ${motion.where === 'ausschuss' ? 'Ausschuss' : 'Landtag'}${outcome ? `, ${outcome}` : ''}`
