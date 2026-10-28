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
