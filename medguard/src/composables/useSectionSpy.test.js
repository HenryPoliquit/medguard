import { afterEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useSectionSpy } from './useSectionSpy'

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

// An observer the test can drive, standing in for the browser's.
function browser() {
  const made = []
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback) {
      this.callback = callback
      this.observed = []
      this.disconnected = false
      made.push(this)
    }
    observe(el) { this.observed.push(el) }
    disconnect() { this.disconnected = true }
  })
  return made
}

describe('useSectionSpy', () => {
  it('starts on the first section where the browser cannot watch', () => {
    expect(useSectionSpy(ref(['#summary', '#forms'])).value).toBe('#summary')
  })

  it('follows the section being read', async () => {
    const made = browser()
    document.body.innerHTML = '<section id="summary"></section><section id="forms"></section>'
    const here = useSectionSpy(ref(['#summary', '#forms']))
    await nextTick()
    const forms = document.getElementById('forms')
    made[0].callback([{ isIntersecting: true, target: forms }])
    expect(here.value).toBe('#forms')
  })

  it('ignores a section leaving the band', async () => {
    const made = browser()
    document.body.innerHTML = '<section id="summary"></section><section id="forms"></section>'
    const here = useSectionSpy(ref(['#summary', '#forms']))
    await nextTick()
    made[0].callback([{ isIntersecting: false, target: document.getElementById('forms') }])
    expect(here.value).toBe('#summary')
  })

  it('watches the new sections when the list changes, and goes back to the first', async () => {
    const made = browser()
    document.body.innerHTML = '<section id="summary"></section><section id="forms"></section><section id="brands"></section>'
    const list = ref(['#summary', '#forms'])
    const here = useSectionSpy(list)
    await nextTick()
    made[0].callback([{ isIntersecting: true, target: document.getElementById('forms') }])
    list.value = ['#brands']
    await nextTick()
    await nextTick()
    expect(made[0].disconnected).toBe(true)
    expect(made.at(-1).observed.map((el) => el.id)).toEqual(['brands'])
    expect(here.value).toBe('#brands')
  })

  it('stops watching when the page is done', async () => {
    const made = browser()
    document.body.innerHTML = '<section id="summary"></section>'
    const scope = effectScope()
    scope.run(() => useSectionSpy(ref(['#summary'])))
    await nextTick()
    scope.stop()
    expect(made.at(-1).disconnected).toBe(true)
  })

  it('keeps the marked link in view in a strip that scrolls sideways', async () => {
    const made = browser()
    document.body.innerHTML = '<nav><a class="is-here"></a></nav><section id="summary"></section><section id="forms"></section>'
    const nav = document.querySelector('nav')
    Object.defineProperty(nav, 'clientWidth', { value: 400 })
    Object.defineProperty(nav.querySelector('a'), 'offsetLeft', { value: 300 })
    useSectionSpy(ref(['#summary', '#forms']), ref(nav))
    await nextTick()
    made[0].callback([{ isIntersecting: true, target: document.getElementById('forms') }])
    await nextTick()
    await nextTick()
    expect(nav.scrollLeft).toBe(200)
  })
})
