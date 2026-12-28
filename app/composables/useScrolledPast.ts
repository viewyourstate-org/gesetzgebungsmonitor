/**
 * Whether the reader has scrolled past an element: it lies above the window
 * with all of it. False on the server, without an element, and in a browser
 * without IntersectionObserver. Without an element nothing is observed.
 *
 * The observer's window has no floor (`rootMargin`), so „not in it" means
 * above it and nothing else. With the true window, a jump from the page's
 * top to a chapter can carry an element from below it to above it at once:
 * outside before, outside after, and the observer says nothing.
 */
export function useScrolledPast(target: () => HTMLElement | null): Readonly<Ref<boolean>> {
  const past = ref(false)
  let observer: IntersectionObserver | null = null

  onMounted(() => {
    if (typeof IntersectionObserver === 'undefined') return
    watch(target, (el) => {
      observer?.disconnect()
      observer = null
      past.value = false
      if (!el) return
      observer = new IntersectionObserver(
        (entries) => { past.value = !entries.at(-1)!.isIntersecting },
        { rootMargin: '0px 0px 1000000px 0px' },
      )
      observer.observe(el)
    }, { immediate: true, flush: 'post' })
  })
  onBeforeUnmount(() => observer?.disconnect())
  return past
}
