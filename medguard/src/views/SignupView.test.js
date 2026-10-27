import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: vi.fn(), sendEmailVerification: vi.fn(), signOut: vi.fn() }))
vi.mock('@/util/firebase', () => ({ auth: {} }))
vi.mock('vue-router', () => ({ RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }))

import SignupView from './SignupView.vue'

describe('Create an account', () => {
  // Patients sign up for their list; doctors, nurses and pharmacists sign up, then apply.
  it('tells doctors, nurses and pharmacists how to get professional access', () => {
    const w = mount(SignupView, { global: { stubs: { 'v-form': { template: '<form><slot /></form>' }, 'v-text-field': true, 'v-icon': true, 'v-btn': { template: '<button><slot /></button>' }, BrandMark: true } } })
    expect(w.text()).toContain('Doctors, nurses and pharmacists: create an account, then apply with your PRC licence.')
  })
})
