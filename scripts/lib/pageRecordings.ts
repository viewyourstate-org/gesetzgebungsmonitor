/**
 * Where the pages get their data when the built server is checked
 * (`builtServer.ts`: the SSR smoke test and `pnpm ci:a11y`).
 *
 * Parliament and RIS: the cassette; what it lacks is fetched once.
 * EVERYTHING ELSE COMES FROM THIS REPOSITORY OR NOT AT ALL:
 * a Land's or the EU's site is never asked by a check that runs before every
 * merge and on every push (CLAUDE.md, „Gotchas"). What the tests' recordings
 * hold is answered from them, every other request is refused, and the page
 * then shows its gap, which is a state of the page worth checking too. The
 * refusal is a 403, the one answer no reader asks again after (a 503 is asked
 * three times, with pauses); a host with recordings answers 404, since a 403
 * would close it for them too.
 *
 * A recording is found by the address the reader itself builds, so a reader
 * that asks differently one day no longer finds it: the page shows a gap, and
 * the run says so (`shows` in `a11yPages.ts`).
 */
import { readFileSync } from 'node:fs'
import { dossierUrl } from '../../server/utils/eu/cellarDossier'
import { proposalUrl } from '../../server/utils/eu/cellarVorschlag'
import { eciDetailsUrl, eciListUrl } from '../../server/utils/eu/eciRegister'
import { saveEuStore, emptyStore } from '../../server/utils/eu/euMapStore'
import { initiativeUrl, openWindowsUrl } from '../../server/utils/eu/haveYourSay'
import { bundLandStore } from '../../server/utils/bund-land/bundLandStore'
import { parseVbgPeriods, VBG_LIS, VBG_LIS_FORM, vbgSearchUrl } from '../../server/utils/laender/antraege/vorarlberg'
import { OOE_GESETZE, OOE_GESETZE_ARCHIV, ooeDetailUrl } from '../../server/utils/laender/oberoesterreich'
import { WIEN_LIST, WIEN_STATEMENTS } from '../../server/utils/laender/wien'

const FIXTURES = new URL('../../tests/fixtures/', import.meta.url)
const fixture = (file: string): Buffer => readFileSync(new URL(file, FIXTURES))

/** The hosts the run may ask when the cassette has no answer. */
const OPEN_HOSTS: ReadonlySet<string> = new Set(['www.parlament.gv.at', 'data.bka.gv.at', 'ogd.ris.bka.gv.at', 'www.ris.bka.gv.at'])

/* Vorarlberg's motions of the 32nd period, two of them: the reader pauses
 * five seconds between two requests, recorded ones too, so the page of a
 * whole period would be ready after a minute and a half. */
const VBG = 'landtag-antraege/vbg'
const VBG_32 = parseVbgPeriods(fixture(`${VBG}/form.html`).toString('utf8')).find((p) => p.number === 32)!

/** Each recorded answer under the address it was given at. */
const RECORDED: ReadonlyMap<string, string> = new Map([
  [dossierUrl('32024L0825'), 'eu-dossier/32024L0825.json'],
  [proposalUrl('52026PC0308'), 'eu-vorschlag/vorschlag-52026PC0308.json'],
  [openWindowsUrl(0), 'eu-portal/open-windows.json'],
  [initiativeUrl(13192), 'eu-portal/initiative-13192.json'],
  [eciListUrl(), 'eu-eci/search-ongoing-de-2026-12-25.json'],
  [eciDetailsUrl(2026, 9), 'eu-eci/details-ongoing.json'],
  [WIEN_LIST, 'laender/wien-2026-12-29.html'],
  [WIEN_STATEMENTS, 'laender/wien-stellungnahmen-2026-10-30.html'],
  [OOE_GESETZE, 'laender/ooe-gesetze-2026-10-22.html'],
  [OOE_GESETZE_ARCHIV, 'laender/ooe-gesetze-archiv-2026-10-22.html'],
  [ooeDetailUrl('2026', '16121'), 'laender/ooe-detail-16121-2026-10-22.html'],
  [VBG_LIS_FORM, `${VBG}/form.html`],
  [vbgSearchUrl(VBG_32, 1), 'a11y/vbg-antraege-32.html'],
  ...['C341D50D1F33420CC1258E2800350B6F', 'E6A520E93A18E280C1258D10002B6118'].map((id) => [`${VBG_LIS}/0/${id}?OpenDocument`, `${VBG}/${id}.html`] as const),
])

const RECORDED_HOSTS = new Set([...RECORDED.keys()].map((url) => new URL(url).host))

/** The recorded answer, a refusal for a source that is not asked, null where the cassette and the network decide. */
export function recordedAnswer(url: string): Response | null {
  const file = RECORDED.get(url)
  if (file) return new Response(new Uint8Array(fixture(file)), { headers: { 'content-type': file.endsWith('.json') ? 'application/json' : 'text/html; charset=utf-8' } })
  const { host } = new URL(url)
  return OPEN_HOSTS.has(host) ? null : new Response('nicht aufgezeichnet', { status: RECORDED_HOSTS.has(host) ? 404 : 403 })
}

/**
 * The two overviews the prewarm builds on the live server, EU acts and
 * Grundsatzgesetze with the drafts that carry them out: a few recorded facts
 * each, written into the run's own state folder. Without them an act's page
 * answers „wird gerade aufgebaut". `BM_STATE_DIR` is set before this runs.
 */
export async function seedOverviews(): Promise<void> {
  const facts = (name: string) => JSON.parse(fixture(`a11y/${name}-XXVIII.json`).toString('utf8')) as object
  const saved = await Promise.all([
    saveEuStore('XXVIII', { ...emptyStore(), ...facts('eu-recht') }),
    bundLandStore.save('XXVIII', { ...bundLandStore.empty(), ...facts('bund-land') }),
  ])
  if (saved.includes(false)) throw new Error('Die Übersichten für EU-Akte und Grundsatzgesetze ließen sich nicht anlegen.')
}
