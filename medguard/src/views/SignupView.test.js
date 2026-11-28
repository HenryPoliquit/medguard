import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { createUser, verify, signIn, signOut } = vi.hoisted(() => ({
  createUser: vi.fn(), verify: vi.fn(), signIn: vi.fn(), signOut: vi.fn(),
}))
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: createUser, sendEmailVerification: verify,
  signInWithEmailAndPassword: signIn, signOut,
}))
vi.mock('@/util/firebase', () => ({ auth: {}, POPUP_CANCELLED: new Set() }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => ({}) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }))

import SignupView from './SignupView.vue'

const field = { props: ['modelValue'], emits: ['update:modelValue'], template: '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />' }
const stubs = {
  'v-form': { emits: ['submit'], template: '<form @submit.prevent="$emit(\'submit\', $event)"><slot /></form>', methods: { validate: () => Promise.resolve({ valid: true }) } },
  'v-text-field': field,
  'v-icon': true,
  'v-btn': { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  'v-alert': { template: '<div class="alert"><slot /></div>' },
  BrandMark: true,
}
const open = () => mount(SignupView, { global: { stubs } })
const choose = (w, words) => w.findAll('.auth-choice').find((b) => b.text().startsWith(words)).trigger('click')
const create = async (w) => {
  await w.find('#signup-email').setValue('ana@example.com')
  await w.find('#signup-password').setValue('a long passphrase')
  await w.find('form').trigger('submit')
  await flushPromises()
}

beforeEach(() => { [createUser, verify, signIn, signOut].forEach((f) => f.mockReset()); createUser.mockResolvedValue({ user: {} }); signOut.mockResolvedValue() })

describe('Create an account', () => {
  it('shows and hides the password with the eye in its field, not a word beside its label', () => {
    const w = open()
    expect(w.findComponent({ name: 'PasswordField' }).exists()).toBe(true)
    expect(w.text()).not.toContain('reveal')
  })

  it('asks who you are first, with neither answer picked', () => {
    const w = open()
    const choices = w.findAll('.auth-choice')
    expect(choices.map((c) => c.find('strong').text())).toEqual(['Doctor, nurse or pharmacist', 'Patient or carer'])
    expect(choices.map((c) => c.attributes('aria-pressed'))).toEqual(['false', 'false'])
  })

  // A Google account can never hold professional access, so it is offered to patients only.
  it('offers Google only once Patient or carer is picked', async () => {
    const w = open()
    expect(w.findComponent({ name: 'GoogleSignIn' }).exists()).toBe(false)
    await choose(w, 'Doctor')
    expect(w.findComponent({ name: 'GoogleSignIn' }).exists()).toBe(false)
    expect(w.text()).toContain('Professional access is applied for from Account once you have confirmed your email.')
    await choose(w, 'Patient')
    expect(w.findComponent({ name: 'GoogleSignIn' }).exists()).toBe(true)
    expect(w.findAll('.auth-choice').map((c) => c.attributes('aria-pressed'))).toEqual(['false', 'true'])
  })

  it('lists the password rules up front and ticks them as they are met', async () => {
    const w = open()
    const met = () => w.findAll('.password-rules li').map((li) => li.classes().includes('is-met'))
    expect(w.find('label[for="signup-password"]').text()).toBe('Create a password')
    expect(w.findAll('.password-rules li').map((li) => li.text())).toEqual(['At least 8 characters', 'Not your email address'])
    expect(met()).toEqual([false, false])
    await w.find('#signup-email').setValue('ana@example.com')
    await w.find('#signup-password').setValue('a long passphrase')
    expect(met()).toEqual([true, true])
  })

  it('links the Terms and the privacy notice beside the button', () => {
    const hrefs = open().findAll('.terms-note a').map((a) => a.attributes('href'))
    expect(hrefs).toEqual(['/terms', '/privacy'])
  })
})

describe('Create an account, when the email did not arrive', () => {
  it('sends it again by signing in for a moment, then out', async () => {
    const w = open()
    await create(w)
    signIn.mockResolvedValue({ user: { uid: 'u' } })
    await w.findAll('button').find((b) => b.text() === 'Send it again').trigger('click')
    await flushPromises()
    expect(signIn).toHaveBeenCalledWith({}, 'ana@example.com', 'a long passphrase')
    expect(verify).toHaveBeenLastCalledWith({ uid: 'u' })
    expect(signOut).toHaveBeenCalledTimes(2)
    expect(w.text()).toContain('Sent again.')
  })

  it('says so plainly when it cannot, and stays on the page', async () => {
    const w = open()
    await create(w)
    signIn.mockRejectedValue({ code: 'auth/too-many-requests' })
    await w.findAll('button').find((b) => b.text() === 'Send it again').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Too many requests. Wait a few minutes, then try again.')
    expect(w.text()).toContain('Check your inbox')
  })
})
