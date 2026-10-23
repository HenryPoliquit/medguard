import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
// The field imports Vuetify's components, whose CSS vitest cannot load, and it is not
// what these tests are about.
vi.mock('@/components/DrugSearchField.vue', () => ({ default: { template: '<div />' } }))

import { api } from '@/util/api'
import CompareView from './CompareView.vue'

const stubs = { 'v-icon': true }

// The chosen country is remembered per browser; every test starts as a first-time reader,
// in Manila unless it says otherwise, since the first country shown follows the time zone.
const inTimeZone = (timeZone) => vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
  .mockReturnValue({ timeZone })
beforeEach(() => {
  localStorage.clear()
  inTimeZone('Asia/Manila')
})
afterEach(() => vi.restoreAllMocks())

// Looks a medicine up the way a first-time visitor does, through an example chip, and
// returns the page once the profile the API sent has rendered.
async function lookUp(profile) {
  vi.useFakeTimers()
  try {
    api.get.mockResolvedValue({ data: profile })
    const w = mount(CompareView, { global: { stubs } })
    await w.find('.example-chip').trigger('click')
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    return w
  } finally {
    vi.useRealTimers()
  }
}

// The shape GET /api/public/drugs/:name returns.
const acetaminophen = {
  drugName: 'Acetaminophen',
  genericName: 'acetaminophen',
  brandNames: ['Biogesic', 'Panadol'],
  className: 'Anilides',
  classAtc: 'N02BE',
  markets: [{ country: 'SG', brands: ['Biogesic', 'Panadol'], legalStatuses: ['general'] }],
  formularies: [],
}

describe('Compare', () => {
  it('says when the Philippine National Drug Formulary lists the medicine', async () => {
    const w = await lookUp({ ...acetaminophen, formularies: ['pndf'] })
    expect(w.find('.med-ingredient').text()).toContain('Philippine National Drug Formulary')
  })

  it('says nothing when no listing was matched, rather than calling the medicine unlisted', async () => {
    const w = await lookUp(acetaminophen)
    expect(w.find('.med-card').exists()).toBe(true)
    expect(w.find('.med-card').text()).not.toMatch(/formulary/i)
  })

  it('still says it does not tell you whether two medicines are safe together', () => {
    const w = mount(CompareView, { global: { stubs } })
    expect(w.text()).toContain('does not tell you whether two medicines are safe to take together')
  })
})

// The shape GET /api/public/products/:id returns for a combination.
const neozep = {
  kind: 'product',
  brand: 'Neozep',
  ingredients: [
    { genericName: 'acetaminophen', className: 'Anilides', classAtc: 'N02BE' },
    { genericName: 'chlorpheniramine', className: 'Substituted alkylamines', classAtc: 'R06AB' },
    { genericName: 'phenylephrine', className: 'Sympathomimetics', classAtc: 'R01BA' },
  ],
  markets: [{ country: 'SG', brands: ['Neozep'], legalStatuses: [] }],
  formularies: [],
}

describe('Compare, for a combination', () => {
  it('lists each active ingredient with its class, and no formulary line when none matched', async () => {
    const w = await lookUp(neozep)
    const block = w.find('.med-ingredient')
    expect(block.text()).toContain('Active ingredients')
    expect(block.text()).toContain('chlorpheniramine')
    expect(block.text()).toContain('Substituted alkylamines')
    expect(w.find('.med-card').text()).not.toMatch(/formulary/i)
  })

  it('says when two medicines are two sources of one ingredient', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockImplementation((path) => Promise.resolve({ data: path.includes('Neozep') ? neozep : acetaminophen }))
      const w = mount(CompareView, { global: { stubs } })
      w.vm.nameA = 'Panadol'
      w.vm.nameB = 'Neozep'
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      const verdict = w.find('.verdict')
      expect(verdict.text()).toContain('Shares an ingredient')
      expect(verdict.find('.verdict-sources').text()).toBe('Together, they are two sources of acetaminophen.')
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Compare, by country', () => {
  const brands = (n) => Array.from({ length: n }, (_, i) => `Brand ${String(i + 1).padStart(2, '0')}`)

  it('opens on the Philippines for a first-time reader in Manila', () => {
    const w = mount(CompareView, { global: { stubs } })
    expect(w.find('#market-select').element.value).toBe('PH')
  })

  it('opens on Singapore for a reader in Singapore', () => {
    inTimeZone('Asia/Singapore')
    const w = mount(CompareView, { global: { stubs } })
    expect(w.find('#market-select').element.value).toBe('SG')
  })

  it('opens on every country for a reader outside the three it covers', () => {
    inTimeZone('Europe/London')
    const w = mount(CompareView, { global: { stubs } })
    expect(w.find('#market-select').element.value).toBe('ALL')
  })

  it('still opens on the country a reader chose, wherever they are', () => {
    inTimeZone('Europe/London')
    localStorage.setItem('medguard.market', 'PH')
    const w = mount(CompareView, { global: { stubs } })
    expect(w.find('#market-select').element.value).toBe('PH')
  })

  it('keeps the country a reader chose before', () => {
    localStorage.setItem('medguard.market', 'SG')
    const w = mount(CompareView, { global: { stubs } })
    expect(w.find('#market-select').element.value).toBe('SG')
  })

  it("heads Philippine brands as registered, with the FDA's class", async () => {
    const w = await lookUp({ ...acetaminophen, markets: [{ country: 'PH', brands: ['Biogesic'], legalStatuses: ['otc'] }] })
    const text = w.find('.med-brands').text()
    expect(text).toContain('Registered in the Philippines as')
    expect(text).toContain('Over-the-counter')
    expect(text).not.toContain('Sold in')
  })

  it('says registered for Singapore too, and sold for the US', async () => {
    const w = await lookUp({
      ...acetaminophen,
      markets: [
        { country: 'SG', brands: ['Panadol'], legalStatuses: ['general'] },
        { country: 'US', brands: ['Tylenol'], legalStatuses: [] },
      ],
    })
    await w.find('#market-select').setValue('SG')
    expect(w.find('.med-brands').text()).toContain('Registered in Singapore as')
    await w.find('#market-select').setValue('US')
    expect(w.find('.med-brands').text()).toContain('Sold in the US as')
  })

  it('names the country in plain English when it has no brands', async () => {
    const w = await lookUp(acetaminophen)
    expect(w.find('.med-brands').text()).toContain('No brands recorded in the Philippines for this medicine.')
  })

  it('a long brand list shows the first 24 and folds the rest', async () => {
    const w = await lookUp({ ...acetaminophen, markets: [{ country: 'PH', brands: brands(30), legalStatuses: [] }] })
    const fold = w.find('details.brand-more')
    expect(fold.exists()).toBe(true)
    expect(fold.find('summary').text()).toBe('All 30 brands')
    expect(fold.findAll('.brand-chip')).toHaveLength(6)
    expect(w.findAll('.brand-chip').length - fold.findAll('.brand-chip').length).toBe(24)
  })
})

describe('Compare, in words', () => {
  it('never says a medicine is sold, for a reader in the Philippines', async () => {
    // The Philippine and Singapore lists are registers: a registration is not a shelf.
    const w = await lookUp({ ...acetaminophen, markets: [{ country: 'PH', brands: ['Biogesic'], legalStatuses: ['otc'] }] })
    expect(w.text()).not.toMatch(/\bsold\b/i)
  })
})
