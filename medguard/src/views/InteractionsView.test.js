import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'

vi.mock('@/util/api', () => ({ api: { post: vi.fn(), get: vi.fn() } }))
vi.mock('@/stores/store', () => {
  const store = reactive({
    interactions: [], hasResult: false, loading: false, error: null, failure: null,
    entries: [], clear: () => {}, checkInteractions: vi.fn(async () => {}),
  })
  return { useInteractionsStore: () => store }
})

import { api } from '@/util/api'
import { useInteractionsStore } from '@/stores/store'
import InteractionsView from './InteractionsView.vue'

const SlotStub = {
  props: ['modelValue', 'label', 'detail', 'query', 'note', 'index', 'removable', 'exclude'],
  template: '<div class="slot-stub">{{ label || modelValue || query }}<i v-if="note">{{ note }}</i></div>',
}
const stubs = {
  MedicineSlot: SlotStub,
  PageHeader: true, ReferenceNote: true, InteractionReadout: true, SeverityCounts: true,
  EmptyState: { template: '<div class="empty"><slot /></div>' },
  FailedState: { props: ['error', 'kept'], emits: ['retry'], template: `<div class="failed">{{ kept }}<button @click="$emit('retry')">Try again</button></div>` },
  'v-icon': true,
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
    // Recognised names take the highlighter; one matching several products stays amber.
    expect(marks.map((m) => m.classes().includes('hl'))).toEqual([true, false, true])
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
    expect(w.find('.empty').text()).toBe('Add two or more medicines and MedGuard checks every pair.')
    await paste(w, 'Warfarin 5mg OD')
    expect(w.find('.empty').text()).toBe('Warfarin is on the list. Add one more and MedGuard checks them together.')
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

  // Any layout reads; what does not is said before the paste, not discovered after it.
  it('says before the paste that any layout reads, and what does not', async () => {
    const w = mountView()
    await w.findAll('[role="tab"]')[1].trigger('click')
    const hint = w.find('.paste-hint').text()
    expect(hint).toContain('Any layout works')
    expect(hint).toContain('Abbreviations such as PCM')
  })

  it('words a limit on the paste as every page does', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('Rate limit exceeded, retry in 1 minute'), { status: 429, kind: 'rate-limited' }))
    const w = mountView()
    await paste(w, 'Warfarin 5mg OD')
    expect(w.find('.paste-hint').text()).toContain('Too many lookups from this network')
  })

  // Owner, 2026-11-03: an icon, with its words in a tooltip.
  it('adds another medicine with an icon that still names itself', async () => {
    const w = mountView()
    const add = w.find('.add-slot')
    expect(add.text()).toBe('')
    expect(add.attributes('aria-label')).toBe('Add another medicine')
    const before = w.findAllComponents(SlotStub).length
    await add.trigger('click')
    expect(w.findAllComponents(SlotStub)).toHaveLength(before + 1)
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

// Owner, 2026-10-27: Alaxan alone checked nothing, though its maker combined two ingredients.
describe('Check: one combination on its own', () => {
  const store = useInteractionsStore()
  const alaxanRow = { kind: 'product', product_id: 7, brand: 'Alaxan', ingredients: ['Ibuprofen', 'Acetaminophen'], matched_text: 'alaxan' }

  it('checks one product on its own, and shows what came back for a combination', async () => {
    store.checkInteractions.mockClear()
    api.post.mockResolvedValue({ data: [alaxanRow] })
    const w = mountView()
    await paste(w, 'Alaxan 1 tab TID')
    expect(store.checkInteractions).toHaveBeenCalledWith(['product:7'])
    store.entries = [{ name: 'Alaxan', kind: 'product', productId: 7, ingredients: ['Acetaminophen', 'Ibuprofen'] }]
    store.hasResult = true
    await flushPromises()
    expect(w.findComponent({ name: 'InteractionReadout' }).exists()).toBe(true)
    expect(w.find('.empty').exists()).toBe(false)
    expect(w.text()).not.toContain('Choose at least two medicines')
    store.entries = []
    store.hasResult = false
  })

  it('treats one single-ingredient product as one medicine', async () => {
    api.post.mockResolvedValue({ data: [{ ...alaxanRow, brand: 'Biogesic', ingredients: ['Acetaminophen'] }] })
    const w = mountView()
    await paste(w, 'Biogesic')
    store.entries = [{ name: 'Biogesic', kind: 'product', productId: 7, ingredients: ['Acetaminophen'] }]
    await flushPromises()
    expect(w.findComponent({ name: 'InteractionReadout' }).exists()).toBe(false)
    expect(w.find('.empty').text()).toContain('is on the list. Add one more')
    store.entries = []
  })

  it('never checks one drug on its own', async () => {
    store.checkInteractions.mockClear()
    api.post.mockResolvedValue({ data: [{ kind: 'drug', drug_name: 'Warfarin', matched_text: 'warfarin' }] })
    const w = mountView()
    await paste(w, 'Warfarin')
    expect(store.checkInteractions).not.toHaveBeenCalled()
    expect(w.find('.empty').text()).toContain('is on the list. Add one more')
  })
})

// Combination names (docs/audit/2026-10-27-combination-names-spec.md §4): "Co-amoxiclav 625mg TID"
// fills one slot by the name, marked read, and on its own it is checked as a combination.
describe('Check: a combination name', () => {
  const store = useInteractionsStore()
  const row = {
    kind: 'combination', name: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'],
    country_codes: ['PH', 'US'], matched_text: 'co-amoxiclav',
  }

  it('fills one slot from a paste, with no note, marked read, and checks it on its own', async () => {
    store.checkInteractions.mockClear()
    api.post.mockResolvedValue({ data: [row] })
    const w = mountView()
    await paste(w, 'Co-amoxiclav 625mg TID')
    expect(w.findAll('.slot-stub').map((s) => s.text())).toEqual(['Co-amoxiclav', ''])
    const marks = w.findAll('.readback mark')
    expect(marks.map((m) => [m.text(), m.classes().includes('is-pick')])).toEqual([['Co-amoxiclav', false]])
    expect(store.checkInteractions).toHaveBeenCalledWith(['combination:Co-amoxiclav'])
  })
})

describe('Check: the list and its states', () => {
  it('numbers its slots by place, with no letters', () => {
    const slots = mountView().findAllComponents(SlotStub)
    expect(slots.map((s) => s.props('index'))).toEqual([0, 1])
  })

  it('says a failed check failed, keeps the medicines, and Try again checks them again', async () => {
    api.post.mockResolvedValue({ data: [ROWS[0], ROWS[2]] })
    const store = useInteractionsStore()
    const w = mountView()
    await paste(w, 'Warfarin, Alaxan')
    store.checkInteractions.mockClear()
    store.error = 'Too many requests'
    store.failure = { kind: 'rate-limited' }
    await flushPromises()
    expect(w.find('.failed').text()).toContain('Nothing was checked, and your medicines are still here.')
    await w.find('.failed button').trigger('click')
    expect(store.checkInteractions).toHaveBeenCalledWith(['Warfarin', 'product:7'])
    store.error = null
    store.failure = null
  })
})

// Owner, 2026-11-04: on a phone the next box is simply there, in place of the add button.
describe('Check on a phone', () => {
  afterEach(() => {
    delete window.matchMedia
    vi.unstubAllGlobals()
    Object.assign(useInteractionsStore(), { interactions: [], hasResult: false })
  })

  it('offers another box once every medicine is picked, and leaves a wide screen to its button', async () => {
    api.post.mockResolvedValue({ data: [ROWS[0], ROWS[2]] })
    const wide = mountView()
    await paste(wide, 'Warfarin, Alaxan')
    expect(wide.findAll('.slot-stub')).toHaveLength(2)

    window.matchMedia = () => ({ matches: true })
    const w = mountView()
    await paste(w, 'Warfarin, Alaxan')
    expect(w.findAll('.slot-stub')).toHaveLength(3)
  })

  // Beside the findings the counts would say the same thing twice.
  it('shows the counts above the tab bar only while the findings are out of view', async () => {
    window.matchMedia = () => ({ matches: true })
    let report
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback) { report = callback }
      observe() {}
      disconnect() {}
    })
    Object.assign(useInteractionsStore(), { hasResult: true, interactions: [{ drug_1: 'A', drug_2: 'B', severity: 'critical', level: 'Major' }] })
    const w = mountView()
    await flushPromises()
    report([{ isIntersecting: false }])
    await flushPromises()
    expect(w.find('.bench-summary').text()).toContain('Findings')
    report([{ isIntersecting: true }])
    await flushPromises()
    expect(w.find('.bench-summary').exists()).toBe(false)
  })
})
