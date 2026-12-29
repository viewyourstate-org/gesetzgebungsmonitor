/**
 * The picture a shared link to a draft shows, in place of its level's
 * (`app.vue`): the draft's own, with its title. Until the draft is there the
 * level's stays.
 */
import type { MaybeRefOrGetter } from 'vue'
import { draftShareImageOf } from '#shared/utils/shareImages'

/** @param draft The page's path and what it is headed with. */
export function useDraftShareImage(draft: MaybeRefOrGetter<{ path: string; title: string } | null>): void {
  const { siteUrl } = useRuntimeConfig().public
  const image = computed(() => {
    const d = toValue(draft)
    return d && draftShareImageOf(d.path, d.title)
  })
  useSeoMeta({
    ogImage: () => image.value && `${siteUrl}${image.value.path}`,
    ogImageAlt: () => image.value?.alt,
  })
}
