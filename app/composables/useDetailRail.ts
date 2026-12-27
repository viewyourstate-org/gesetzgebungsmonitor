/**
 * Hands a rail's marks to the detail page it stands on, for the margin that
 * repeats them once the state card has scrolled away (`ChapterNav`). Called
 * by the rails themselves, so no page writes a line for it. A rail on any
 * other page has nobody to hand them to, and nothing happens.
 *
 * Once mounted, and in the browser only, as the chapters register
 * (`DetailSection`): the margin is never drawn on the server.
 */
import { DETAIL_RAIL } from '~/utils/detailChapters'
import type { RailMark } from '~/utils/railMarks'

export function useDetailRail(marks: () => readonly RailMark[]): void {
  const rail = inject(DETAIL_RAIL, null)
  if (!rail) return
  onMounted(() => { rail.value = marks })
  onBeforeUnmount(() => { if (rail.value === marks) rail.value = null })
}
