/**
 * The one reader of RIS's `"CODE (long name)"` Einbringende Stelle — the
 * code, the long name, and how close two ministries are to each other.
 *
 * PURE MODULE — no Nuxt auto-imports, no I/O, so vitest can execute it
 * directly. `MINISTRY_LINEAGE` is measured per GP and feeds the join's
 * ministry weight.
 */

/**
 * One Ministerium, two codes: RIS writes some without umlauts, and the two
 * sources shorten the same long name differently. RIS's code → Parliament's,
 * each read off the pairs whose title and Frist agree (GP XXII–XXVI).
 */
const SPELLING: Record<string, string> = {
  BMKOES: 'BMKÖS',
  BMOEDS: 'BMÖDS',
  BMLFUW: 'BMLFU',
  BMSG: 'BMSGK',
  BMWA: 'BMWUA',
}

/**
 * Ministry lineage groups for GP XXVII (competence moves, state-secretary
 * drafts filed under BKA). Derived from co-occurrence on the corpus — must
 * be re-derived per GP and its exceptions reviewed: every new government
 * brings new codes, and a hardcoded group is wrong for the next one.
 */
const MINISTRY_LINEAGE: readonly (readonly string[])[] = [
  ['BMA', 'BMAW', 'BMDW', 'BMAFJ', 'BMASGK'],
  ['BMSGPK', 'BMASGK', 'BMAFJ'],
  ['BMLRT', 'BML', 'BMNT', 'BMK'],
  ['BMVIT', 'BMK', 'BMNT'],
  ['BMJ', 'BMVRDJ'],
  ['BKA', 'BMEUV', 'BMFFIM', 'BMVRDJ', 'BMKÖS'],
  // GP XXVIII (government of March 2025): successor codes
  ['BMBWF', 'BMB', 'BMFWF'],
  ['BMK', 'BMLUK', 'BMIMI', 'BML'],
  ['BMSGPK', 'BMASGPK'],
  ['BMAW', 'BMWET', 'BMWKMS', 'BMDW'],
  ['BKA', 'BMEIF'],
  // Energy went from the BMK to the BMWET (measured 14.11.2026: the draft
  // „EAG-Investitionszuschüsseverordnung-Strom-Novelle 2025" is the BMK's,
  // BGBl. II Nr. 76/2025 under the same title the BMWET's). A group of its
  // own: the BMK's other successors are not the BMWET's kin.
  ['BMK', 'BMWET'],
  // The ministries of July 2016 and January 2018, each pair read off drafts
  // whose Kundmachung the successor issued under the same title (30.12.2026:
  // without them 43 drafts read „keine Kundmachung gefunden" and two named
  // the next Novelle). RIS files the BMASGK's Verordnungen under the BMGF
  // until December 2018, so that pair works both ways.
  ['BMBF', 'BMB'],
  ['BMG', 'BMGF'],
  ['BMGF', 'BMASGK'],
  ['BMLFU', 'BMNT'],
  ['BMWFW', 'BMBWF'],
  ['BMWFW', 'BMDW'],
  ['BMLVS', 'BMLV'],
  // The ministries of March 2007, February 2009 and March 2014, read off the
  // same way. Not here: BMBWK → BMWF (2007). It would give one draft its
  // Kundmachung and take it from three, the Doktoratsstudien for graduates of
  // the Fachhochschulen (BGBl. II Nr. 238/2007, 239/2007), which the BMWF's
  // Verordnungen of the year after fit better by title.
  ['BMGF', 'BMGFJ'],
  ['BMBWK', 'BMUKK'],
  ['BMSGK', 'BMSK'],
  ['BMGFJ', 'BMG'],
  ['BMSK', 'BMASK'],
  ['BMUKK', 'BMBF'],
  ['BMWF', 'BMWFW'],
  ['BMWFJ', 'BMWFW'],
]

/** "BKA (Bundeskanzleramt)" → "BKA"; two long-name-only variants mapped by hand. */
export function ministryCodeOf(stelle: string | null): string {
  const m = /^([A-ZÄÖÜ]{2,8})\s*\(/.exec(stelle ?? '')
  if (m) return m[1]!
  const s = (stelle ?? '').toLowerCase()
  if (s.includes('eu und verfassung')) return 'BMEUV'
  if (s.includes('frauen, familie, integration und medien')) return 'BMFFIM'
  if (s.includes('europa, integration und familie')) return 'BMEIF'
  return stelle ?? ''
}

/* The long name's reader, `ministryNameOf`, lives in
 * `shared/utils/searchHaystack.ts` since 12.11.2026: the search's strike
 * tokens need it, and they are built in the browser now too. */

/**
 * BOTH sides are spelled the same way before they are compared. Until
 * 14.11.2026 only `risCode` was: the draft → BGBl. II join passes two RIS
 * codes, so „BMKOES" on the draft never met „BMKOES" on the Kundmachung, and
 * two Verordnungen der Bundesregierung (BGBl. II Nr. 214/2024, 215/2024)
 * counted as a foreign Ressort's.
 */
export function ministryScore(meCodes: ReadonlySet<string>, risCode: string): number {
  const rc = SPELLING[risCode] ?? risCode
  const own = [...meCodes].map((c) => SPELLING[c] ?? c)
  if (own.includes(rc)) return 1
  for (const g of MINISTRY_LINEAGE) {
    if (g.includes(rc) && own.some((c) => g.includes(c))) return 0.5
  }
  return 0
}
