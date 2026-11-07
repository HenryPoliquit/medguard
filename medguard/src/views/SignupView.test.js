import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: vi.fn(), sendEmailVerification: vi.fn(), signOut: vi.fn() }))
vi.mock('@/util/firebase', () => ({ auth: {}, POPUP_CANCELLED: new Set() }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => ({}) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }))

import SignupView from './SignupView.vue'

describe('Create an account', () => {
  it('shows and hides the password with the eye in its field, not a word beside its label', () => {
    const w = mount(SignupView, { global: { stubs: { 'v-form': { template: '<form><slot /></form>' }, 'v-text-field': true, 'v-icon': true, 'v-btn': true } } })
    expect(w.findComponent({ name: 'PasswordField' }).exists()).toBe(true)
    expect(w.text()).not.toContain('reveal')
  })

  // Patients sign up for their list; doctors, nurses and pharmacists sign up, then apply.
  it('tells doctors, nurses and pharmacists how to get professional access', () => {
    const w = mount(SignupView, { global: { stubs: { 'v-form': { template: '<form><slot /></form>' }, 'v-text-field': true, 'v-icon': true, 'v-btn': { template: '<button><slot /></button>' }, BrandMark: true } } })
    expect(w.text()).toContain('Doctors, nurses and pharmacists: create an account, then apply with your PRC licence.')
  })

  // Owner, 2026-11-07: Google on both pages, so someone with no account finds it here too.
  it('offers Google after creating an account with a password', () => {
    const w = mount(SignupView, { global: { stubs: { 'v-form': { template: '<form><slot /></form>' }, 'v-text-field': true, 'v-icon': true, 'v-btn': { template: '<button><slot /></button>' }, BrandMark: true } } })
    expect(w.findComponent({ name: 'GoogleSignIn' }).exists()).toBe(true)
    expect(w.text().indexOf('Continue with Google')).toBeGreaterThan(w.text().indexOf('Create account'))
  })
})
