import { expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'

// The real main.js, router and guard run here; Firebase restores a session asynchronously.
let restoreSession
vi.mock('@/util/firebase', () => ({ auth: {}, googleProvider: {}, POPUP_CANCELLED: new Set() }))
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (auth, callback) => {
    restoreSession = () => callback({ email: 'p@b.c', providerData: [{ providerId: 'password' }] })
  },
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() },
  reauthenticateWithCredential: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  deleteUser: vi.fn(),
}))
vi.mock('@/util/api', () => ({
  api: { get: vi.fn(async () => ({ user: { role: 'patient' } })), post: vi.fn(), del: vi.fn() },
}))
vi.mock('./App.vue', () => ({ default: { render: () => null } }))
vi.mock('./plugins/vuetify', () => ({ default: { install() {} } }))
vi.mock('vuetify/components', () => ({ VAutocomplete: {}, VCombobox: {} }))

it('a signed-in user who reloads a signed-in page stays on it', async () => {
  window.history.replaceState({}, '', '/dashboard')
  document.body.innerHTML = '<div id="app"></div>'
  await import('./main.js')
  restoreSession()
  await flushPromises()
  const { default: router } = await import('./router')
  await router.isReady()
  expect(router.currentRoute.value.path).toBe('/dashboard')
  const { api } = await import('@/util/api')
  expect(api.get).toHaveBeenCalledWith('/api/public/philippine-names')
})
