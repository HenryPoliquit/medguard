import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { tabsFor } from '@/config/site'

const { auth, route } = vi.hoisted(() => ({
  auth: { isAuthenticated: false, role: null, isAdmin: false, pendingApplications: 0 },
  route: { path: '/', meta: {} },
}))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('vue-router', () => ({ useRoute: () => route }))

import TabBar from './TabBar.vue'

const stubs = {
  'router-link': { props: ['to'], template: '<a :href="to"><slot /></a>' },
  'v-icon': { props: ['icon'], template: '<i :data-icon="icon" />' },
}
const labels = (tabs) => tabs.map((t) => t.label)

describe('the tabs each session sees', () => {
  it('gives someone signed out the public pages and Sign in', () => {
    expect(labels(tabsFor({ isAuthenticated: false, role: null }))).toEqual(['Home', 'Medicines', 'Compare', 'Formulary', 'Sign in'])
  })

  it('leads a professional with Check, and a patient with My list', () => {
    expect(labels(tabsFor({ isAuthenticated: true, role: 'pharmacist' }))).toEqual(['Check', 'Medicines', 'Compare', 'Formulary', 'Account'])
    expect(labels(tabsFor({ isAuthenticated: true, role: 'patient' }))).toEqual(['My list', 'Medicines', 'Compare', 'Formulary', 'Account'])
  })

  // The role is null until the profile call lands; neither tier's tool may flash at the other.
  it('shows neither tier its tool until the tier is known', () => {
    expect(labels(tabsFor({ isAuthenticated: true, role: null }))).toEqual(['Home', 'Medicines', 'Compare', 'Formulary', 'Account'])
  })

  it('keeps to five tabs, every one a route with two icons', () => {
    for (const session of [{ isAuthenticated: false, role: null }, { isAuthenticated: true, role: 'pharmacist' }, { isAuthenticated: true, role: 'patient' }]) {
      const tabs = tabsFor(session)
      expect(tabs).toHaveLength(5)
      for (const t of tabs) {
        expect(t.to).toMatch(/^\//)
        expect(t.icon).toBeTruthy()
        expect(t.iconHere).toBeTruthy()
      }
    }
  })
})

describe('the tab bar', () => {
  beforeEach(() => { window.matchMedia = () => ({ matches: true }) })
  afterEach(() => {
    delete window.matchMedia
    Object.assign(auth, { isAuthenticated: false, role: null, isAdmin: false, pendingApplications: 0 })
    Object.assign(route, { path: '/', meta: {} })
  })
  const tab = (w, to) => w.find(`a[href="${to}"]`)

  it('is not there on a wider screen, which keeps the top menu', () => {
    window.matchMedia = () => ({ matches: false })
    expect(mount(TabBar, { global: { stubs } }).find('nav').exists()).toBe(false)
  })

  it('marks the page it is on, and only that', () => {
    route.path = '/compare'
    const w = mount(TabBar, { global: { stubs } })
    expect(tab(w, '/compare').attributes('aria-current')).toBe('page')
    expect(tab(w, '/compare').classes()).toContain('is-here')
    expect(w.findAll('.is-here')).toHaveLength(1)
  })

  it('keeps a section marked on a page within it, as the top menu does', () => {
    Object.assign(route, { path: '/medicines/acetaminophen', meta: { section: '/medicines' } })
    const w = mount(TabBar, { global: { stubs } })
    expect(tab(w, '/medicines').attributes('aria-current')).toBe('true')
    expect(tab(w, '/').classes()).not.toContain('is-here')
  })

  it('draws the selected tab with its filled icon', () => {
    route.path = '/'
    const w = mount(TabBar, { global: { stubs } })
    const [home] = tabsFor({ isAuthenticated: false, role: null })
    expect(tab(w, '/').find('i').attributes('data-icon')).toBe(home.iconHere)
    expect(home.iconHere).not.toBe(home.icon)
  })

  it('shows the administrator how many applications wait, and no one else', () => {
    Object.assign(auth, { isAuthenticated: true, role: 'pharmacist', isAdmin: true, pendingApplications: 3 })
    expect(tab(mount(TabBar, { global: { stubs } }), '/account').text()).toContain('3')
    auth.isAdmin = false
    expect(tab(mount(TabBar, { global: { stubs } }), '/account').text()).not.toContain('3')
  })

  it('never prints', () => {
    expect(mount(TabBar, { global: { stubs } }).find('nav').classes()).toContain('no-print')
  })
})
