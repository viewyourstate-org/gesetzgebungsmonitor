/**
 * What a list says while the register of a Landtag is not read
 * (`LandConsultation.landtagUnread`, 27.12.2026): after a restart, during a
 * block, or where the read failed. Its rows then stand at the Begutachtung,
 * and a station's tab counts too few. One sentence per list, for every Land
 * it is true of; on a draft's own page the gap stands at the Vorlage
 * (`LandDraftDetail.chainGap`).
 */
import type { DraftStation, LandCode, LandConsultation } from '../types'
import { listDe } from './draftList/listDe'
import { LAND_CODES } from './laender'

/** The Landtage whose register places a list's rows, and the stations it gives them: Steiermark's the Vorlage and the law its title finds, no Beschluss (`stmkListStages`). */
const REGISTERS: Partial<Record<LandCode, { landtag: string; from: string; gives: readonly DraftStation[] }>> = {
  bgld: { landtag: 'des Burgenländischen Landtags', from: 'dem Burgenland', gives: ['rv', 'parlament', 'bgbl'] },
  stmk: { landtag: 'des Landtags Steiermark', from: 'der Steiermark', gives: ['rv', 'bgbl'] },
}

type LandWay = Pick<LandConsultation, 'land' | 'stage' | 'landtagUnread'>

/**
 * Whether a draft may be further than its row says, for its Landtag's
 * register is not read. Under `stations`: whether the row stands there too
 * early (the Begutachtung) or may be missing there.
 */
export function isLandWayUnread(d: LandWay, stations: readonly DraftStation[] = []): boolean {
  if (d.stage || !d.landtagUnread) return false
  return !stations.length || stations.includes('begutachtung') || !!REGISTERS[d.land]?.gives.some((s) => stations.includes(s))
}

/** The Länder of these rows whose register was not read and could move one of them (`isLandWayUnread`). */
export function landsWayUnread(rows: readonly LandWay[], stations: readonly DraftStation[] = []): LandCode[] {
  const unread = new Set(rows.filter((d) => isLandWayUnread(d, stations)).map((d) => d.land))
  return LAND_CODES.filter((land) => unread.has(land))
}

/**
 * The sentence for a list's rows, without its lead word (`unavailable`);
 * null where every register that could place one was read. `rows`: those the
 * list holds under every control but the station, which is `stations`.
 */
export function landtagUnreadDe(rows: readonly LandWay[], stations: readonly DraftStation[] = []): string | null {
  const registers = landsWayUnread(rows, stations).flatMap((land) => REGISTERS[land] ?? [])
  if (!registers.length) return null
  const drafts = `Entwürfe aus ${listDe(registers.map((r) => r.from))}`
  const effect = !stations.length || stations.includes('begutachtung') ? `${drafts} schon weiter sein können, als hier steht` : `hier ${drafts} fehlen können`
  return `die Regierungsvorlagen ${listDe(registers.map((r) => r.landtag))}, weshalb ${effect}.`
}
