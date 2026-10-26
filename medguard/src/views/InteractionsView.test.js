import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'

vi.mock('@/util/api', () => ({ api: { post: vi.fn(), get: vi.fn() } }))
vi.mock('@/stores/store', () => {
  const store = reactive({
    interactions: [], hasResult: false, loading: false, error: null,
    clear: () => {}, checkInteractions: async () => {},
  })
  return { useInteractionsStore: () => store }
})

import { api } from '@/util/api'
import InteractionsView from './InteractionsView.vue'

const SlotStub = {
  props: ['modelValue', 'label', 'detail', 'query', 'note', 'letter', 'removable', 'exclude'],
  template: '<div class="slot-stub">{{ label || modelValue || query }}<i v-if="note">{{ note }}</i></div>',
}
const stubs = {
  MedicineSlot: SlotStub,
  EditorialHeader: true, ReferenceNote: true, InteractionReadout: true, SeverityCounts: true,
  EditorialEmptyState: { props: ['stamp'], template: '<div class="empty">{{ stamp }} · <slot /></div>' },
  'v-icon': true, 'v-progress-circular': true,
}
const mountView = () => mount(InteractionsView, { global: { stubs } })
const selected = (w) => w.find('[role="tab"][aria-selected="true"]').text()

const ROWS = [
  { kind: 'drug', drug_name: 'Warfarin', matched_text: 'warfarin' },
  { kind: 'ambiguous', matched_text: 'voltaren', candidates: [] },
  { kind: 'product', product_id: 7, brand: 'Alaxan', ingredients: ['Ibuprofen', 'Paracetamol'], matched_text: 'alaxan' },
]

async function paste(w, text) {
  await w.findAll('[role="tab"]')[1].trigger('click')
  await w.find('textarea').setValue(text)
  await w.find('.rx-fill').trigger('click')
  await flushPromises()
}

describe('Check: paste a prescription', () => {
  // Pasting is a tab beside picking, so it is as easy to find as typing (owner, 2026-10-26:
  // the old fold under the slots went unnoticed).
  it('fills the slots, returns to them, and shows the text with what was read marked', async () => {
    api.post.mockResolvedValue({ data: ROWS })
    const w = mountView()
    expect(selected(w)).toContain('Pick medicines')
    await paste(w, 'Warfarin 5mg OD\nVoltaren 25mg BD\nAlaxan 1 tab TID')

    expect(api.post).toHaveBeenCalledWith('/api/drugs/parse', { text: 'Warfarin 5mg OD\nVoltaren 25mg BD\nAlaxan 1 tab TID' })
    expect(selected(w)).toContain('Pick medicines')
    expect(w.findAll('.slot-stub').map((s) => s.text())).toEqual(['Warfarin', 'voltaren', 'Alaxan'])
    const marks = w.findAll('.readback mark')
    expect(marks.map((m) => m.text())).toEqual(['Warfarin', 'Voltaren', 'Alaxan'])
    expect(marks.map((m) => m.classes().includes('is-pick'))).toEqual([false, true, false])
    expect(w.find('.readback').text()).toContain('25mg BD')
  })

  // A paste replaces the list, so one that reads nothing leaves nothing behind: the slots
  // the last paste filled would otherwise read as this prescription's (owner, 2026-10-26).
  it('clears the slots, stays on the paste tab and says so when nothing is recognised', async () => {
    api.post.mockResolvedValue({ data: ROWS })
    const w = mountView()
    await paste(w, 'Warfarin 5mg OD')
    api.post.mockResolvedValue({ data: [] })
    await paste(w, 'Co-amoxiclav 625mg TID')
    expect(selected(w)).toContain('Paste a prescription')
    expect(w.text()).toContain('No medicines recognised in that text.')
    expect(w.find('.readback').exists()).toBe(false)
    expect(w.findAll('.slot-stub').map((s) => s.text())).toEqual(['', ''])
  })

  it('says one medicine is in, not none, while only one is chosen', async () => {
    api.post.mockResolvedValue({ data: [ROWS[0]] })
    const w = mountView()
    expect(w.find('.empty').text()).toContain('No medicines yet')
    await paste(w, 'Warfarin 5mg OD')
    expect(w.find('.empty').text()).not.toContain('No medicines yet')
    expect(w.find('.empty').text()).toContain('Warfarin')
  })

  // On a phone the findings sit below the medicines, not beside them.
  it('never points left or right, which a phone layout makes false', () => {
    expect(mountView().find('.empty').text()).not.toMatch(/on the (left|right)/)
  })

  // Owner, 2026-10-26: "Voltaren 25mg" asked which Voltaren though only one comes as 25 mg.
  it('fills a name the dose beside it settles, and says so', async () => {
    const pres = (strength) => [{ country: 'SG', label: `${strength} suppository`, dosage_form: 'suppository', strengths: [{ ingredient: 'diclofenac', strength }] }]
    api.post.mockResolvedValue({ data: [{
      kind: 'ambiguous', matched_text: 'voltaren', candidates: [
        { productId: 1, brand: 'Voltaren', countryCodes: ['SG'], ingredients: ['Diclofenac'], presentations: pres('25 mg') },
        { productId: 2, brand: 'Voltaren', countryCodes: ['US'], ingredients: ['Diclofenac (topical)'], presentations: pres('0.01 mg/mg') },
      ],
    }] })
    const w = mountView()
    await paste(w, 'Voltaren 25mg BD')
    expect(w.findAll('.slot-stub')[0].text()).toBe('VoltarenPicked by the 25mg in the prescription.')
    expect(w.find('.readback mark').classes()).not.toContain('is-pick')
  })

  it('goes back to the text to edit it, and the read-back can be dismissed', async () => {
    api.post.mockResolvedValue({ data: ROWS })
    const w = mountView()
    await paste(w, 'Warfarin 5mg OD')
    await w.find('.readback-edit').trigger('click')
    expect(selected(w)).toContain('Paste a prescription')
    expect(w.find('textarea').element.value).toBe('Warfarin 5mg OD')
    await w.findAll('[role="tab"]')[0].trigger('click')
    await w.find('.readback-close').trigger('click')
    expect(w.find('.readback').exists()).toBe(false)
  })
})
