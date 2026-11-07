import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { push, loginWithGoogle } = vi.hoisted(() => ({ push: vi.fn(), loginWithGoogle: vi.fn() }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => ({ loginWithGoogle }) }))
vi.mock('@/util/firebase', () => ({ POPUP_CANCELLED: new Set(['auth/popup-closed-by-user']) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

import GoogleSignIn from './GoogleSignIn.vue'

const stubs = {
  'v-btn': { template: '<button><slot /></button>' },
  'v-icon': true,
  'v-alert': { template: '<div role="alert"><slot /></div>' },
}
const press = async () => {
  const w = mount(GoogleSignIn, { global: { stubs } })
  await w.find('button').trigger('click')
  await flushPromises()
  return w
}

beforeEach(() => {
  push.mockReset()
  loginWithGoogle.mockReset()
})

describe('Continue with Google', () => {
  // Owner, 2026-11-07: Google sign-in is back, on Sign in and on Create an account. A Google
  // account is always a patient (roleFor), so the button says so where it is pressed.
  it('says a Google account gets a medicine list, and professional access needs a password', () => {
    const w = mount(GoogleSignIn, { global: { stubs } })
    expect(w.find('button').text()).toBe('Continue with Google')
    expect(w.text()).toContain('A Google account gets a medicine list. Professional access needs an email and password.')
  })

  it('opens My list once signed in', async () => {
    loginWithGoogle.mockResolvedValue({})
    await press()
    expect(loginWithGoogle).toHaveBeenCalledOnce()
    expect(push).toHaveBeenCalledWith('/dashboard')
  })

  it('says nothing when the Google window is closed', async () => {
    loginWithGoogle.mockRejectedValue({ code: 'auth/popup-closed-by-user' })
    const w = await press()
    expect(w.find('[role="alert"]').exists()).toBe(false)
    expect(push).not.toHaveBeenCalled()
  })

  it('says why in plain words, never in Firebase\'s', async () => {
    loginWithGoogle.mockRejectedValue({ code: 'auth/popup-blocked' })
    expect((await press()).find('[role="alert"]').text()).toBe('Your browser blocked the Google window. Allow pop-ups for this site, then try again.')

    loginWithGoogle.mockRejectedValue({ code: 'auth/internal-error', message: 'Firebase: Error (auth/internal-error).' })
    const w = await press()
    expect(w.find('[role="alert"]').text()).toBe('Google sign-in did not work. Try again.')
    expect(w.text()).not.toContain('Firebase')
  })
})
