import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'

vi.mock('@/util/firebase', () => ({ auth: {}, googleProvider: {} }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn(), signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(), signOut: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() }, reauthenticateWithCredential: vi.fn(),
  reauthenticateWithPopup: vi.fn(), deleteUser: vi.fn(),
}))
vi.mock('@/util/api', () => ({ api: {} }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))

import HomeView from './HomeView.vue'

const open = () => mount(HomeView, { global: { plugins: [createPinia()], stubs: { 'v-btn': true } } })

describe('Home', () => {
  it('plays the mark once per visit, not on every return to the page', () => {
    expect(open().find('.brand-mark').classes()).toContain('is-animated')
    expect(open().find('.brand-mark').classes()).not.toContain('is-animated')
  })

  it('names the product in text beside the mark', () => {
    expect(open().find('h1').text()).toBe('MedGuard')
  })
})
