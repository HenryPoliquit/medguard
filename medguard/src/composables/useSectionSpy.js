import { nextTick, onScopeDispose, ref, watch } from 'vue'

// The section crossing a band a third of the way down; the first where the browser cannot watch.
export function useSectionSpy(hrefs, strip = null) {
  const here = ref(hrefs.value[0] ?? null)
  if (typeof IntersectionObserver === 'undefined') return here

  let observer = null
  const stop = () => observer?.disconnect()
  watch(hrefs, async (list) => {
    stop()
    here.value = list[0] ?? null
    await nextTick()
    observer = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) here.value = `#${e.target.id}`
    }, { rootMargin: '-33% 0px -60% 0px' })
    for (const href of list) {
      const el = document.getElementById(href.slice(1))
      if (el) observer.observe(el)
    }
  }, { immediate: true })
  onScopeDispose(stop)
  watch(here, async () => {
    await nextTick()
    const marked = strip?.value?.querySelector('.is-here')
    if (marked) strip.value.scrollLeft = marked.offsetLeft - strip.value.clientWidth / 4
  })
  return here
}
