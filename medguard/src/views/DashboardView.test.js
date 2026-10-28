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
  EditorialHeader: true, ReferenceNote: true, EditorialEmptyState: true, DrugSearchField: true, InteractionReadout: true,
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

describe('Applying for professional access', () => {
  it('asks doctors, nurses and pharmacists, and offers exactly those three', async () => {
    const w = await mountPage()
    expect(w.find('.access-block').text()).toMatch(/doctor, nurse or pharmacist/i)
    await w.find('.access-block button').trigger('click')
    const options = w.findAll('#apply-profession option').map((o) => o.element.value).filter(Boolean)
    expect(options).toEqual(['doctor', 'nurse', 'pharmacist'])
    expect(w.text()).toContain('Name, exactly as on your PRC licence')
  })

  it('sends the profession with the application', async () => {
    const w = await mountPage()
    await w.find('.access-block button').trigger('click')
    await w.find('#apply-profession').setValue('nurse')
    const inputs = w.findAll('.access-block input')
    await inputs[0].setValue('Ana Reyes')
    await inputs[1].setValue('0123456')
    await w.findAll('.access-block button').find((b) => b.text() === 'Submit').trigger('click')
    await flushPromises()
    expect(stores.auth.applyForPharmacist).toHaveBeenCalledWith(
      expect.objectContaining({ profession: 'nurse', fullName: 'Ana Reyes', licenceNo: '0123456' }))
  })

  it('tells a rejected applicant, with the reason, and lets them apply again', async () => {
    stores.auth.pharmacistStatus = 'rejected'
    stores.auth.decisionReason = 'Licence number not on the PRC register'
    const w = await mountPage()
    const card = w.find('.access-block')
    expect(card.text()).toContain('was not approved')
    expect(card.text()).toContain('Licence number not on the PRC register')
    expect(card.findAll('button').some((b) => b.text().includes('Apply again'))).toBe(true)
  })

  it('speaks of professional access, not pharmacist access', async () => {
    const w = await mountPage()
    expect(w.find('.access-block .label-eyebrow').text()).toBe('Professional access')
  })
})

describe('A combination name on the list', () => {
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

describe('Deleting the account', () => {
  // The page is kept alive, so a dialog left open after the delete followed the reader home.
  it('closes the confirmation once everything is deleted', async () => {
    stores.auth.deleteAccount = vi.fn(async () => {})
    stores.meds.clear = vi.fn()
    const dialog = { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog"><slot /></div>' }
    const w = mount(DashboardView, { global: { stubs: { ...stubs, 'v-dialog': dialog } } })
    await flushPromises()
    await w.find('.delete-link').trigger('click')
    await w.find('#delete-password').setValue('secret')
    await w.findAll('.dialog button').find((b) => b.text() === 'Delete it all').trigger('click')
    await flushPromises()
    expect(stores.auth.deleteAccount).toHaveBeenCalledWith('secret')
    expect(w.find('.dialog').exists()).toBe(false)
  })
})
