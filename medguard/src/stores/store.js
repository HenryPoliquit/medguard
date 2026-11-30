import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  signInWithEmailAndPassword, signInWithPopup, signOut, onAuthStateChanged,
  EmailAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, deleteUser,
} from 'firebase/auth'
import { auth, googleProvider } from '@/util/firebase'
import { failureWords } from '@/util/states'
import { api } from '@/util/api'
import { combinationNameOf, productIdOf, splitSelection } from '@/util/selection'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const isAuthenticated = ref(false)
  // From /api/auth/me, never a Firebase claim that could disagree with what the API enforces. Null
  // until loaded: not a pharmacist.
  const role = ref(null)
  const pharmacistStatus = ref(null)
  const isPharmacist = computed(() => role.value === 'pharmacist')
  // Only decides what the website offers; the API refuses the admin routes to anyone else.
  const decisionReason = ref(null)
  const profession = ref(null)
  const isAdmin = ref(false)
  // Said on every page, or a professional would find their tools gone with no reason.
  const profileFailed = ref(false)
  const pendingApplications = ref(0)
  // /api/auth/me does not carry it, so the admin pages set it.
  const pendingPhotos = ref(0)
  const canSendPhotos = ref(false)
  // Only decides what the dashboard offers; the API enforces.
  const isPasswordAccount = computed(
    () => user.value?.providerData?.some((p) => p.providerId === 'password') ?? false,
  )

  function setSession(u) {
    // A session ending or changing hands clears the list and last check, or the next person on a
    // shared tab reads them.
    if ((user.value?.uid ?? null) !== (u?.uid ?? null)) {
      useMedicationsStore().clear()
      useInteractionsStore().clear()
    }
    user.value = u
    isAuthenticated.value = !!u
    if (!u) {
      role.value = null
      pharmacistStatus.value = null
      isAdmin.value = false
      pendingApplications.value = 0
      pendingPhotos.value = 0
      canSendPhotos.value = false
      decisionReason.value = null
      profession.value = null
      profileFailed.value = false
    }
  }

  // A failure falls back to null, the lesser tier, never a stale pharmacist role.
  async function loadProfile() {
    // The store's own session, not auth.currentUser, so the tier resolves without a live SDK.
    if (!isAuthenticated.value) {
      role.value = null
      pharmacistStatus.value = null
      isAdmin.value = false
      pendingApplications.value = 0
      pendingPhotos.value = 0
      canSendPhotos.value = false
      decisionReason.value = null
      profession.value = null
      profileFailed.value = false
      return null
    }
    try {
      const res = await api.get('/api/auth/me')
      role.value = res.user?.role || null
      pharmacistStatus.value = res.user?.pharmacistStatus || null
      decisionReason.value = res.user?.decisionReason ?? null
      profession.value = res.user?.profession ?? null
      isAdmin.value = res.user?.isAdmin === true
      pendingApplications.value = res.user?.pendingApplications ?? 0
      canSendPhotos.value = res.user?.canSendPhotos === true
      profileFailed.value = false
      return res.user
    } catch {
      role.value = null
      pharmacistStatus.value = null
      isAdmin.value = false
      pendingApplications.value = 0
      pendingPhotos.value = 0
      canSendPhotos.value = false
      decisionReason.value = null
      profession.value = null
      profileFailed.value = true
      return null
    }
  }

  // Resolves once Firebase reports the initial state AND the tier is known, so the guard sees a
  // hydrated session.
  function init() {
    return new Promise((resolve) => {
      // Firebase ignores a promise its callback returns, so the app mounts whatever the profile does.
      onAuthStateChanged(auth, (u) => {
        setSession(u)
        Promise.resolve(u && loadProfile())
          .catch((err) => console.error('The account could not be read', err))
          .finally(resolve)
      })
    })
  }

  async function login({ email, password }) {
    const cred = await signInWithEmailAndPassword(auth, email, password)
    setSession(cred.user)
    await loadProfile()
    return cred.user
  }

  async function loginWithGoogle() {
    const cred = await signInWithPopup(auth, googleProvider)
    setSession(cred.user)
    await loadProfile()
    return cred.user
  }

  // Only ever produces a PENDING application.
  async function applyForPharmacist({ fullName, licenceNo, institution, profession }) {
    const res = await api.post('/api/me/pharmacist-application', { fullName, licenceNo, institution, profession })
    await loadProfile()
    return res.status
  }

  async function logout() {
    await signOut(auth)
    setSession(null)
  }

  // Identity is confirmed first, so a cancelled popup erases nothing; rows before the sign-in,
  // since orphaned health data could not be deleted later.
  async function deleteAccount(password) {
    const u = user.value
    if (isPasswordAccount.value) {
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password))
    } else {
      await reauthenticateWithPopup(u, googleProvider)
    }
    await api.del('/api/me')
    try {
      await deleteUser(u)
    } catch (e) {
      e.dataDeleted = true
      throw e
    }
    setSession(null)
  }

  return {
    user, isAuthenticated, role, pharmacistStatus, isPharmacist, isPasswordAccount, isAdmin, profileFailed, pendingApplications, pendingPhotos, canSendPhotos, decisionReason, profession,
    init, loadProfile, applyForPharmacist, login, loginWithGoogle, logout, deleteAccount,
  }
})

export const useInteractionsStore = defineStore('interactions', () => {
  const interactions = ref([])
  // An empty `interactions` means no interaction only when this is empty too.
  const unresolved = ref([])
  // No severity attaches, so it is never mixed into `interactions`.
  const duplications = ref([])
  // The absence of a lookup, not the result of one.
  const unpublished = ref([])
  const sameIngredient = ref([])
  const ambiguous = ref([])
  const entries = ref([])
  // A re-check keeps the rows, dimmed, instead of a spinner.
  const hasResult = ref(false)
  const loading = ref(false)
  const error = ref(null)
  const failure = ref(null)


  // Raised by clear(), so an answer asked for before a sign-out is dropped.
  let generation = 0

  async function checkInteractions(values) {
    if (!values || !values.length) {
      clear()
      return []
    }
    const mine = generation
    loading.value = true
    error.value = null
    failure.value = null
    try {
      const { drugs, products } = splitSelection(values)
      const res = await api.post('/api/interactions/check', products.length ? { drugs, products } : { drugs })
      if (mine !== generation) return []
      interactions.value = res.data
      unresolved.value = res.unresolved || []
      duplications.value = res.duplications || []
      unpublished.value = res.unpublished || []
      sameIngredient.value = res.sameIngredient || []
      ambiguous.value = res.ambiguous || []
      entries.value = res.entries || []
      hasResult.value = true
      return res.data
    } catch (e) {
      if (mine !== generation) return []
      error.value = e.message
      failure.value = e
      throw e
    } finally {
      if (mine === generation) loading.value = false
    }
  }

  function clear() {
    generation++
    loading.value = false
    interactions.value = []
    unresolved.value = []
    duplications.value = []
    unpublished.value = []
    sameIngredient.value = []
    ambiguous.value = []
    entries.value = []
    hasResult.value = false
    error.value = null
    failure.value = null
  }

  return {
    interactions, unresolved, duplications, unpublished, sameIngredient, ambiguous, entries,
    hasResult, loading, error, failure, checkInteractions, clear,
  }
})

// Scoped server-side to the account; no route here takes a patient id.
export const useMedicationsStore = defineStore('medications', () => {
  const medications = ref([])
  const interactions = ref([])
  // Carried even though the API refuses to store an unresolvable drug, so this surface never drops
  // it.
  const unresolved = ref([])
  const duplications = ref([])
  const unpublished = ref([])
  const sameIngredient = ref([])
  const ambiguous = ref([])
  const entries = ref([])
  const loading = ref(false)
  const error = ref(null)

  let generation = 0

  async function load() {
    const mine = generation
    loading.value = true
    error.value = null
    try {
      const res = await api.get('/api/me/medications')
      if (mine !== generation) return []
      const next = res.data || []
      // Findings first: the other order shows the new list beside the old findings.
      if (!(await check(mine))) return []
      medications.value = next
      return medications.value
    } catch (e) {
      if (mine !== generation) return []
      error.value = e.message
      throw e
    } finally {
      if (mine === generation) loading.value = false
    }
  }

  async function check(mine) {
    const res = await api.get('/api/me/medications/check')
    if (mine !== generation) return false
    interactions.value = res.data || []
    unresolved.value = res.unresolved || []
    duplications.value = res.duplications || []
    unpublished.value = res.unpublished || []
    sameIngredient.value = res.sameIngredient || []
    ambiguous.value = res.ambiguous || []
    entries.value = res.entries || []
    return true
  }

  // Returns the message: not in the reference data is an answer the form shows, not a failure.
  async function add(value, label) {
    error.value = null
    const productId = productIdOf(value)
    try {
      await api.post('/api/me/medications', {
        ...(productId === null ? { drug: combinationNameOf(value) ?? value } : { product_id: productId }),
        ...(label ? { label } : {}),
      })
      await load()
      return null
    } catch (e) {
      error.value = e.message
      return failureWords(e)
    }
  }

  async function remove(m) {
    error.value = null
    try {
      await api.del(m.kind === 'product'
        ? `/api/me/medications/products/${m.product_id}`
        : m.kind === 'combination'
          ? `/api/me/medications/combinations/${encodeURIComponent(m.name)}`
          : `/api/me/medications/${m.drug_id}`)
      await load()
    } catch (e) {
      error.value = e.message
      throw e
    }
  }

  function clear() {
    generation++
    loading.value = false
    medications.value = []
    interactions.value = []
    unresolved.value = []
    duplications.value = []
    unpublished.value = []
    sameIngredient.value = []
    ambiguous.value = []
    entries.value = []
    error.value = null
  }

  return {
    medications, interactions, unresolved, duplications, unpublished, sameIngredient, ambiguous, entries,
    loading, error, load, add, remove, clear,
  }
})
