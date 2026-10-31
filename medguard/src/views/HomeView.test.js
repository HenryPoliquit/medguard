import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

const { auth } = vi.hoisted(() => ({ auth: { isAuthenticated: false, isPharmacist: false } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))

import { api } from '@/util/api'
import HomeView from './HomeView.vue'

enableAutoUnmount(afterEach)
const stubs = { 'v-btn': { template: '<button class="v-btn"><slot /></button>' } }
const open = () => mount(HomeView, { global: { stubs } })
const tier = (isAuthenticated, isPharmacist) => Object.assign(auth, { isAuthenticated, isPharmacist })

beforeEach(() => { vi.clearAllMocks(); tier(false, false) })

describe('Home', () => {
  it('plays the mark once per visit, not on every return to the page', () => {
    expect(open().find('.brand-mark').classes()).toContain('is-animated')
    expect(open().find('.brand-mark').classes()).not.toContain('is-animated')
  })

  it('names the product in text beside the mark', () => {
    expect(open().find('h1').text()).toBe('MedGuard')
  })

  // Page reorganisation (2026-10-31): the one search that opens a page, as on the Medicines list.
  it('has a search that opens a brand on its own page', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockImplementation((p) => Promise.resolve({ data: p.startsWith('/api/public/drugs')
        ? [{ kind: 'product', product_id: 7, brand: 'Biogesic', ingredients: ['Acetaminophen'], country_codes: ['PH'], presentations: [] }]
        : [] }))
      const w = open()
      await w.find('input#home-search').setValue('biog')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      expect(w.find('a[href="/brands/7"]').text()).toBe('Biogesic')
    } finally {
      vi.useRealTimers()
    }
  })

  it('offers a professional the checker and a patient My list, and no button signed out', () => {
    tier(true, true)
    expect(open().find('.hero-cta-row .v-btn').text()).toContain('Open the checker')
    tier(true, false)
    expect(open().find('.hero-cta-row .v-btn').text()).toContain('Open My list')
    tier(false, false)
    expect(open().find('.hero-cta-row .v-btn').exists()).toBe(false)
  })

  it('drops the "Signed in" dot', () => {
    tier(true, true)
    expect(open().text()).not.toContain('Signed in')
  })
})
