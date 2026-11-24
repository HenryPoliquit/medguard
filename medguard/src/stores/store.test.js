import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { watch } from 'vue'

// Mock the Firebase client + auth SDK and the REST api wrapper before importing stores.
vi.mock('@/util/firebase', () => ({ auth: {}, googleProvider: { providerId: 'google.com' } }))
vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
  onAuthStateChanged: vi.fn(),
  EmailAuthProvider: { credential: vi.fn((email, password) => ({ email, password })) },
  reauthenticateWithCredential: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  deleteUser: vi.fn(),
}))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn(), del: vi.fn() } }))

import {
  signInWithEmailAndPassword, signInWithPopup, signOut,
  EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, deleteUser,
} from 'firebase/auth'
import { googleProvider } from '@/util/firebase'
import { api } from '@/util/api'
import { useAuthStore, useInteractionsStore, useMedicationsStore } from './store'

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

  // A shared counter tab: the next person must not see the last one's list, nor the medicines a
  // professional checked for someone at the counter.
  it('signing out empties the medicine list and the last check', async () => {
    const auth = useAuthStore()
    const meds = useMedicationsStore()
    const check = useInteractionsStore()
    auth.user = { uid: 'a' }
    auth.isAuthenticated = true
    meds.medications = [{ drug_id: 1 }]
    meds.interactions = [{ severity: 'critical' }]
    check.interactions = [{ severity: 'critical' }]
    check.entries = [{ name: 'Warfarin' }]
    check.hasResult = true
    await auth.logout()
    expect(meds.medications).toEqual([])
    expect(meds.interactions).toEqual([])
    expect(check.interactions).toEqual([])
    expect(check.entries).toEqual([])
    expect(check.hasResult).toBe(false)
  })

  it('another account in the same tab starts empty too, and the same account keeps its list', async () => {
    const auth = useAuthStore()
    const meds = useMedicationsStore()
    signInWithEmailAndPassword.mockResolvedValue({ user: { uid: 'a' } })
    api.get.mockRejectedValue(new Error('no'))
    await auth.login({ email: 'a@b.c', password: 'pw' })
    meds.medications = [{ drug_id: 1 }]
    signInWithEmailAndPassword.mockResolvedValue({ user: { uid: 'a' } })
    await auth.login({ email: 'a@b.c', password: 'pw' })
    expect(meds.medications).toHaveLength(1)
    signInWithEmailAndPassword.mockResolvedValue({ user: { uid: 'b' } })
    await auth.login({ email: 'b@b.c', password: 'pw' })
    expect(meds.medications).toEqual([])
  })

  it('an answer that arrives after sign-out is not shown to whoever is next', async () => {
    const auth = useAuthStore()
    const meds = useMedicationsStore()
    const check = useInteractionsStore()
    auth.user = { uid: 'a' }
    auth.isAuthenticated = true
    let answerList, answerCheck
    api.get.mockImplementation(() => new Promise((r) => { answerList = r }))
    api.post.mockImplementation(() => new Promise((r) => { answerCheck = r }))
    const loading = meds.load()
    const checking = check.checkInteractions(['Warfarin', 'Aspirin'])
    await auth.logout()
    answerList({ data: [{ drug_id: 1 }], unresolved: [] })
    answerCheck({ data: [{ severity: 'critical' }], unresolved: [] })
    await loading
    await checking
    expect(meds.medications).toEqual([])
    expect(meds.interactions).toEqual([])
    expect(check.interactions).toEqual([])
    expect(check.hasResult).toBe(false)
  })

  it('clears session on logout', async () => {
    const auth = useAuthStore()
    auth.isAuthenticated = true
    await auth.logout()
    expect(auth.isAuthenticated).toBe(false)
    expect(signOut).toHaveBeenCalled()
  })
})

describe('account deletion', () => {
  const passwordUser = { email: 'p@b.c', providerData: [{ providerId: 'password' }] }
  const googleUser = { email: 'g@b.c', providerData: [{ providerId: 'google.com' }] }

  function signedIn(u) {
    const auth = useAuthStore()
    auth.user = u
    auth.isAuthenticated = true
    return auth
  }

  beforeEach(() => {
    reauthenticateWithCredential.mockResolvedValue({})
    reauthenticateWithPopup.mockResolvedValue({})
    deleteUser.mockResolvedValue(undefined)
    api.del.mockResolvedValue({ success: true })
  })

  it('removes the sign-in as well as the data, so the email does not survive', async () => {
    const auth = signedIn(passwordUser)
    await auth.deleteAccount('pw')
    expect(api.del).toHaveBeenCalledWith('/api/me')
    expect(deleteUser).toHaveBeenCalledWith(passwordUser)
    expect(auth.isAuthenticated).toBe(false)
  })

  it('confirms the password before anything is erased, and erases the data before the sign-in', async () => {
    const auth = signedIn(passwordUser)
    await auth.deleteAccount('pw')
    expect(EmailAuthProvider.credential).toHaveBeenCalledWith('p@b.c', 'pw')
    const [confirmed] = reauthenticateWithCredential.mock.invocationCallOrder
    const [erased] = api.del.mock.invocationCallOrder
    const [signInGone] = deleteUser.mock.invocationCallOrder
    expect(confirmed).toBeLessThan(erased)
    expect(erased).toBeLessThan(signInGone)
  })

  it('a wrong password erases nothing', async () => {
    reauthenticateWithCredential.mockRejectedValue(
      Object.assign(new Error('bad'), { code: 'auth/invalid-credential' }),
    )
    const auth = signedIn(passwordUser)
    await expect(auth.deleteAccount('nope')).rejects.toMatchObject({ code: 'auth/invalid-credential' })
    expect(api.del).not.toHaveBeenCalled()
    expect(deleteUser).not.toHaveBeenCalled()
    expect(auth.isAuthenticated).toBe(true)
  })

  it('a Google account confirms in a popup, not with a password', async () => {
    const auth = signedIn(googleUser)
    await auth.deleteAccount()
    expect(reauthenticateWithPopup).toHaveBeenCalledWith(googleUser, googleProvider)
    expect(reauthenticateWithCredential).not.toHaveBeenCalled()
    expect(deleteUser).toHaveBeenCalledWith(googleUser)
  })

  it('keeps the sign-in when the data could not be erased, so a retry is still possible', async () => {
    // The reverse order would leave health data behind a sign-in that no longer
    // exists, with no way left to sign in and delete it.
    api.del.mockRejectedValue(new Error('Request failed (500)'))
    const auth = signedIn(passwordUser)
    await expect(auth.deleteAccount('pw')).rejects.toThrow('Request failed (500)')
    expect(deleteUser).not.toHaveBeenCalled()
  })

  it('reports that the data is already gone when only the sign-in removal failed', async () => {
    deleteUser.mockRejectedValue(
      Object.assign(new Error('offline'), { code: 'auth/network-request-failed' }),
    )
    const auth = signedIn(passwordUser)
    await expect(auth.deleteAccount('pw')).rejects.toMatchObject({ dataDeleted: true })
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


  it('hasResult says whether a completed check is on screen', async () => {
    api.post.mockResolvedValue({ data: [], unresolved: [] })
    const store = useInteractionsStore()
    expect(store.hasResult).toBe(false)
    await store.checkInteractions(['A', 'B'])
    expect(store.hasResult).toBe(true) // an all-clear is a result too
    store.clear()
    expect(store.hasResult).toBe(false)
  })

  it('sends a picked product by its id, and a drug by its name', async () => {
    // One brand can be several products, so the website sends the one the user picked.
    api.post.mockResolvedValue({ data: [] })
    const store = useInteractionsStore()
    await store.checkInteractions(['Warfarin', 'product:7'])
    expect(api.post).toHaveBeenCalledWith('/api/interactions/check', { drugs: ['Warfarin'], products: [7] })
  })

  it('keeps the same-ingredient, ambiguous and entry parts apart from the interactions', async () => {
    api.post.mockResolvedValue({
      data: [],
      sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Neozep'] }],
      ambiguous: [{ name: 'Excedrin', candidates: [] }],
      entries: [{ name: 'Biogesic', kind: 'product', productId: 1, ingredients: ['Acetaminophen'] }],
    })
    const store = useInteractionsStore()
    await store.checkInteractions(['product:1', 'product:2'])
    expect(store.interactions).toEqual([])
    expect(store.sameIngredient).toHaveLength(1)
    expect(store.ambiguous).toHaveLength(1)
    expect(store.entries).toHaveLength(1)
    store.clear()
    expect(store.sameIngredient).toEqual([])
    expect(store.ambiguous).toEqual([])
    expect(store.entries).toEqual([])
  })
})

describe('auth store — account tier', () => {
  it('hydrates the role from the API after a login', async () => {
    signInWithEmailAndPassword.mockResolvedValue({ user: { email: 'a@b.c' } })
    api.get.mockResolvedValue({ user: { uid: 'u1', email: 'a@b.c', role: 'pharmacist' } })
    const auth = useAuthStore()
    await auth.login({ email: 'a@b.c', password: 'pw' })
    expect(api.get).toHaveBeenCalledWith('/api/auth/me')
    expect(auth.role).toBe('pharmacist')
    expect(auth.isPharmacist).toBe(true)
  })

  it('a Google login lands as whatever tier the API reports', async () => {
    signInWithPopup.mockResolvedValue({ user: { email: 'g@b.c' } })
    api.get.mockResolvedValue({ user: { uid: 'u2', email: 'g@b.c', role: 'patient' } })
    const auth = useAuthStore()
    await auth.loginWithGoogle()
    expect(auth.role).toBe('patient')
    expect(auth.isPharmacist).toBe(false)
  })

  it('a failed profile call does not leave a pharmacist role behind', async () => {
    // The guard reads isPharmacist. If a network failure left a stale role, a
    // signed-out or downgraded account would keep reaching the pharmacist routes in
    // the UI until reload — the API would still refuse it, but the app would lie.
    signInWithEmailAndPassword.mockResolvedValue({ user: { email: 'a@b.c' } })
    api.get.mockRejectedValue(new Error('offline'))
    const auth = useAuthStore()
    await auth.login({ email: 'a@b.c', password: 'pw' })
    expect(auth.role).toBeNull()
    expect(auth.isPharmacist).toBe(false)
  })

  it('says when the profile could not be read, and stops saying it once it is', async () => {
    const auth = useAuthStore()
    auth.isAuthenticated = true
    api.get.mockRejectedValueOnce(new Error('down'))
    await auth.loadProfile()
    expect(auth.profileFailed).toBe(true)
    api.get.mockResolvedValueOnce({ success: true, user: { role: 'pharmacist' } })
    await auth.loadProfile()
    expect(auth.profileFailed).toBe(false)
    expect(auth.isPharmacist).toBe(true)
    api.get.mockRejectedValueOnce(new Error('down'))
    await auth.loadProfile()
    await auth.logout()
    expect(auth.profileFailed).toBe(false)
  })

  it('logging out clears the tier as well as the session', async () => {
    const auth = useAuthStore()
    auth.role = 'pharmacist'
    await auth.logout()
    expect(auth.role).toBeNull()
    expect(auth.isPharmacist).toBe(false)
  })
})

describe('pharmacist application', () => {
  it('submits an application and refreshes the tier from the server', async () => {
    api.post.mockResolvedValue({ success: true, status: 'pending' })
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'patient', pharmacistStatus: 'pending' } })
    const auth = useAuthStore()
    auth.isAuthenticated = true
    const status = await auth.applyForPharmacist({ fullName: 'A B', licenceNo: '123' })
    expect(api.post).toHaveBeenCalledWith('/api/me/pharmacist-application', {
      fullName: 'A B', licenceNo: '123', institution: undefined,
    })
    expect(status).toBe('pending')
    expect(auth.pharmacistStatus).toBe('pending')
    // Applying must never grant the tier client-side; only the server decides.
    expect(auth.isPharmacist).toBe(false)
  })

  it('a Google account is not offered the application form', async () => {
    // The API refuses the application too; this only decides what the dashboard shows,
    // so a Google user gets an explanation instead of a form that cannot work.
    const auth = useAuthStore()
    auth.user = { providerData: [{ providerId: 'google.com' }] }
    expect(auth.isPasswordAccount).toBe(false)
  })

  it('an email/password account is', async () => {
    const auth = useAuthStore()
    auth.user = { providerData: [{ providerId: 'password' }] }
    expect(auth.isPasswordAccount).toBe(true)
  })

  // The last account's rejection reason never shows for the next one, or after a failed call.
  it('forgets the rejection reason on sign-out and when the profile cannot be read', async () => {
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'patient', pharmacistStatus: 'rejected', decisionReason: 'Typo' } })
    const auth = useAuthStore()
    auth.isAuthenticated = true
    await auth.loadProfile()
    expect(auth.decisionReason).toBe('Typo')
    await auth.logout()
    expect(auth.decisionReason).toBeNull()
    auth.isAuthenticated = true
    await auth.loadProfile()
    expect(auth.decisionReason).toBe('Typo')
    api.get.mockRejectedValue(new Error('offline'))
    await auth.loadProfile()
    expect(auth.decisionReason).toBeNull()
  })

  it('reads the profession once approved, and forgets it on sign-out', async () => {
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'pharmacist', pharmacistStatus: 'approved', profession: 'nurse' } })
    const auth = useAuthStore()
    auth.isAuthenticated = true
    await auth.loadProfile()
    expect(auth.profession).toBe('nurse')
    await auth.logout()
    expect(auth.profession).toBeNull()
  })

  // Only decides whether the Brand page offers to send a photo; the API refuses anyone else.
  it('reads whether the account may send box photos, and forgets it on sign-out and when the profile cannot be read', async () => {
    const auth = useAuthStore()
    expect(auth.canSendPhotos).toBe(false)
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'pharmacist', canSendPhotos: true } })
    auth.isAuthenticated = true
    await auth.loadProfile()
    expect(auth.canSendPhotos).toBe(true)
    await auth.logout()
    expect(auth.canSendPhotos).toBe(false)
    auth.isAuthenticated = true
    await auth.loadProfile()
    api.get.mockRejectedValue(new Error('offline'))
    await auth.loadProfile()
    expect(auth.canSendPhotos).toBe(false)
    // An answer that does not say (an older API) is not a yes.
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'pharmacist' } })
    await auth.loadProfile()
    expect(auth.canSendPhotos).toBe(false)
  })

  it('forgets the photos waiting for review on sign-out and when the profile cannot be read', async () => {
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'patient' } })
    const auth = useAuthStore()
    auth.isAuthenticated = true
    auth.pendingPhotos = 3
    await auth.logout()
    expect(auth.pendingPhotos).toBe(0)
    auth.isAuthenticated = true
    auth.pendingPhotos = 3
    api.get.mockRejectedValue(new Error('offline'))
    await auth.loadProfile()
    expect(auth.pendingPhotos).toBe(0)
  })

  it('never applied reads as null, not pending', async () => {
    api.get.mockResolvedValue({ user: { uid: 'u1', role: 'patient', pharmacistStatus: null } })
    const auth = useAuthStore()
    auth.isAuthenticated = true
    await auth.loadProfile()
    expect(auth.pharmacistStatus).toBeNull()
  })
})

describe('medications store', () => {
  it('loads the shelf and the interactions among it', async () => {
    api.get.mockImplementation((path) => {
      if (path === '/api/me/medications') {
        return Promise.resolve({ data: [{ drug_id: 1, drug_name: 'Warfarin' }, { drug_id: 2, drug_name: 'Aspirin' }] })
      }
      return Promise.resolve({
        data: [{ drug_1: 'Warfarin', drug_2: 'Aspirin', severity: 'critical' }],
        unresolved: [],
        duplications: [],
      })
    })
    const store = useMedicationsStore()
    await store.load()
    expect(store.medications).toHaveLength(2)
    expect(store.interactions[0].severity).toBe('critical')
  })

  it('records the name a medicine was picked by beside the medicine itself', async () => {
    api.post.mockResolvedValue({ success: true })
    api.get.mockResolvedValue({ data: [] })
    const store = useMedicationsStore()
    await store.add('Acetaminophen', 'Panadol')
    expect(api.post).toHaveBeenCalledWith('/api/me/medications', { drug: 'Acetaminophen', label: 'Panadol' })
  })

  it('saves a product picked from search by its id, under the name it was picked by', async () => {
    api.post.mockResolvedValue({ success: true })
    api.get.mockResolvedValue({ data: [] })
    const store = useMedicationsStore()
    await store.add('product:7', 'Panadol')
    expect(api.post).toHaveBeenCalledWith('/api/me/medications', { product_id: 7, label: 'Panadol' })
  })

  it('removes a product through the products route, and a drug by its id', async () => {
    api.del.mockResolvedValue({ success: true })
    api.get.mockResolvedValue({ data: [] })
    const store = useMedicationsStore()
    await store.remove({ kind: 'product', product_id: 7, drug_id: null })
    expect(api.del).toHaveBeenLastCalledWith('/api/me/medications/products/7')
    await store.remove({ kind: 'drug', drug_id: 3, product_id: null })
    expect(api.del).toHaveBeenLastCalledWith('/api/me/medications/3')
  })

  // A combination name (Co-amoxiclav) is saved by its name, under that name, and removed by it.
  it('saves a combination name by its name, and removes it through its own route', async () => {
    api.post.mockResolvedValue({ success: true })
    api.del.mockResolvedValue({ success: true })
    api.get.mockResolvedValue({ data: [] })
    const store = useMedicationsStore()
    await store.add('combination:Co-amoxiclav', 'Co-amoxiclav')
    expect(api.post).toHaveBeenCalledWith('/api/me/medications', { drug: 'Co-amoxiclav', label: 'Co-amoxiclav' })
    await store.remove({ kind: 'combination', name: 'Co-amoxiclav', drug_id: null, product_id: null })
    expect(api.del).toHaveBeenLastCalledWith('/api/me/medications/combinations/Co-amoxiclav')
  })

  it('keeps the same-ingredient finding and the entries from the shelf check', async () => {
    api.get.mockImplementation((path) => Promise.resolve(path === '/api/me/medications'
      ? { data: [{ kind: 'product', product_id: 1, brand: 'Biogesic' }, { kind: 'product', product_id: 2, brand: 'Panadol' }] }
      : {
        data: [],
        sameIngredient: [{ drug: 'Acetaminophen', entries: ['Biogesic', 'Panadol'] }],
        entries: [{ name: 'Biogesic', kind: 'product', productId: 1, ingredients: ['Acetaminophen'] }],
      }))
    const store = useMedicationsStore()
    await store.load()
    expect(store.sameIngredient).toHaveLength(1)
    expect(store.entries).toHaveLength(1)
    store.clear()
    expect(store.sameIngredient).toEqual([])
    expect(store.entries).toEqual([])
  })

  it('returns the message when a medicine is not in the reference data', async () => {
    // Not a crash and not silence: the form shows this inline. "Not in the reference
    // data" is an ordinary answer, and it must never read as reassurance.
    api.post.mockRejectedValue(Object.assign(new Error('"Notadrug" is not in the reference data, so it was not added.'), { status: 404, kind: 'not-found' }))
    const store = useMedicationsStore()
    const msg = await store.add('Notadrug')
    expect(msg).toMatch(/not in the reference data/i)
    expect(msg).not.toMatch(/safe|compatible/i)
  })

  it('keeps unresolved names off the all-clear path', async () => {
    api.get.mockImplementation((path) =>
      path === '/api/me/medications'
        ? Promise.resolve({ data: [{ drug_id: 1, drug_name: 'Warfarin' }] })
        : Promise.resolve({ data: [], unresolved: ['Mystery'], duplications: [] }),
    )
    const store = useMedicationsStore()
    await store.load()
    expect(store.interactions).toEqual([])
    expect(store.unresolved).toEqual(['Mystery'])
  })

  it('clear() drops every part of the last result', async () => {
    const store = useMedicationsStore()
    store.medications = [{ drug_id: 1 }]
    store.interactions = [{ severity: 'critical' }]
    store.unresolved = ['x']
    store.duplications = [{ atc_code: 'C10AA' }]
    store.clear()
    expect(store.medications).toEqual([])
    expect(store.interactions).toEqual([])
    expect(store.unresolved).toEqual([])
    expect(store.duplications).toEqual([])
  })

  it('updates the findings before the list, so a new list never sits beside old findings', async () => {
    // List first would render the new shelf beside the previous shelf's findings for one
    // request; with one medicine before, that is a dimmed "No interaction recorded" — a
    // false all-clear on the one surface a non-clinician reads.
    api.get.mockImplementation((path) => Promise.resolve(path === '/api/me/medications'
      ? { data: [{ drug_id: 1, drug_name: 'Warfarin' }, { drug_id: 2, drug_name: 'Aspirin' }] }
      : { data: [{ drug_1: 'Warfarin', drug_2: 'Aspirin', severity: 'critical' }] }))
    const store = useMedicationsStore()
    const seen = []
    watch(() => store.medications, (m) => seen.push([m.length, store.interactions.length]), { flush: 'sync' })
    await store.load()
    expect(seen).toEqual([[2, 1]])
  })
})
