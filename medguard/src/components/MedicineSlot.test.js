import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import MedicineSlot from './MedicineSlot.vue'
import DrugSearchField from './DrugSearchField.vue'

const ROWS = [
  { kind: 'product', product_id: 1, brand: 'Voltaren', country_codes: ['PH', 'SG'], ingredients: ['Diclofenac'], presentations: [] },
  { kind: 'product', product_id: 2, brand: 'Voltaren', country_codes: ['US'], ingredients: ['Diclofenac (topical)'], presentations: [] },
]

describe('MedicineSlot', () => {
  // A pasted name that matches several products arrives as `query`: it must stay in the box,
  // and the list must hold what it matches, for the pharmacist to pick (2026-10-26: pasting
  // "Voltaren 25mg BD" left slot B empty).
  it('keeps a pasted ambiguous name and its products in the list until one is picked', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({ data: ROWS })
      const w = mount(MedicineSlot, {
        props: { letter: 'B', query: 'voltaren' },
        global: { plugins: [createVuetify()] },
        attachTo: document.body,
      })
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      expect(w.find('input').element.value).toBe('voltaren')
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('q=voltaren'))
      expect(w.find('.slot-pick').text()).toContain('voltaren')
      // Clicking into the box to see the list resets Vuetify's search text; the list must
      // still hold the pasted name's products, and the note must still say what to pick.
      await w.find('input').trigger('focus')
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      const offered = () => w.findComponent(DrugSearchField).props('items').map((i) => i.subtitle)
      expect(offered()).toEqual(['Diclofenac · Philippines · Singapore', 'US · Diclofenac (topical)'])
      expect(w.find('.slot-pick').text()).toContain('voltaren')
      expect(w.find('.med-slot').classes()).toContain('is-pending')
      w.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says why a pasted pick was made, until another is picked', async () => {
    api.get.mockResolvedValue({ data: ROWS })
    const w = mount(MedicineSlot, {
      props: { letter: 'B', modelValue: 'product:1', label: 'Voltaren', note: 'Picked by the 25mg in the prescription.' },
      global: { plugins: [createVuetify()] },
    })
    expect(w.find('.slot-why').text()).toBe('Picked by the 25mg in the prescription.')
    await w.setProps({ modelValue: 'product:2' })
    expect(w.emitted('update:note')?.at(-1)).toEqual([null])
    w.unmount()
  })

  it('drops the note once a product is picked', async () => {
    api.get.mockResolvedValue({ data: ROWS })
    const w = mount(MedicineSlot, { props: { letter: 'B', query: 'voltaren' }, global: { plugins: [createVuetify()] } })
    await flushPromises()
    await w.setProps({ modelValue: 'product:1' })
    expect(w.find('.slot-pick').exists()).toBe(false)
    expect(w.find('.med-slot').classes()).not.toContain('is-pending')
    w.unmount()
  })
})
