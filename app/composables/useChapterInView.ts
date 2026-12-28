/**
 * The chapter of a detail page the reader is at, for `ChapterNav` to mark;
 * the rule is `chapterInView`. Null on the server, above the first chapter
 * and in a browser without IntersectionObserver.
 *
 * `chapters` is null while nobody looks (`ChapterNav` on a narrow window):
 * then nothing is observed and nothing listened for. An empty list is a page
 * whose chapters are still to come.
 *
 * An observer reports each chapter that crosses the reading line, by
 * scrolling or because the page grew or a fold closed. The page's very end
 * is no crossing, so a scroll listener watches for that alone.
 *
 * Any link into the page counts as followed, the state card's rail
 * included, and the address the page was opened with. It counts until the
 * reader moves on (`USER_INPUT`; the press that follows the link comes
 * before its click).
 */
import { USER_INPUT } from '~/utils/anchorHold'
import { READING_LINE, chapterInView } from '~/utils/chapterNav'
import type { Chapter } from '~/utils/detailChapters'

export function useChapterInView(chapters: Readonly<Ref<readonly Chapter[] | null>>): Readonly<Ref<Chapter | null>> {
  const current = shallowRef<Chapter | null>(null)
  let observer: IntersectionObserver | null = null
  let followed = ''
  let atEnd = false

  const pageEnds = () => {
    const { scrollHeight, clientHeight } = document.documentElement
    // 2 px: `scrollY` is a fraction, the heights are rounded.
    return scrollY > 0 && scrollY + clientHeight >= scrollHeight - 2
  }
  const mark = () => {
    const list = chapters.value
    if (!list) return
    const target = document.getElementById(followed)
    atEnd = pageEnds()
    const index = chapterInView(list.map((c) => c.el.getBoundingClientRect().top), {
      height: document.documentElement.clientHeight,
      atEnd,
      // The rail leads to a sub-section too („Im Bundesrat"): then it is the chapter around it.
      followed: list.findIndex((c) => c.el.contains(target)),
    })
    current.value = list[index] ?? null
  }
  const onScroll = () => {
    if (pageEnds() !== atEnd) mark()
  }
  const onInput = () => { followed = '' }
  const onClick = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null
    if (!link) return
    followed = link.getAttribute('href')!.slice(1)
    // Once the browser has jumped: a jump within the last screen crosses no line.
    requestAnimationFrame(mark)
  }
  const listen = () => {
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('click', onClick)
    for (const type of USER_INPUT) addEventListener(type, onInput, { capture: true, passive: true })
  }
  const stop = () => {
    observer?.disconnect()
    observer = null
    removeEventListener('scroll', onScroll)
    removeEventListener('click', onClick)
    for (const type of USER_INPUT) removeEventListener(type, onInput, true)
    // What was followed before is not where the reader is when it starts again.
    followed = ''
    current.value = null
  }

  onMounted(() => {
    if (typeof IntersectionObserver === 'undefined') return
    followed = location.hash.slice(1)
    watch(chapters, (list) => {
      if (!list) return stop()
      if (observer) observer.disconnect()
      else listen()
      observer = new IntersectionObserver(mark, { rootMargin: `0px 0px -${(1 - READING_LINE) * 100}% 0px` })
      for (const { el } of list) observer.observe(el)
    }, { immediate: true, flush: 'post' })
  })
  onBeforeUnmount(stop)
  return current
}
