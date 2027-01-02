/**
 * The pages `pnpm ci:a11y` opens: at least one address for every page of the
 * site, and each state of a page that draws something of its own.
 *
 * A NEW PAGE IS CHECKED OR THE TESTS ARE RED: `tests/a11y.test.ts` holds the
 * keys against the files under `app/pages`, so nobody has to remember this
 * list. Everything on a page is found by the checks themselves
 * (`a11yChecks.ts`); only a state that needs an address of its own belongs
 * here (a filtered list, a row opened by its link, a draft with a
 * Regierungsvorlage).
 *
 * Numbers are of procedures that are over or recorded (`pageRecordings.ts`),
 * so a page looks the same next month. One address is asked of the running
 * list instead: a draft whose Frist runs shows the door to take part, and no
 * fixed number keeps one.
 */

export interface PageAddress {
  path: string
  /** What the page must show, for an address whose data is a recording: without it the run would check a gap and call the page good. */
  shows?: string
  /** The answer's status, 200 unless said. */
  status?: number
}

/** The first draft of the list whose Frist runs (`/api/drafts?status=open`), and what only such a page shows. */
export interface OpenDraft {
  openDraft: { shows: string }
}

export type A11yAddress = string | PageAddress | OpenDraft

/** By the route as its file under `app/pages` writes it (`SITE_PAGE_TEMPLATES`). */
export const A11Y_PAGES: Readonly<Record<string, readonly A11yAddress[]>> = {
  '/': ['/'],
  '/abonnieren': ['/abonnieren'],
  '/bund': ['/bund'],
  // With a span of the reader's own there is a calendar to open.
  '/bund/anliegen': ['/bund/anliegen', '/bund/anliegen?von=2026-01-01&bis=2026-03-31'],
  '/bund/entwuerfe': ['/bund/entwuerfe', '/bund/entwuerfe?gp=XXVII&status=all&station=bgbl'],
  // 95/ME XXVII became law after changes: every station, both comparisons. 67/ME XXVIII has the Lesefassung.
  '/bund/entwuerfe/[gp]/[inr]': ['/bund/entwuerfe/XXVII/95', '/bund/entwuerfe/XXVIII/67', { openDraft: { shows: 'Stellungnahme als Privatperson' } }],
  '/bund/entwuerfe/[id]': ['/bund/entwuerfe/BEGUT_C769778C_3342_41D1_A1DF_931D7F4BBF1B'],
  '/bund/[kind]/[gp]/[inr]': ['/bund/vorlagen/XXVIII/97', '/bund/antraege/XXVIII/372', '/bund/ausschussantraege/XXVIII/14', '/bund/staatsvertraege/XXVIII/119'],
  '/bund/gesetze/[year]/[number]': [{ path: '/bund/gesetze/2026/2', shows: 'Schulorganisationsgesetz' }],
  '/bund/petitionen/[gp]/[nr]': ['/bund/petitionen/XXVIII/13'],
  '/bund/buergerinitiativen/[gp]/[nr]': ['/bund/buergerinitiativen/XXVIII/1'],
  '/bund/volksbegehren/[gp]/[nr]': ['/bund/volksbegehren/XXVIII/98'],
  '/bund/bundesratspetitionen/[nr]': ['/bund/bundesratspetitionen/56'],
  '/daten': ['/daten'],
  '/datenschutz': ['/datenschutz'],
  '/eu': ['/eu'],
  '/eu/anliegen': ['/eu/anliegen'],
  '/eu/vorhaben': ['/eu/vorhaben'],
  '/eu-recht': ['/eu-recht'],
  '/eu/[kind]/[year]/[number]': [{ path: '/eu/richtlinien/2024/825', shows: '2024/825' }],
  '/eu/vorschlaege/[year]/[number]': [{ path: '/eu/vorschlaege/2026/308', shows: 'COM(2026) 308' }],
  '/eu/initiativen/[id]': [{ path: '/eu/initiativen/13192', shows: 'Rückmeldung' }],
  '/eu/buergerinitiativen/[year]/[number]': [{ path: '/eu/buergerinitiativen/2026/9', shows: 'ECI(2026)000009' }],
  '/feedback': ['/feedback'],
  '/genauigkeit': ['/genauigkeit'],
  '/impressum': ['/impressum'],
  '/laender': ['/laender'],
  '/laender/alle': ['/laender/alle'],
  '/laender/[land]': ['/laender/oberoesterreich', '/laender/kaernten'],
  '/laender/[land]/entwuerfe/[id]': [{ path: '/laender/oberoesterreich/entwuerfe/2026-16121', shows: 'Oberösterreich' }],
  '/laender/[land]/antraege/[id]': [{ path: '/laender/vorarlberg/antraege/32-104-2026', shows: 'Gemeindegesetz' }],
  '/laender/[land]/gesetze/[year]/[nr]': ['/laender/salzburg/gesetze/2026/108'],
  '/quellen': ['/quellen'],
  '/rechtslage': ['/rechtslage', { path: '/rechtslage?zeile=wien', shows: 'Grundlage' }],
  '/suche': ['/suche', '/suche?q=klima'],
  '/ueber': ['/ueber'],
  '/vision': ['/vision'],
  '/vision/aenderungen': ['/vision/aenderungen', { path: '/vision/aenderungen?quelle=bund&dokument=entwurf', shows: 'Prompt kopieren' }],
  '/vision/luecken': ['/vision/luecken'],
  '/wege': ['/wege'],
  '/workshop': ['/workshop'],
  '/zahlen': ['/zahlen'],
  '/zugriffe': ['/zugriffe'],
  // No page of its own: `app/error.vue`, for an address that does not exist.
  '(error)': [{ path: '/gibt-es-nicht', status: 404 }],
}
