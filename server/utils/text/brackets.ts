/**
 * A heading outside its brackets.
 *
 * PURE MODULE — no imports, so vitest runs it directly.
 */

/**
 * The text with its brackets blanked, one inside another included („(§ 2 Z 3
 * (neu))"). Its length is kept, so a place found in it is the place in the
 * text.
 */
export function outsideBrackets(text: string): string {
  let flat = text
  for (let i = 0; i < 2; i++) flat = flat.replace(/\([^()]*\)/g, (m) => ' '.repeat(m.length))
  return flat
}
