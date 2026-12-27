import type { InjectionKey, ShallowRef } from 'vue'
import type { RailMark } from './railMarks'

/** A chapter as `DetailSection` registers it. `id` and `heading` are getters there, so a chapter that is renamed is read anew. */
export interface Chapter {
  readonly id: string
  readonly heading: string
  readonly el: HTMLElement
}

/**
 * The chapters the page renders right now, for the navigation beside its
 * column (`ChapterNav`): each `DetailSection` adds itself once it is mounted
 * and leaves with it, in no particular order (`inPageOrder`). Not in
 * `detailPage.ts` with the skeleton's other keys: the tests read that file,
 * and their type check knows no `HTMLElement`.
 */
export const DETAIL_CHAPTERS: InjectionKey<Set<Chapter>> = Symbol('detail-chapters')

/** Reads the marks of the rail in the page's state card, for the same navigation: the rail puts it here (`useDetailRail`). Null on a page whose card has none. */
export const DETAIL_RAIL: InjectionKey<ShallowRef<(() => readonly RailMark[]) | null>> = Symbol('detail-rail')
