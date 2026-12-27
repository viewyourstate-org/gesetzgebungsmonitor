const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50 }

/** „XII" → 12. */
export function romanValue(r: string): number {
  let total = 0
  for (let i = 0; i < r.length; i++) {
    const v = ROMAN[r[i]!] ?? 0
    total += v < (ROMAN[r[i + 1]!] ?? 0) ? -v : v
  }
  return total
}
