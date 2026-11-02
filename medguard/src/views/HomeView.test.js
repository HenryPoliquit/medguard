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
import SamplePrescription from '@/components/SamplePrescription.vue'

enableAutoUnmount(afterEach)
const stubs = { 'v-btn': { template: '<button class="v-btn"><slot /></button>' } }
const open = () => mount(HomeView, { global: { stubs } })
const tier = (isAuthenticated, isPharmacist) => Object.assign(auth, { isAuthenticated, isPharmacist })

beforeEach(() => { vi.clearAllMocks(); tier(false, false) })

// Home, rebuilt around the search (docs/audit/2026-11-02-ui-redesign-spec.md, Pages).
describe('Home', () => {
  // First in the file: the visit's moment is module state, and every later mount follows it.
  it('plays the highlighter once per visit, not on every return to the page', () => {
    expect(open().find('.sample-rx').classes()).toContain('is-sweeping')
    expect(open().find('.sample-rx').classes()).not.toContain('is-sweeping')
  })

  it('says what it is for in one title, for both audiences', () => {
    expect(open().find('h1').text()).toBe('Look up any medicine by any of its names')
  })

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

  it("offers each tier its own page as the one primary button, with no arrows, and none signed out", () => {
    tier(true, true)
    expect(open().find('.btn-primary').text()).toBe('Open Check')
    tier(true, false)
    expect(open().find('.btn-primary').text()).toBe('Open My list')
    tier(false, false)
    expect(open().find('.btn-primary').exists()).toBe(false)
  })

  it('offers the two routes by audience', () => {
    const w = open()
    expect(w.find('a[href="/check"]').text()).toBe('Check medicines together')
    expect(w.find('a[href="/compare"]').text()).toBe('Compare two medicines')
  })

  it('is public, so nothing on it is an interaction finding', () => {
    tier(true, true)
    expect(open().text()).not.toMatch(/critical|caution|not graded|severity/i)
  })

  it('drops the "Signed in" dot and the old feature columns', () => {
    tier(true, true)
    const text = open().text()
    expect(text).not.toContain('Signed in')
    expect(text).not.toMatch(/premise|on interactions|on names|on evidence/i)
  })
})

describe('SamplePrescription', () => {
  afterEach(() => { delete window.matchMedia })

  it('marks the three names MedGuard recognises, and says which line it did not', () => {
    const w = mount(SamplePrescription, { props: { animate: false } })
    expect(w.findAll('.hl').map((m) => m.text())).toEqual(['Biogesic', 'Warfarin', 'Losartan'])
    expect(w.find('figcaption').text()).toBe('3 medicines recognised. MedGuard did not recognise the vitamin line.')
  })

  it('does not sweep for a reader who asks for reduced motion', () => {
    window.matchMedia = (q) => ({ matches: q.includes('reduce'), media: q })
    expect(mount(SamplePrescription, { props: { animate: true } }).classes()).not.toContain('is-sweeping')
  })
})
