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
  // The account tier, from GET /api/auth/me. Deliberately NOT read from a Firebase
  // custom claim: the API decides the tier from the account row, and a claim would be
  // a second copy that can disagree with what the server actually enforces. Null
  // until the profile call resolves, so guards must treat null as "not a pharmacist".
  const role = ref(null)
  // null = never applied, 'pending' = waiting on a human, 'approved' = tier granted.
  const pharmacistStatus = ref(null)
  const isPharmacist = computed(() => role.value === 'pharmacist')
  // The site administrator, and the applications waiting for them, from /api/auth/me. Only
  // decides what the website offers; the API refuses the admin routes to anyone else.
  // The administrator's reason, when an application was not approved.
  const decisionReason = ref(null)
  // doctor, nurse or pharmacist, once approved; null for access by work-email domain.
  const profession = ref(null)
  const isAdmin = ref(false)
  // The profile could not be read, so the account is shown as the lesser tier for now. Said on
  // every page (App.vue), or a professional would find their tools gone with no reason given.
  const profileFailed = ref(false)
  const pendingApplications = ref(0)
  // Box photos waiting for the administrator: the admin pages set it as they read the list, since
  // /api/auth/me does not carry it. Shown beside Box photos in the admin panel.
  const pendingPhotos = ref(0)
  // May send a box photo for review (an approved professional with a licence number). Only decides
  // whether the Brand page offers it; the API refuses anyone else.
  const canSendPhotos = ref(false)
  // The pharmacist tier requires an email/password account; Google sign-in is the
  // general-public route. Read from Firebase rather than the API because the client
  // already has it, and it only decides what the dashboard offers — the API enforces.
  const isPasswordAccount = computed(
    () => user.value?.providerData?.some((p) => p.providerId === 'password') ?? false,
  )

  function setSession(u) {
    // A session that ends or changes hands takes its medicine list and its last check with it:
    // on a shared counter tab the next person would read them (logout, account deletion, an
    // expiry or a sign-out in another tab all arrive here).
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

  // Ask the API who this token belongs to. The tier gates routes, so a failure here
  // must not leave a stale pharmacist role behind — it falls back to null, which
  // every guard treats as the lesser tier.
  async function loadProfile() {
    // Keyed on the store's own session, not auth.currentUser: setSession() has
    // already run by every call site, and depending on the Firebase singleton here
    // made the tier unresolvable without a live SDK. api.js still takes the token
    // from Firebase, and a request with no token comes back 401 and lands in the
    // catch below.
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

  // Called once at startup (main.js). Resolves after Firebase reports the initial
  // auth state AND the tier is known, so the router guard sees a fully hydrated
  // session before the app mounts rather than bouncing a pharmacist to the dashboard.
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

  // Google sign-in. The API verifies whatever Firebase ID token arrives and does not
  // care which provider minted it, so nothing changes server-side.
  async function loginWithGoogle() {
    const cred = await signInWithPopup(auth, googleProvider)
    setSession(cred.user)
    await loadProfile()
    return cred.user
  }

  // Apply for the pharmacist tier. This can only ever produce a PENDING application —
  // approval is a human checking the PRC licence number, and no client call can grant
  // it. Reloads the profile so the UI reflects the new status.
  async function applyForPharmacist({ fullName, licenceNo, institution, profession }) {
    const res = await api.post('/api/me/pharmacist-application', { fullName, licenceNo, institution, profession })
    await loadProfile()
    return res.status
  }

  async function logout() {
    await signOut(auth)
    setSession(null)
  }

  // Erase the account: the API's rows (the medicine list cascades), then the Firebase
  // sign-in, so the email does not survive and the next sign-in cannot quietly re-create
  // an empty account. Identity is confirmed BEFORE either, because Firebase refuses
  // deleteUser without a recent sign-in, and asking first means a cancelled popup or a
  // wrong password erases nothing. The rows go first because the reverse failure is the
  // bad one: a sign-in left behind can be deleted on a retry, health data left behind a
  // deleted sign-in cannot. `password` is unused for a Google account, which confirms in
  // a popup instead.
  async function deleteAccount(password) {
    const u = user.value
    if (isPasswordAccount.value) {
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password))
    } else {
      await reauthenticateWithPopup(u, googleProvider)
    }
    await api.del('/api/me')
    try {
      await deleteUser(u) // also signs out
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
  const interactions = ref([]) // result of the last check
  // Names the backend could not resolve to a drug. Held separately because an
  // empty `interactions` only means "no interaction found" when this is empty too —
  // otherwise part of the input was never looked up, and showing an all-clear
  // would turn a typo into false reassurance.
  const unresolved = ref([])
  // Drugs in the set that share an ATC class. A separate kind of finding from an
  // interaction: no severity attaches to it, so it is never mixed into `interactions`.
  const duplications = ref([])
  // Pairs the source could not have carried at all — DDInter holds nothing for the drugs,
  // in its files or on its website. Held apart from `interactions` like `unresolved`,
  // because it is the absence of a lookup rather than the result of one.
  const unpublished = ref([])
  // One drug reached through two of the entered medicines: a classification, never a
  // severity. Names that match several products, which were not looked up either. And
  // what was entered, as resolved, which says what each product contains.
  const sameIngredient = ref([])
  const ambiguous = ref([])
  const entries = ref([])
  // A check has completed since the last clear, so its rows are on screen. A re-check keeps
  // them there, dimmed, instead of swapping in a spinner.
  const hasResult = ref(false)
  const loading = ref(false)
  const error = ref(null)
  // The whole error, so a page can word the failure by its kind (util/states.js).
  const failure = ref(null)

  // Drug search/browse for the selector lives in useDrugSearch (per-instance so
  // several slot dropdowns don't share results); this store owns the check itself.

  // Interactions among the chosen medicines (drug names, and `product:<id>` for a product
  // picked from the list), each already tagged with a fixed-lookup severity by the
  // backend. Pairs with no interaction aren't returned (the UI treats their absence as
  // compatible).
  // Raised by clear(), so an answer asked for before it (before a sign-out) is dropped.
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

  // Reset the last check — the store owns its state, so views ask for a clear
  // rather than mutating `interactions` directly.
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

// The signed-in patient's own medicine shelf, and what those medicines do to each
// other. Everything is scoped server-side to the authenticated account — no route
// here takes a patient id — so there is nothing for this store to pass or leak.
export const useMedicationsStore = defineStore('medications', () => {
  const medications = ref([])
  const interactions = ref([])
  // Same discipline as the pharmacist checker: an empty `interactions` only means
  // "nothing found" when `unresolved` is empty too. A shelf cannot normally hold an
  // unresolvable drug (the API refuses to store one), but the field is carried
  // anyway so this surface can never quietly become the one that drops it.
  const unresolved = ref([])
  const duplications = ref([])
  // Same reasoning again: a pair in an unpublished ATC category was never looked up,
  // and on the one surface a non-clinician reads, that must not render as an all-clear.
  const unpublished = ref([])
  // The product parts, as on the pharmacist checker: one ingredient through two of the
  // shelf's medicines (which matters most to someone choosing their own), and what each
  // product contains. A shelf saves products by id, so it is never ambiguous; the field is
  // carried anyway, so this surface cannot be the one that drops it.
  const sameIngredient = ref([])
  const ambiguous = ref([])
  const entries = ref([])
  const loading = ref(false)
  const error = ref(null)

  // Raised by clear(), so an answer asked for before it (before a sign-out) is dropped.
  let generation = 0

  async function load() {
    const mine = generation
    loading.value = true
    error.value = null
    try {
      const res = await api.get('/api/me/medications')
      if (mine !== generation) return []
      const next = res.data || []
      // Findings first, then the list: the other order shows the new list beside the old
      // list's findings for the length of one request.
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

  // Returns the error message rather than throwing, because "that medicine is not in
  // the reference data" is an ordinary answer the form shows inline, not a failure.
  // `value` is what was picked: a drug name, product:<id> for a product, which is saved
  // by its id, or combination:<name> for a combination name, saved by its name. `label` is the
  // name it was picked by (Panadol), the shelf's headline.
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

  // A shelf row: a product and a combination name go by their own routes, a drug by its id.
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
