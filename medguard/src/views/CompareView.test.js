import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
// The field imports Vuetify's components, whose CSS vitest cannot load, and it is not
// what these tests are about.
vi.mock('@/components/DrugSearchField.vue', () => ({ default: { template: '<div />' } }))

import { api } from '@/util/api'
import CompareView from './CompareView.vue'

const stubs = { 'v-icon': true }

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
