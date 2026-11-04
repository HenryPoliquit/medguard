import { describe, expect, it, vi } from 'vitest'

vi.mock('@/util/staleBuild', () => ({ openNewBuild: vi.fn() }))
vi.mock('../stores/store', () => ({ useAuthStore: () => ({}) }))
vi.mock('../views/HomeView.vue', () => ({ default: {} }))
vi.mock('../views/LoginView.vue', () => ({ default: {} }))
vi.mock('../views/InteractionsView.vue', () => ({ default: {} }))

import router from './index'

const meta = (name) => router.getRoutes().find((r) => r.name === name).meta

// Owner, 2026-11-04: a phone's top bar carries the way back, and the tab bar keeps the section
// marked, so these are what a phone has in place of the crumb and the menu.
describe('what a phone reads from the routes', () => {
  it('goes back to the section a page sits in', () => {
    expect(meta('medicine').back).toEqual({ to: '/medicines', label: 'Medicines' })
    expect(meta('brand').back).toEqual({ to: '/medicines', label: 'Medicines' })
    expect(meta('admin').back).toEqual({ to: '/account', label: 'Account' })
    expect(meta('signup').back).toEqual({ to: '/login', label: 'Sign in' })
  })

  it('goes back Home from a page the footer links', () => {
    for (const name of ['about', 'faq', 'contact', 'privacy', 'terms']) expect(meta(name).back).toEqual({ to: '/', label: 'Home' })
  })

  it('shows the logo on a page a tab opens', () => {
    for (const name of ['home', 'medicines', 'compare', 'formulary', 'check', 'dashboard', 'account', 'login']) expect(meta(name).back).toBeUndefined()
  })

  it('keeps a tab marked on the pages within it', () => {
    expect(meta('medicine').section).toBe('/medicines')
    expect(meta('brand').section).toBe('/medicines')
    expect(meta('admin').section).toBe('/account')
    expect(meta('signup').section).toBe('/login')
  })

  it('offers Compare on a brand, with that brand already in it', () => {
    expect(meta('brand').action({ params: { id: '12' } })).toEqual({ to: '/compare?a=product:12', label: 'Compare' })
  })
})
