import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/util/staleBuild', () => ({ openNewBuild: vi.fn() }))
const { auth } = vi.hoisted(() => ({ auth: {} }))
vi.mock('../stores/store', () => ({ useAuthStore: () => auth }))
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
    expect(meta('admin-photos').back).toEqual({ to: '/admin', label: 'Admin' })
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
    expect(meta('admin-photos').section).toBe('/account')
    expect(meta('signup').section).toBe('/login')
  })

  it('offers Compare on a brand, with that brand already in it', () => {
    expect(meta('brand').action({ params: { id: '12' } })).toEqual({ to: '/compare?a=product:12', label: 'Compare' })
  })
})

describe("the administrator's pages", () => {
  it('send anyone else to Home', async () => {
    Object.assign(auth, { isAuthenticated: true, isAdmin: false })
    for (const path of ['/admin', '/admin/photos']) {
      await router.push(path)
      expect(router.currentRoute.value.path).toBe('/')
    }
  })
})

// Google runs the JavaScript, so each page it finds can say what it is. Home uses the site's own.
describe('what each page says of itself in a search result', () => {
  const sitemap = readFileSync('public/sitemap.xml', 'utf8')
  const paths = [...sitemap.matchAll(/<loc>https:\/\/[^/]+(\/[^<]*)<\/loc>/g)].map((m) => m[1])
  const described = paths.filter((p) => !['/', '/login'].includes(p))

  it('reads the sitemap it is meant to', () => {
    expect(described).toContain('/medicines')
    expect(described.length).toBeGreaterThanOrEqual(8)
  })

  it('gives every page in the sitemap its own words, short enough for a results page', () => {
    const words = described.map((p) => router.resolve(p).meta.description)
    for (const [i, w] of words.entries()) {
      expect(w, described[i]).toBeTruthy()
      expect(w.length, described[i]).toBeLessThanOrEqual(160)
    }
    expect(new Set(words).size).toBe(words.length)
  })

  it('hides the page for an unknown address', () => {
    expect(meta('not-found').noindex).toBe(true)
    expect(router.resolve('/compare').meta.noindex).toBeUndefined()
  })
})
