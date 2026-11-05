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
  // A plain list row (docs/audit/2026-11-02-ui-redesign-spec.md, Check): no letter, an empty
  // slot is the field to add a medicine, a filled one its name, what it is, and Remove.
  it('has no letter, and an empty slot is the field labelled Add a medicine', () => {
    const w = mount(MedicineSlot, { props: { index: 0 }, global: { plugins: [createVuetify()] } })
    expect(w.find('.slot-letter').exists()).toBe(false)
    expect(w.text()).not.toMatch(/Medicine [AB]/)
    expect(w.find('input').attributes('aria-label')).toBe('Add a medicine')
  })

  it('shows a filled slot by its name and what it is, with Remove', async () => {
    const w = mount(MedicineSlot, {
      props: { index: 1, modelValue: 'product:1', label: 'Alaxan', detail: 'Philippines, ibuprofen and paracetamol' },
      global: { plugins: [createVuetify()] },
    })
    expect(w.find('.slot-ref').text()).toBe('Philippines, ibuprofen and paracetamol')
    const remove = w.find('button.slot-remove')
    expect(remove.text()).toBe('')
    expect(remove.attributes('aria-label')).toBe('Remove Alaxan')
    await remove.trigger('click')
    expect(w.emitted('remove')).toHaveLength(1)
  })

  // A pasted drug has no label of its own (found on live, 2026-11-05: "Remove this medicine").
  it('names a drug on its Remove by the drug, and never reads out a token', () => {
    const remove = (modelValue) => mount(MedicineSlot, {
      props: { index: 0, modelValue },
      global: { plugins: [createVuetify()] },
    }).find('button.slot-remove').attributes('aria-label')
    expect(remove('Warfarin')).toBe('Remove Warfarin')
    expect(remove('product:1')).toBe('Remove this medicine')
    expect(remove('combination:Co-amoxiclav')).toBe('Remove this medicine')
  })

  // A pasted name that matches several products arrives as `query`: it must stay in the box,
  // and the list must hold what it matches, for the pharmacist to pick (2026-10-26: pasting
  // "Voltaren 25mg BD" left slot B empty).
  it('keeps a pasted ambiguous name and its products in the list until one is picked', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({ data: ROWS })
      const w = mount(MedicineSlot, {
        props: { index: 1, query: 'voltaren' },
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
      expect(offered()).toEqual(['Diclofenac; Philippines; Singapore', 'Diclofenac (topical); US'])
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
      props: { index: 1, modelValue: 'product:1', label: 'Voltaren', note: 'Picked by the 25mg in the prescription.' },
      global: { plugins: [createVuetify()] },
    })
    expect(w.find('.slot-why').text()).toBe('Picked by the 25mg in the prescription.')
    await w.setProps({ modelValue: 'product:2' })
    expect(w.emitted('update:note')?.at(-1)).toEqual([null])
    w.unmount()
  })

  it('drops the note once a product is picked', async () => {
    api.get.mockResolvedValue({ data: ROWS })
    const w = mount(MedicineSlot, { props: { index: 1, query: 'voltaren' }, global: { plugins: [createVuetify()] } })
    await flushPromises()
    await w.setProps({ modelValue: 'product:1' })
    expect(w.find('.slot-pick').exists()).toBe(false)
    expect(w.find('.med-slot').classes()).not.toContain('is-pending')
    w.unmount()
  })
})
