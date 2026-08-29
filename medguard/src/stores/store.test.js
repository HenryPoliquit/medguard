import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Mock the Firebase client + auth SDK and the REST api wrapper before importing stores.
vi.mock('@/util/firebase', () => ({ auth: {}, googleProvider: { providerId: 'google.com' } }))
vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
  onAuthStateChanged: vi.fn(),
}))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

import { signInWithEmailAndPassword, signInWithPopup, signOut } from 'firebase/auth'
import { googleProvider } from '@/util/firebase'
import { api } from '@/util/api'
import { useAuthStore, useInteractionsStore } from './store'

beforeEach(() => {
  setActivePinia(createPinia())
  vi.clearAllMocks()
  signOut.mockResolvedValue(undefined)
})

describe('auth store', () => {
  it('sets session on successful login', async () => {
    signInWithEmailAndPassword.mockResolvedValue({ user: { email: 'a@b.c' } })
    const auth = useAuthStore()
    await auth.login({ email: 'a@b.c', password: 'pw' })
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user.email).toBe('a@b.c')
  })

  it('throws and stays unauthenticated on error', async () => {
    signInWithEmailAndPassword.mockRejectedValue(new Error('Invalid login credentials'))
    const auth = useAuthStore()
    await expect(auth.login({ email: 'a@b.c', password: 'x' })).rejects.toThrow('Invalid login credentials')
    expect(auth.isAuthenticated).toBe(false)
  })

  it('sets session on successful Google login', async () => {
    signInWithPopup.mockResolvedValue({ user: { email: 'g@b.c' } })
    const auth = useAuthStore()
    await auth.loginWithGoogle()
    expect(auth.isAuthenticated).toBe(true)
    expect(auth.user.email).toBe('g@b.c')
    // The provider must be the configured one, not a fresh instance: the custom
    // `prompt: select_account` parameter is what stops a shared demo machine from
    // silently reusing the last Google account.
    expect(signInWithPopup).toHaveBeenCalledWith(expect.anything(), googleProvider)
  })

  it('propagates a Google sign-in failure and stays unauthenticated', async () => {
    // The view maps error.code to a message (a closed popup is not an error), so the
    // store must let the original error through rather than flattening it.
    const err = Object.assign(new Error('popup closed'), { code: 'auth/popup-closed-by-user' })
    signInWithPopup.mockRejectedValue(err)
    const auth = useAuthStore()
    await expect(auth.loginWithGoogle()).rejects.toMatchObject({ code: 'auth/popup-closed-by-user' })
    expect(auth.isAuthenticated).toBe(false)
  })

  it('clears session on logout', async () => {
    const auth = useAuthStore()
    auth.isAuthenticated = true
    await auth.logout()
    expect(auth.isAuthenticated).toBe(false)
    expect(signOut).toHaveBeenCalled()
  })
})

describe('interactions store', () => {
  it('checkInteractions stores returned rows', async () => {
    api.post.mockResolvedValue({ data: [{ drug_1: 'A', drug_2: 'B', severity: 'critical' }], unresolved: [] })
    const store = useInteractionsStore()
    const result = await store.checkInteractions(['A', 'B'])
    expect(result).toHaveLength(1)
    expect(store.interactions[0].severity).toBe('critical')
    expect(api.post).toHaveBeenCalledWith('/api/interactions/check', { drugs: ['A', 'B'] })
  })

  it('short-circuits on empty drug list', async () => {
    const store = useInteractionsStore()
    expect(await store.checkInteractions([])).toEqual([])
    expect(api.post).not.toHaveBeenCalled()
  })

  // The view keys its all-clear panel off this, so a dropped `unresolved` would turn
  // a drug the dataset never matched into a green "no interactions found".
  it('keeps the names the backend could not resolve', async () => {
    api.post.mockResolvedValue({ data: [], unresolved: ['Notadrug'] })
    const store = useInteractionsStore()
    await store.checkInteractions(['Warfarin', 'Notadrug'])
    expect(store.interactions).toEqual([])
    expect(store.unresolved).toEqual(['Notadrug'])
  })

  it('clear() drops unresolved names along with the results', async () => {
    api.post.mockResolvedValue({ data: [], unresolved: ['Notadrug'] })
    const store = useInteractionsStore()
    await store.checkInteractions(['Warfarin', 'Notadrug'])
    store.clear()
    expect(store.unresolved).toEqual([])
    expect(store.interactions).toEqual([])
  })

  it('treats a response without unresolved as none', async () => {
    api.post.mockResolvedValue({ data: [] })
    const store = useInteractionsStore()
    await store.checkInteractions(['A', 'B'])
    expect(store.unresolved).toEqual([])
  })

  it('keeps duplications separate from interactions', async () => {
    // A shared drug class is not an interaction. If it ever lands in `interactions`
    // the UI will rank it by severity, and it does not have one.
    api.post.mockResolvedValue({
      data: [],
      unresolved: [],
      duplications: [{ atc_code: 'C10AA', class_name: 'HMG CoA reductase inhibitors', drugs: ['Atorvastatin', 'Simvastatin'] }],
    })
    const store = useInteractionsStore()
    await store.checkInteractions(['Simvastatin', 'Atorvastatin'])
    expect(store.interactions).toEqual([])
    expect(store.duplications).toHaveLength(1)
    expect(store.duplications[0].atc_code).toBe('C10AA')
  })

  it('clears duplications with the rest of the result', async () => {
    api.post.mockResolvedValue({
      data: [], unresolved: [],
      duplications: [{ atc_code: 'C10AA', class_name: 'Statins', drugs: ['A', 'B'] }],
    })
    const store = useInteractionsStore()
    await store.checkInteractions(['A', 'B'])
    store.clear()
    expect(store.duplications).toEqual([])
  })

})
