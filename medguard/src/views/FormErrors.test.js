import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'

// Owner, 2026-11-02: a form that refuses must say why. Until then pressing Sign in with a mistyped
// address did nothing at all: the rules ran, `hide-details` hid their words, and the outline's own
// rule hid the red. So these mount the real framework: a stand-in cannot show that.
const { login, createUser } = vi.hoisted(() => ({ login: vi.fn(), createUser: vi.fn() }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => ({ isPharmacist: false, login }) }))
vi.mock('@/util/firebase', () => ({ auth: {}, POPUP_CANCELLED: new Set() }))
vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: createUser, sendEmailVerification: vi.fn(), signOut: vi.fn() }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))

// A growing textarea measures itself; jsdom has nothing to measure with.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

import ContactView from './ContactView.vue'
import LoginView from './LoginView.vue'
import SignupView from './SignupView.vue'

const open = async (view) => {
  const w = mount(view, { global: { plugins: [createVuetify({ components })] }, attachTo: document.body })
  await flushPromises()
  return w
}
const said = (w) => w.findAll('.v-messages__message').map((m) => m.text())
const press = async (w) => { await w.find('form').trigger('submit'); await flushPromises() }

enableAutoUnmount(afterEach)
beforeEach(() => { vi.clearAllMocks() })

describe('Sign in, when something is wrong', () => {
  it('says what is missing, marks the field, and sends nothing', async () => {
    const w = await open(LoginView)
    await press(w)
    expect(said(w)).toEqual(['Enter your email address.', 'Enter your password.'])
    expect(w.findAll('.v-input--error')).toHaveLength(2)
    expect(login).not.toHaveBeenCalled()
  })

  it('says a mistyped address is mistyped', async () => {
    const w = await open(LoginView)
    await w.find('#login-email').setValue('not-an-email')
    await w.find('#login-password').setValue('long-enough')
    await press(w)
    expect(said(w)).toEqual(['That does not look like an email address.'])
    expect(login).not.toHaveBeenCalled()
  })

  it('takes the reader to the first field that is wrong', async () => {
    const w = await open(LoginView)
    await press(w)
    expect(document.activeElement).toBe(w.find('#login-email').element)
  })

  it('takes the words away as soon as the field is right', async () => {
    const w = await open(LoginView)
    await press(w)
    await w.find('#login-email').setValue('ana@example.com')
    await flushPromises()
    expect(said(w)).toEqual(['Enter your password.'])
  })

  // Telling someone their address is wrong while they are still typing it reads as a scolding.
  it('says nothing while an address is being typed for the first time', async () => {
    const w = await open(LoginView)
    await w.find('#login-email').setValue('ana@')
    await flushPromises()
    expect(said(w)).toEqual([])
  })

  it('signs in once both are right', async () => {
    const w = await open(LoginView)
    await w.find('#login-email').setValue('ana@example.com')
    await w.find('#login-password').setValue('long-enough')
    await press(w)
    expect(said(w)).toEqual([])
    expect(login).toHaveBeenCalledWith({ email: 'ana@example.com', password: 'long-enough' })
  })
})

describe('Create an account, when something is wrong', () => {
  it('says a password is too short, and creates nothing', async () => {
    const w = await open(SignupView)
    await w.find('#signup-email').setValue('ana@example.com')
    await w.find('#signup-password').setValue('123')
    await press(w)
    expect(said(w)).toEqual(['A password has at least 6 characters.'])
    expect(createUser).not.toHaveBeenCalled()
  })
})

describe('Contact, when something is wrong', () => {
  // A button left grey says nothing about what it is waiting for.
  it('can be pressed before it is filled in, and says what is missing', async () => {
    const w = await open(ContactView)
    expect(w.find('button[type="submit"]').attributes('disabled')).toBeUndefined()
    await press(w)
    expect(said(w)).toEqual(['Add a subject.', 'Write your message.'])
    expect(document.activeElement).toBe(w.find('#contact-subject').element)
  })

  it('asks only for what is still missing, and never for the optional name', async () => {
    const w = await open(ContactView)
    await press(w)
    await w.find('#contact-subject').setValue('A brand MedGuard could not find')
    await flushPromises()
    expect(said(w)).toEqual(['Write your message.'])
  })

  it('counts a subject of only spaces as missing', async () => {
    const w = await open(ContactView)
    await w.find('#contact-subject').setValue('   ')
    await w.find('#contact-message').setValue('A note')
    await press(w)
    expect(said(w)).toEqual(['Add a subject.'])
  })
})
