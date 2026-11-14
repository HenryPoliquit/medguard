import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const { auth, route } = vi.hoisted(() => ({ auth: { isAdmin: true, pendingApplications: 0, pendingPhotos: 0 }, route: { name: 'admin' } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('vue-router', () => ({ useRoute: () => route }))

import AdminLayout from './AdminLayout.vue'

const stubs = {
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  'router-view': true,
  'v-icon': true,
  'v-tooltip': { props: ['text', 'disabled'], template: '<span class="tip" :data-text="text" :data-off="String(disabled)" />' },
}
// A desktop is 960px up, a phone under 600px, a tablet between (composables/useMedia.js).
const at = (width) => {
  window.matchMedia = (q) => ({ matches: { desktop: q === '(min-width: 960px)', phone: q === '(max-width: 599.98px)' }[width] ?? false })
}
const KEY = 'medguard.adminPanel'
const NAMES = ['Overview', 'Applications', 'Email domains', 'Box photos']
const panel = () => mount(AdminLayout, { global: { stubs } })
const nav = (w) => w.find('nav[aria-label="Admin"]')
const links = (w) => nav(w).findAll('a')
const toggle = (w) => w.find('button.admin-toggle')
const tips = (w) => links(w).map((a) => a.find('.tip'))

beforeEach(() => {
  localStorage.clear()
  at('desktop')
  route.name = 'admin'
  auth.pendingApplications = 0
  auth.pendingPhotos = 0
})
afterEach(() => {
  delete window.matchMedia
  vi.restoreAllMocks()
})

describe('the admin side panel', () => {
  it('lists the four admin pages, in order, each named', () => {
    const w = panel()
    expect(links(w).map((a) => a.attributes('href'))).toEqual(['/admin', '/admin/applications', '/admin/domains', '/admin/photos'])
    links(w).forEach((a, i) => expect(a.text()).toContain(NAMES[i]))
  })

  it('marks the page you are on, and Overview only on the Overview', () => {
    route.name = 'admin-domains'
    let w = panel()
    expect(links(w).map((a) => a.attributes('aria-current'))).toEqual([undefined, undefined, 'page', undefined])
    expect(nav(w).findAll('.is-here')).toHaveLength(1)
    route.name = 'admin'
    w = panel()
    expect(links(w).map((a) => a.attributes('aria-current'))).toEqual(['page', undefined, undefined, undefined])
  })

  it('shows the waiting count on Applications only above 0', () => {
    auth.pendingApplications = 3
    let w = panel()
    expect(links(w)[1].find('.nav-count').text()).toBe('3')
    expect(links(w)[1].text()).toContain('3 waiting')
    expect(nav(w).findAll('.nav-count')).toHaveLength(1)
    auth.pendingApplications = 0
    w = panel()
    expect(nav(w).find('.nav-count').exists()).toBe(false)
  })

  it('Box photos shows how many are waiting, as Applications does, and each count stays on its own page', () => {
    auth.pendingPhotos = 2
    let w = panel()
    expect(links(w)[3].find('.nav-count').text()).toBe('2')
    expect(links(w)[3].text()).toContain('2 waiting')
    expect(nav(w).findAll('.nav-count')).toHaveLength(1)
    auth.pendingApplications = 3
    w = panel()
    expect(links(w).map((a) => a.find('.nav-count').exists())).toEqual([false, true, false, true])
    expect(links(w)[1].find('.nav-count').text()).toBe('3')
    auth.pendingPhotos = 0
    w = panel()
    expect(links(w)[3].find('.nav-count').exists()).toBe(false)
  })

  // Owner, 2026-11-06, after the final review: a tablet starts open too, since a tap on an icon
  // alone may leave its name showing, and the words are what the research says to keep.
  it('starts open on a desktop and on a tablet when nothing is stored', () => {
    for (const width of ['desktop', 'tablet']) {
      at(width)
      const w = panel()
      expect(toggle(w).attributes('aria-expanded'), width).toBe('true')
      expect(toggle(w).text(), width).toContain('Collapse')
      expect(nav(w).classes(), width).not.toContain('is-rail')
    }
  })

  it('names the toggle for what it does once collapsed', async () => {
    const w = panel()
    await toggle(w).trigger('click')
    expect(toggle(w).attributes('aria-label')).toBe('Open the admin menu')
    expect(nav(w).classes()).toContain('is-rail')
  })

  it('collapses and opens on the toggle, remembering each', async () => {
    let w = panel()
    await toggle(w).trigger('click')
    expect(toggle(w).attributes('aria-expanded')).toBe('false')
    expect(localStorage.getItem(KEY)).toBe('collapsed')
    w = panel()
    expect(toggle(w).attributes('aria-expanded')).toBe('false')
    await toggle(w).trigger('click')
    expect(toggle(w).attributes('aria-expanded')).toBe('true')
    expect(localStorage.getItem(KEY)).toBe('open')
    // The choice holds at another width too.
    localStorage.setItem(KEY, 'collapsed')
    at('tablet')
    w = panel()
    expect(toggle(w).attributes('aria-expanded')).toBe('false')
  })

  it('points the toggle at the panel it controls', () => {
    const w = panel()
    expect(nav(w).attributes('id')).toBeTruthy()
    expect(toggle(w).attributes('aria-controls')).toBe(nav(w).attributes('id'))
  })

  // NN/g: an icon alone is not enough. Its name stays for a screen reader, a pointer and the keyboard.
  it('keeps every name when collapsed: on the link and in a tooltip', async () => {
    const w = panel()
    expect(tips(w).every((t) => t.attributes('data-off') === 'true')).toBe(true)
    await toggle(w).trigger('click')
    links(w).forEach((a, i) => expect(a.text()).toContain(NAMES[i]))
    expect(w.findAll('.admin-label').every((l) => l.classes('d-sr-only'))).toBe(true)
    expect(tips(w).map((t) => t.attributes('data-text'))).toEqual(NAMES)
    expect(tips(w).every((t) => t.attributes('data-off') === 'false')).toBe(true)
  })

  it('works when the browser refuses storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied') })
    const w = panel()
    expect(toggle(w).attributes('aria-expanded')).toBe('true')
    await toggle(w).trigger('click')
    expect(toggle(w).attributes('aria-expanded')).toBe('false')
  })

  it('ignores a stored value it does not know', () => {
    localStorage.setItem(KEY, 'sideways')
    expect(toggle(panel()).attributes('aria-expanded')).toBe('true')
    at('tablet')
    expect(toggle(panel()).attributes('aria-expanded')).toBe('true')
  })

  it('on a phone shows every name in one row, with no toggle, whatever was stored', () => {
    localStorage.setItem(KEY, 'collapsed')
    at('phone')
    const w = panel()
    expect(toggle(w).exists()).toBe(false)
    expect(nav(w).classes()).not.toContain('is-rail')
    expect(w.findAll('.admin-label').some((l) => l.classes('d-sr-only'))).toBe(false)
    expect(tips(w).every((t) => t.attributes('data-off') === 'true')).toBe(true)
  })
})
