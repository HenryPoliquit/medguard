import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('@/stores/store', () => ({ useAuthStore: () => ({ isPharmacist: false }) }))
vi.mock('@/util/firebase', () => ({ POPUP_CANCELLED: new Set() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }))

import LoginView from './LoginView.vue'

const stubs = {
  'v-form': { template: '<form><slot /></form>' },
  'v-text-field': true,
  'v-icon': true,
  'v-btn': { template: '<button><slot /></button>' },
  'router-link': { props: ['to'], template: '<a :href="to"><slot /></a>' },
  BrandMark: true,
}

describe('Sign in', () => {
  it('is one narrow column under the shared title', () => {
    const w = mount(LoginView, { global: { stubs } })
    expect(w.classes()).toContain('page-narrow')
    expect(w.find('h1').text()).toBe('Welcome back')
    expect(w.find('.btn-primary').text()).toBe('Sign in')
  })

  it('shows and hides the password with the eye in its field, not a word beside its label', () => {
    const w = mount(LoginView, { global: { stubs } })
    expect(w.findComponent({ name: 'PasswordField' }).exists()).toBe(true)
    expect(w.text()).not.toContain('reveal')
  })

  // The button left on 2026-10-26, when the provider was off and a Google-branded button that
  // could not work got the page flagged as phishing. The provider is on, so it is back (owner,
  // 2026-11-07), after the email and password.
  it('offers Google after email and password', () => {
    const w = mount(LoginView, { global: { stubs } })
    expect(w.findComponent({ name: 'GoogleSignIn' }).exists()).toBe(true)
    expect(w.text().indexOf('Continue with Google')).toBeGreaterThan(w.text().indexOf('Password'))
  })
})

describe('Sign in, for someone without an account', () => {
  // Owner, 2026-10-27: patients create their own account. A new account is always a patient;
  // the pharmacist tier still needs an approved PRC licence.
  it('offers to create an account, not to request access', () => {
    const w = mount(LoginView, { global: { stubs } })
    const link = w.findAll('a').find((a) => a.attributes('href') === '/signup')
    expect(link?.text()).toBe('Create an account')
    expect(w.text()).not.toContain('Request access')
  })
})

describe('Sign in, for everyone', () => {
  // Patients and doctors, nurses and pharmacists all sign in here (professional-access spec §9).
  it('greets no one as a pharmacist', () => {
    const w = mount(LoginView, { global: { stubs } })
    expect(w.text()).not.toMatch(/pharmacist/i)
  })
})
