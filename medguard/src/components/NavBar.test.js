import { describe, expect, it, vi } from 'vitest'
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
  'v-navigation-drawer': { template: '<div class="drawer"><slot /></div>' },
  'v-app-bar-nav-icon': true, 'v-icon': true, 'v-list': { template: '<div><slot /></div>' },
  'v-list-item': { props: ['to', 'title', 'active'], template: '<a :href="to" :data-on="active">{{ title }}<slot /></a>' },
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
    expect(w.find('.drawer a[href="/medicines"]').attributes('data-on')).toBe('true')
    route.meta = {}
  })

  it('marks nothing extra on a page outside any section', () => {
    route.meta = {}
    const w = mount(NavBar, { global: { stubs } })
    expect(bar(w).findAll('a.nav-link').filter((a) => a.classes('is-here'))).toHaveLength(0)
    expect(w.find('.drawer a[href="/medicines"]').attributes('data-on')).toBeUndefined()
  })

  it('heads the phone drawer in plain words, not capitals', () => {
    auth.isAdmin = false
    const drawer = mount(NavBar, { global: { stubs } }).find('.drawer')
    expect(drawer.findAll('.drawer-heading').map((h) => h.text())).toEqual(['Tools', 'Reference', 'Account'])
    expect(drawer.find('.label-eyebrow').exists()).toBe(false)
  })

  it('keeps Account and Sign out under one account menu, which shows the waiting count', () => {
    auth.isAdmin = true
    auth.pendingApplications = 2
    const menu = bar(mount(NavBar, { global: { stubs } })).find('.menu')
    expect(menu.find('button.account-toggle').text()).toContain('Account')
    expect(menu.find('button.account-toggle').text()).toContain('2')
    expect(menu.text()).toContain('Sign out')
  })
})
