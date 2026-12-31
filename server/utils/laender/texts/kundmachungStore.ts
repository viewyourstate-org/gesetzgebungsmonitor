/**
 * What the texts decided of a Land's drafts from before RIS's authentic
 * Landesgesetzblätter (`resolveKundmachung`), on disk, one file per Land
 * (`<stateDir>/land-kundmachung/<land>.json`), through the store the maps
 * use (`cache/factStore.ts`).
 *
 * WHY (30.12.2026): Salzburg's register reaches back to 2004, and since
 * these drafts are decided too, the lists of the old periods ask for some
 * 460 decisions (927 before the others were committed, `lgblChecked.ts`),
 * each the draft's PDF from the Land's site and a text or more from RIS.
 * Held in memory alone, every restart asked for all of them again, for
 * answers that no longer change: the older collection is closed, and the
 * two years in which a draft's law can stand are long over.
 *
 * WHAT IS KEPT: a decision every read of which answered, „undecided" among
 * them; the draft's text is not. Not one that brings the Landtag's
 * procedure with it (a find of 2015 or later): the week in memory is
 * enough for those few.
 *
 * READ AGAIN where the draft's title, dates or documents or the title
 * search's answer are others, and all of them with a new
 * `KUNDMACHUNG_READER_VERSION`.
 */
import type { LandCode, LandConsultation } from '#shared/types'
import { LGBL_AUTHENTIC_FROM } from '#shared/utils/lgblCollections'
import { createFactStore, fingerprintOf, type StoreFile } from '../../cache/factStore'
import { filedAt } from '../lgblSearch'
import type { KundmachungVerdict } from './kundmachung'

/**
 * Bump with any change to what `resolve` says of a draft: which candidates
 * are read (`wordingCandidates`, `shortTitled`), how they are scored
 * (`shingles`, `pickByWording`, `amendmentChain`), how a draft's PDF is read
 * (`draftSource`), or the thresholds.
 */
export const KUNDMACHUNG_READER_VERSION = 2

interface KeptVerdict { verdict: KundmachungVerdict }

const store = createFactStore<KeptVerdict>({
  subdir: 'land-kundmachung',
  shape: 1,
  readerVersion: KUNDMACHUNG_READER_VERSION,
  label: 'land-kundmachung',
  keyPattern: /^[a-z]{1,4}$/,
})

/** Each Land's file, loaded once: a page and the lists' map decide side by side, and each save writes all that is known. */
const files = new Map<LandCode, Promise<StoreFile<KeptVerdict>>>()
function fileOf(land: LandCode): Promise<StoreFile<KeptVerdict>> {
  let file = files.get(land)
  if (!file) files.set(land, file = store.load(land).then((loaded) => loaded ?? store.empty()))
  return file
}

type DecidedDraft = Pick<LandConsultation, 'id' | 'title' | 'startedAt' | 'placedAt' | 'fristGap' | 'deadline' | 'documents' | 'stage' | 'lgblSearch'>

const isKept = (land: LandCode, d: DecidedDraft): boolean => (filedAt(d) ?? '9') < LGBL_AUTHENTIC_FROM[land]

const fingerprint = (d: DecidedDraft): string => fingerprintOf(d.documents.map((doc) => doc.url), {
  titel: d.title,
  beginn: filedAt(d),
  frist: d.deadline,
  suche: d.stage && d.stage !== 'unknown' ? d.stage.detail : d.lgblSearch,
})

/** The stored decision; undefined where there is none for the draft as it is now. */
export async function keptVerdict(land: LandCode, d: DecidedDraft): Promise<KundmachungVerdict | undefined> {
  if (!isKept(land, d)) return undefined
  const held = (await fileOf(land)).entries[d.id]
  return held?.fingerprint === fingerprint(d) ? held.fact.verdict : undefined
}

export async function keepVerdict(land: LandCode, d: DecidedDraft, verdict: KundmachungVerdict): Promise<void> {
  if (!isKept(land, d) || (verdict && verdict !== 'widerlegt' && verdict.landtag)) return
  const file = await fileOf(land)
  file.entries[d.id] = { fingerprint: fingerprint(d), readAt: new Date().toISOString(), fact: { verdict } }
  await store.save(land, file)
}

/** For tests: forget what was loaded, as a restart does. */
export const forgetLoadedVerdicts = (): void => files.clear()
