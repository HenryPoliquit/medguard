import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

vi.mock('@/stores/store', () => ({ useAuthStore: () => ({ isPharmacist: false }) }))
vi.mock('@/util/firebase', () => ({ POPUP_CANCELLED: new Set() }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }), RouterLink: { template: '<a><slot /></a>' } }))

import LoginView from './LoginView.vue'

const stubs = {
  'v-form': { template: '<form><slot /></form>' },
  'v-text-field': true,
  'v-icon': true,
  'v-btn': { template: '<button><slot /></button>' },
  'router-link': { template: '<a><slot /></a>' },
  BrandMark: true,
}

describe('Sign in', () => {
  // Google sign-in is not enabled on the project, and a Google-branded button that cannot
  // work, on a free Firebase address, is what got the sign-in page flagged as phishing
  // (Safe Browsing, 2026-10-26). It comes back when the provider is switched on.
  it('offers email and password only, no Google button', () => {
    const w = mount(LoginView, { global: { stubs } })
    expect(w.text()).toContain('Sign in')
    expect(w.text()).not.toMatch(/google/i)
  })
})
