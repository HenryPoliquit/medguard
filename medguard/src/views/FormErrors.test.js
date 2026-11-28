import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'

// Owner, 2026-11-02: a form that refuses must say why. Until then pressing Sign in with a mistyped
// address did nothing at all: the rules ran, `hide-details` hid their words, and the outline's own
// rule hid the red. So these mount the real framework: a stand-in cannot show that.
const { login, createUser, applyForPharmacist, apiPost } = vi.hoisted(() => ({
  login: vi.fn(), createUser: vi.fn(), applyForPharmacist: vi.fn(), apiPost: vi.fn(),
}))
vi.mock('@/stores/store', () => ({
  useAuthStore: () => ({
    isPharmacist: false, login, applyForPharmacist,
    user: { email: 'ana@example.com' }, isPasswordAccount: true, pharmacistStatus: null, decisionReason: null,
  }),
  useMedicationsStore: () => ({ clear: vi.fn() }),
}))
vi.mock('@/util/api', () => ({ api: { post: apiPost } }))
vi.mock('@/util/firebase', () => ({ auth: {}, POPUP_CANCELLED: new Set() }))
vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: createUser, sendEmailVerification: vi.fn(), signInWithEmailAndPassword: vi.fn(), signOut: vi.fn() }))
vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
  RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
}))

// A growing textarea measures itself; jsdom has nothing to measure with.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

import AccountView from './AccountView.vue'
import ReferenceChat from '@/components/ReferenceChat.vue'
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

// The server has the last word (owner, 2026-11-03), and its words go beneath the field it refused.
const refused = (fields) => Object.assign(new Error(Object.values(fields)[0]), { status: 400, kind: 'invalid', fields })

describe('Applying for professional access, when the API refuses', () => {
  const button = (w, words) => w.findAll('button').find((b) => b.text() === words)
  const sendWith = async (w, field, words) => {
    applyForPharmacist.mockRejectedValue(refused({ [field]: words }))
    await button(w, 'Apply for access').trigger('click')
    await w.find('#apply-profession').setValue('nurse')
    await w.find('#apply-name').setValue('Ana Dela Cruz')
    await w.find('#apply-licence').setValue('none')
    await button(w, 'Submit').trigger('click')
    await flushPromises()
  }

  it.each([
    ['fullName', 'apply-name'],
    ['licenceNo', 'apply-licence'],
    ['institution', 'apply-inst'],
  ])('says why beneath %s, takes the reader there, and adds no strip', async (field, id) => {
    const w = await open(AccountView)
    await sendWith(w, field, 'The words from the API.')
    expect(said(w)).toEqual(['The words from the API.'])
    expect(w.find(`.v-input--error #${id}`).exists()).toBe(true)
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(document.activeElement?.id).toBe(id)
  })

  it('says why beneath the profession, which is not the framework\'s field', async () => {
    const w = await open(AccountView)
    await sendWith(w, 'profession', 'Choose your profession.')
    expect(w.find('#apply-profession-error').text()).toBe('Choose your profession.')
  })

  it('lets go of the words once the form changes', async () => {
    const w = await open(AccountView)
    await sendWith(w, 'licenceNo', 'The words from the API.')
    await w.find('#apply-licence').setValue('0012345')
    await flushPromises()
    expect(said(w)).toEqual([])
  })

  it('keeps the strip for a refusal that names no field', async () => {
    applyForPharmacist.mockRejectedValue(Object.assign(new Error('Not a password account.'), { status: 403, kind: 'denied' }))
    const w = await open(AccountView)
    await button(w, 'Apply for access').trigger('click')
    await w.find('#apply-profession').setValue('nurse')
    await w.find('#apply-name').setValue('Ana')
    await w.find('#apply-licence').setValue('1')
    await button(w, 'Submit').trigger('click')
    await flushPromises()
    expect(w.find('.error-strip').text()).toBe('Not a password account.')
  })
})

describe('Reference chat, when the API refuses the question', () => {
  const askWith = async (w, question, fields) => {
    apiPost.mockRejectedValue(refused(fields))
    await w.find('.chat-launcher').trigger('click')
    await flushPromises()
    await w.find('#enquiry').setValue(question)
    await w.find('.chat-send').trigger('click')
    await flushPromises()
  }

  it('says why beneath the box, gives the question back, and adds no failure to try again', async () => {
    const w = await open(ReferenceChat)
    await askWith(w, 'A question far too long', { message: 'Write your question, in 2,000 characters or fewer.' })
    expect(said(w)).toEqual(['Write your question, in 2,000 characters or fewer.'])
    expect(w.find('.v-input--error #enquiry').exists()).toBe(true)
    expect(w.find('#enquiry').element.value).toBe('A question far too long')
    expect(w.findAll('.chat-turn')).toHaveLength(0)
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(document.activeElement?.id).toBe('enquiry')
  })

  it('lets go of the words once the question changes', async () => {
    const w = await open(ReferenceChat)
    await askWith(w, 'A question far too long', { message: 'Write your question.' })
    await w.find('#enquiry').setValue('Warfarin and aspirin?')
    await flushPromises()
    expect(said(w)).toEqual([])
  })
})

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
    expect(said(w)).toEqual(['Use at least 8 characters.'])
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
