/**
 * The picture a shared link to a detail page shows, in place of its level's
 * (`app.vue`): one with the title of the draft, law, petition or act. Until
 * the page's data is there the level's stays.
 */
import type { MaybeRefOrGetter } from 'vue'
import { detailShareImageOf } from '#shared/utils/shareImages'

/** @param page The page's path and title: the whole one, since the picture may be headed with a short name; a demand in its quotation marks (`demandTitle.ts`). */
export function useDetailShareImage(page: MaybeRefOrGetter<{ path: string; title: string } | null>): void {
  const { siteUrl } = useRuntimeConfig().public
  const image = computed(() => {
    const p = toValue(page)
    return p && detailShareImageOf(p.path, p.title)
  })
  useSeoMeta({
    // Undefined and not null: null takes the level's picture away too.
    ogImage: () => (image.value ? `${siteUrl}${image.value.path}` : undefined),
    ogImageAlt: () => image.value?.alt,
  })
}
