/**
 * GET /api/eu-recht/karte?gp= → the EU map's build report.
 *
 * PREWARM-ONLY, like `/api/stations/:gp`: no page calls this. Cold it reads
 * every draft of the period's window — Vorblätter, law texts, Erläuterungen,
 * the Länder's PDFs at one request a second, the Cellar — and keeps each
 * fact on disk (`eu/euMapStore.ts`); warm it reads the store and only what
 * changed. Then it assembles the map against the station map, awaited in
 * full, and fills the `eu-karte` cache the lists read under their budget.
 *
 * Behind the running period's build, and behind the answer, the portal is
 * asked for the consultations the three lists of `/eu-recht` do not know yet
 * (`readConsultationsAhead`): the prewarm does not wait for it. Without a map
 * the directives to transpose are asked for alone.
 *
 * `?gp=` accepts `aktuell` (the default), `vorperiode` or a period code.
 */
import { readConsultationsAhead } from '../../utils/eu/consultationService'
import { actSummariesOf, restatingOnlySummariesOf } from '../../utils/eu/euMap'
import { gpFromParam, readGpQuery, requirePlausibleGp } from '../../utils/http/params'
import { failureReason } from '../../utils/upstream/failureReason'

// Prewarm-only: `rateLimit.ts` answers 404 to anyone from outside.
export default defineEventHandler(async (event) => {
  const currentGp = await getCurrentGp()
  const gp = requirePlausibleGp(gpFromParam(readGpQuery(event), currentGp), currentGp)
  const report = await buildEuMap(gp)
  if (gp === currentGp) readAheadFor(gp).catch((err) => console.warn('[eu-konsultation] gescheitert:', failureReason(err)))
  return report
})

async function readAheadFor(gp: string): Promise<void> {
  const map = await getEuMap(gp)
  await readConsultationsAhead(map ? [...actSummariesOf(map), ...restatingOnlySummariesOf(map)] : [])
}
