import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'

const { stores } = vi.hoisted(() => ({ stores: {} }))
vi.mock('@/stores/store', () => ({
  useAuthStore: () => stores.auth,
  useMedicationsStore: () => stores.meds,
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/util/firebase', () => ({ POPUP_CANCELLED: new Set() }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(async () => ({ data: [] })) } }))

import { setPhNames } from '@/util/phNames'
import DashboardView from './DashboardView.vue'

const field = {
  props: ['modelValue'],
  emits: ['update:modelValue'],
  template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">',
}
const stubs = {
  'v-btn': { template: '<button @click="$emit(\'click\')"><slot /></button>', emits: ['click'] },
  'v-text-field': field,
  'v-icon': true, 'v-dialog': true, 'v-card': true,
  ReferenceNote: true, DrugSearchField: true, InteractionReadout: true,
}

beforeEach(() => {
  stores.auth = reactive({
    pharmacistStatus: null, decisionReason: null, isPasswordAccount: true,
    applyForPharmacist: vi.fn(async () => 'pending'),
  })
  stores.meds = reactive({ medications: [], loading: false, load: vi.fn(async () => {}), interactions: [] })
})

const mountPage = async () => {
  const w = mount(DashboardView, { global: { stubs } })
  await flushPromises()
  return w
}

describe('My list', () => {
  it('invites the first medicine, without taking the focus', async () => {
    const w = await mountPage()
    expect(w.find('.empty-say').text()).toContain('Add the medicines you take')
    expect(document.activeElement).toBe(document.body)
  })

  // Found on live, 2026-11-05: an account with no list was told MedGuard could not reach its data.
  it('gives the API\'s reason when it refuses the list, not a failure to reach it', async () => {
    const reason = 'This is a personal medicine list, available on patient accounts.'
    stores.meds.load = vi.fn(async () => { throw Object.assign(new Error(reason), { status: 403, kind: 'denied' }) })
    const w = await mountPage()
    expect(w.find('.failed-say').text()).toBe(reason)
  })

  it('still says its data could not be reached when the request failed', async () => {
    stores.meds.load = vi.fn(async () => { throw Object.assign(new Error('Internal error, id 42'), { status: 500, kind: 'failed' }) })
    const w = await mountPage()
    expect(w.find('.failed-say').text()).toBe('MedGuard could not reach its data.')
  })

  it('says what was added, beside the list', async () => {
    stores.meds.add = vi.fn(async () => '')
    const w = await mountPage()
    w.vm.picked = 'Biogesic'
    await flushPromises()
    await w.find('.add-button').trigger('click')
    await flushPromises()
    expect(stores.meds.add).toHaveBeenCalledWith('Biogesic', null)
    const said = w.find('.shelf-added')
    expect(said.text()).toBe('Added Biogesic to My list.')
    expect(said.attributes('role')).toBe('status')
  })

  it('removes a medicine with a button that says so, naming it to a screen reader', async () => {
    stores.meds.remove = vi.fn()
    stores.meds.medications = [{ kind: 'drug', drug_id: 3, drug_name: 'Warfarin', label: null, ingredients: ['Warfarin'] }]
    const w = await mountPage()
    const remove = w.find('.shelf-remove')
    expect(remove.text()).toBe('')
    expect(remove.attributes('aria-label')).toBe('Remove Warfarin')
    await remove.trigger('click')
    expect(stores.meds.remove).toHaveBeenCalled()
  })

  it('says a removal failed, in the words every page uses, and keeps the medicine', async () => {
    stores.meds.remove = vi.fn(async () => { throw Object.assign(new Error('Rate limit exceeded, retry in 1 minute'), { status: 429, kind: 'rate-limited' }) })
    stores.meds.medications = [{ kind: 'drug', drug_id: 3, drug_name: 'Warfarin', label: null, ingredients: ['Warfarin'] }]
    const w = await mountPage()
    await w.find('.shelf-remove').trigger('click')
    await flushPromises()
    expect(w.find('.dash-strip').text()).toContain('Too many lookups from this network')
    expect(w.find('.shelf-item').exists()).toBe(true)
  })

  // "Nothing on your list" would be false when the list could not be read.
  it('says a failed load failed, never that the list is empty, and Try again asks again', async () => {
    stores.meds.load = vi.fn(async () => { throw Object.assign(new Error('down'), { status: 503, kind: 'failed' }) })
    const w = await mountPage()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.find('.empty-say').exists()).toBe(false)
    stores.meds.load = vi.fn(async () => {})
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(stores.meds.load).toHaveBeenCalledTimes(1)
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(w.find('.empty-say').exists()).toBe(true)
  })
})

describe('A combination name on the list', () => {
  it('says what a brand contains by the Philippine name', async () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    stores.meds.medications = [
      { kind: 'product', product_id: 9, brand: 'Biogesic', label: 'Biogesic', drug_id: null, ingredients: ['Acetaminophen'] },
    ]
    const w = await mountPage()
    setPhNames({})
    expect(w.find('.shelf-generic').text()).toBe('Paracetamol')
  })

  it('shows its name, with its ingredients beneath', async () => {
    stores.meds.medications = [
      { kind: 'combination', name: 'Co-amoxiclav', label: 'Co-amoxiclav', drug_id: null, product_id: null, ingredients: ['Amoxicillin', 'Clavulanic acid'] },
      { kind: 'drug', drug_id: 3, drug_name: 'Warfarin', label: null, ingredients: ['Warfarin'] },
    ]
    const w = await mountPage()
    const [combo] = w.findAll('.shelf-item')
    expect(combo.find('.shelf-name').text()).toBe('Co-amoxiclav')
    expect(combo.find('.shelf-generic').text()).toBe('Amoxicillin + Clavulanic acid')
  })
})
