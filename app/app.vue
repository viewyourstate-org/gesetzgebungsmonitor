<script setup lang="ts">
import { de } from '@nuxt/ui/locale'
import { SITE_NAME } from '#shared/utils/siteName'
import { SHARE_IMAGE_HEIGHT, SHARE_IMAGE_WIDTH, shareImageOf } from '#shared/utils/shareImages'

const route = useRoute()
const { siteUrl } = useRuntimeConfig().public
const shareImage = computed(() => shareImageOf(route.path))

useHead({
  titleTemplate: (title) =>
    title ? `${title} · ${SITE_NAME}` : SITE_NAME,
  // Canonical strips query strings: filtered list views are views of the
  // same resource, and shared URLs with params must not split page rank.
  link: [{ rel: 'canonical', href: () => `${siteUrl}${route.path}` }],
})

// Site-wide share defaults; each page sets its own ogTitle/ogDescription
// (`usePageSeo`), and home and the detail pages a preview of their own. The
// picture follows from the address alone; a detail page sets its own
// (`useDetailShareImage`).
useSeoMeta({
  ogSiteName: SITE_NAME,
  ogLocale: 'de_AT',
  ogType: 'website',
  // Same URL as the canonical: a share of a filtered list unfurls as the list.
  ogUrl: () => `${siteUrl}${route.path}`,
  ogImage: () => `${siteUrl}${shareImage.value.path}`,
  ogImageWidth: SHARE_IMAGE_WIDTH,
  ogImageHeight: SHARE_IMAGE_HEIGHT,
  ogImageAlt: () => shareImage.value.alt,
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <UApp :locale="de">
    <!-- A client-side navigation keeps the old page on screen until the new
         one's awaited fetches resolve — on a cold cache one to four seconds
         in which a click looked like it had done nothing. The bar says it
         did. Ink, not blue or yellow: it is neither something to do nor
         something to look at (one hue, one meaning). Nuxt's 200 ms throttle
         keeps it off warm navigations. -->
    <NuxtLoadingIndicator color="var(--color-ink)" :height="2" />
    <!-- Says the new page's title to a screen reader: a client-side
         navigation loads no document, so nothing else tells it that the
         page has changed (WCAG 4.1.3). -->
    <NuxtRouteAnnouncer />
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </UApp>
</template>
