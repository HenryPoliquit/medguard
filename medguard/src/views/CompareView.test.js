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
})
