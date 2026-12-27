/**
 * A motion of the Landtag as a step of the procedure words it, for every Land
 * alike: „Abänderungsantrag der FPÖ zu § 4 im Landtag, mehrheitlich abgelehnt". The
 * Klub as the one that moved it, never beside the outcome alone, which reads
 * as the Klub that refused it.
 */
export function motionLabel(kind: string, klub: string | null, where: 'ausschuss' | 'landtag', outcome: string | null, places: string | null = null): string {
  const mover = klub ? ` der ${klub === 'GRÜNE' ? 'GRÜNEN' : klub}` : ''
  return `${kind}${mover}${places ? ` zu ${places}` : ''} im ${where === 'ausschuss' ? 'Ausschuss' : 'Landtag'}${outcome ? `, ${outcome}` : ''}`
}
