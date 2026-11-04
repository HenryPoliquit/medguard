import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const { auth, route } = vi.hoisted(() => ({
  auth: { isAuthenticated: true, role: 'pharmacist', isAdmin: false, pendingApplications: 0, logout: async () => {} },
  route: { meta: {} },
}))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), useRoute: () => route }))

import NavBar from './NavBar.vue'

const stubs = {
  'router-link': { props: ['to', 'activeClass'], template: '<a :href="to" :data-active="activeClass"><slot /></a>' },
  'v-icon': true,
  'v-menu': { template: '<div class="menu"><slot name="activator" :props="{}" /><slot /></div>' },
  BrandMark: true,
}
const adminLinks = (w) => w.findAll('a').filter((a) => a.attributes('href') === '/admin')
const bar = (w) => w.find('nav[aria-label="Primary"]')

describe('the menu and the admin link', () => {
  it('never shows the admin link to anyone but the administrator', () => {
    auth.isAdmin = false
    expect(adminLinks(mount(NavBar, { global: { stubs } }))).toHaveLength(0)
  })

  it('shows the administrator the link, with how many applications wait', () => {
    auth.isAdmin = true
    auth.pendingApplications = 3
    const links = adminLinks(mount(NavBar, { global: { stubs } }))
    expect(links.length).toBeGreaterThan(0)
    expect(links[0].text()).toContain('Admin')
    expect(links[0].text()).toContain('3')
  })

  it('puts the tools before the reference pages', () => {
    auth.isAdmin = false
    const text = bar(mount(NavBar, { global: { stubs } })).text()
    expect(text.indexOf('Check')).toBeLessThan(text.indexOf('Medicines'))
    expect(text).not.toContain('Home')
  })

  it('marks the page you are on with the highlighter', () => {
    auth.isAdmin = false
    const links = bar(mount(NavBar, { global: { stubs } })).findAll('a.nav-link')
    expect(links.length).toBeGreaterThan(0)
    for (const a of links) expect(a.attributes('data-active')).toBe('is-here')
  })

  // Owner, 2026-11-02: one medicine's page, or one brand's, is still in Medicines.
  it('keeps Medicines marked on a page within it, and nothing else', () => {
    route.meta = { section: '/medicines' }
    const w = mount(NavBar, { global: { stubs } })
    const links = bar(w).findAll('a.nav-link')
    const marked = links.filter((a) => a.classes('is-here')).map((a) => a.attributes('href'))
    expect(marked).toEqual(['/medicines'])
    expect(links.find((a) => a.attributes('href') === '/medicines').attributes('aria-current')).toBe('true')
    route.meta = {}
  })

  it('marks nothing extra on a page outside any section', () => {
    route.meta = {}
    const w = mount(NavBar, { global: { stubs } })
    expect(bar(w).findAll('a.nav-link').filter((a) => a.classes('is-here'))).toHaveLength(0)
  })

  it('keeps Account and Sign out under one account menu, which shows the waiting count', () => {
    auth.isAdmin = true
    auth.pendingApplications = 2
    const menu = bar(mount(NavBar, { global: { stubs } })).find('.menu')
    expect(menu.find('button.account-toggle').text()).toContain('Account')
    expect(menu.find('button.account-toggle').text()).toContain('2')
    expect(menu.text()).toContain('Sign out')
  })

  // Owner, 2026-11-04: on a phone the tab bar is the menu, so the top bar is slim, with the logo
  // or the way back.
  describe('on a phone', () => {
    afterEach(() => {
      delete window.matchMedia
      route.meta = {}
    })
    const phone = () => {
      window.matchMedia = (q) => ({ matches: q.includes('max-width') })
      return mount(NavBar, { global: { stubs } })
    }

    it('has no menu of its own', () => {
      auth.isAdmin = true
      const w = phone()
      expect(bar(w).exists()).toBe(false)
      expect(w.find('.drawer').exists()).toBe(false)
    })

    it('shows the logo on a page with nowhere to go back to', () => {
      const w = phone()
      expect(w.find('a[href="/"]').text()).toContain('MedGuard')
      expect(w.find('.nav-back').exists()).toBe(false)
    })

    it('shows the way back in place of the logo on a page within a section', () => {
      route.meta = { back: { to: '/medicines', label: 'Medicines' } }
      const w = phone()
      expect(w.find('.nav-back').attributes('href')).toBe('/medicines')
      expect(w.find('.nav-back').text()).toBe('Medicines')
      expect(w.find('a[href="/"]').exists()).toBe(false)
    })

    it("offers a page's own action, worked out from where it is", () => {
      route.params = { id: '12' }
      route.meta = { action: (r) => ({ to: `/compare?a=product:${r.params.id}`, label: 'Compare' }) }
      const a = phone().find('.nav-action')
      expect(a.attributes('href')).toBe('/compare?a=product:12')
      expect(a.text()).toBe('Compare')
    })
  })

  it('keeps the logo and the menu on a wider screen, whatever a page offers a phone', () => {
    route.meta = { back: { to: '/medicines', label: 'Medicines' } }
    const w = mount(NavBar, { global: { stubs } })
    expect(w.find('.nav-back').exists()).toBe(false)
    expect(w.find('a[href="/"]').text()).toContain('MedGuard')
    expect(bar(w).exists()).toBe(true)
    route.meta = {}
  })
})
