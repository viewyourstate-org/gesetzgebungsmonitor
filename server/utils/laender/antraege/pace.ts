/**
 * The pace at which a Landtag's register is asked, one pacer per host and
 * process: every read of it, for the motions (`antraegeService.ts`) or a
 * draft's way (`../bgldLandtagStore.ts`), takes its turn there. Steiermark's
 * PALLAST has its own, slower one (`STMK_PACER`).
 */
import { pauseFile } from '../pauseFile'
import { SitePacer } from '../session'

/** At most one request per host this often (coordinator's pace, 19.12.2026: at least five seconds). */
const LANDTAG_GAP_MS = 5_000
/** No request to a host for this long after it answered 403. */
const LANDTAG_PAUSE_MS = 2 * 60 * 60 * 1000
/** The longest a request waits for its turn. One read per Land at a time, so the queue is the read itself. */
const LANDTAG_MAX_WAIT_MS = 5 * 60 * 1000

export const landtagPacer = (host: string): SitePacer =>
  new SitePacer(LANDTAG_GAP_MS, LANDTAG_PAUSE_MS, LANDTAG_MAX_WAIT_MS, pauseFile(`landtag-${host.replace(/[^a-z0-9.-]/gi, '_')}`))
