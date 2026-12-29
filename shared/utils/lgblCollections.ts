/**
 * RIS's two collections of Landesgesetzblätter: the authentic ones, and
 * those from before, which RIS titles „Landesgesetzblatt nicht authentisch"
 * (30.12.2026).
 *
 * Pure module.
 */
import type { LandCode } from '../types'

/**
 * The first day the Land's authentic Landesgesetzblätter cover
 * (`LgblAuth`), by their first entries: 2014 in Kärnten, Steiermark, Tirol
 * and Wien, 2015 in the others. What was kundgemacht before stands in the
 * older collection (`Lgbl`), which has none of Wien's and keeps
 * Niederösterreich's apart (`LgblNO`).
 */
export const LGBL_AUTHENTIC_FROM: Record<LandCode, string> = {
  bgld: '2015-01-01', ktn: '2014-01-01', noe: '2015-01-01', ooe: '2015-01-01', sbg: '2015-01-01', stmk: '2014-01-01', t: '2014-01-01', vbg: '2015-01-01', w: '2014-01-01',
}

/** An entry of the older collection as a reader opens it. The address RIS's data gives stands on the host of its files. */
export const risOlderLgblUrl = (documentId: string): string =>
  `https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Lgbl&Dokumentnummer=${encodeURIComponent(documentId)}`

/** Whether a Landesgesetzblatt, „LGBl. Nr. 93/2014", is from before the Land's authentic ones. */
export const isOlderLgbl = (land: LandCode, nr: string): boolean => {
  const year = /\/(\d{4})$/.exec(nr)?.[1]
  return year !== undefined && year < LGBL_AUTHENTIC_FROM[land].slice(0, 4)
}
