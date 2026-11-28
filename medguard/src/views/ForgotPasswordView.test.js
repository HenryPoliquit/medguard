import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const sendReset = vi.fn()
let query = {}
vi.mock('firebase/auth', () => ({ sendPasswordResetEmail: (...a) => sendReset(...a) }))
vi.mock('@/util/firebase', () => ({ auth: {} }))
vi.mock('@/util/forms', () => ({ focusFirstError: vi.fn() }))
vi.mock('vue-router', () => ({ useRoute: () => ({ query }), RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }))

import ForgotPasswordView from './ForgotPasswordView.vue'

const field = { name: 'FieldStub', props: ['modelValue', 'errorMessages'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><p class="msg">{{ errorMessages }}</p>' }
const stubs = {
  'v-form': { emits: ['submit'], template: '<form @submit.prevent="$emit(\'submit\', $event)"><slot /></form>', methods: { validate: () => Promise.resolve({ valid: true }) } },
  'v-text-field': field,
  'v-btn': { template: '<button type="submit"><slot /></button>' },
  'v-alert': { template: '<div class="alert"><slot /></div>' },
  BrandMark: true,
}
const open = () => mount(ForgotPasswordView, { global: { stubs } })
const send = async (w, address) => {
  await w.find('input').setValue(address)
  await w.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => { sendReset.mockReset(); query = {} })

describe('Reset your password', () => {
  it('starts with the address typed on Sign in', () => {
    query = { email: 'ana@example.com' }
    expect(open().find('input').element.value).toBe('ana@example.com')
  })

  // Saying "no account" would tell anyone which addresses have one (SSW, OWASP).
  it('answers the same whether or not the address has an account', async () => {
    sendReset.mockResolvedValueOnce()
    const real = open()
    await send(real, 'ana@example.com')
    sendReset.mockRejectedValueOnce({ code: 'auth/user-not-found' })
    const none = open()
    await send(none, 'ana@example.com')
    expect(real.text()).toContain('If an account exists for ana@example.com')
    expect(none.text()).toBe(real.text())
  })

  it('sends nothing to an address that is not one', async () => {
    const w = open()
    await send(w, 'not-an-email')
    expect(sendReset).not.toHaveBeenCalled()
    expect(w.text()).toContain('That does not look like an email address.')
  })

  it('says to wait when asked too often, and keeps the form', async () => {
    sendReset.mockRejectedValueOnce({ code: 'auth/too-many-requests' })
    const w = open()
    await send(w, 'ana@example.com')
    expect(w.find('.alert').text()).toBe('Too many requests. Wait a few minutes, then try again.')
    expect(w.find('input').exists()).toBe(true)
  })
})
