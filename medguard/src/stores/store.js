import { defineStore } from 'pinia'
import { ref } from 'vue'
import { signInWithEmailAndPassword, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth'
import { auth, googleProvider } from '@/util/firebase'
import { api } from '@/util/api'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const isAuthenticated = ref(false)

  function setSession(u) {
    user.value = u
    isAuthenticated.value = !!u
  }

  // Called once at startup (main.js). Resolves after Firebase reports the initial
  // auth state so the router guard sees a hydrated session before the app mounts.
  function init() {
    return new Promise((resolve) => {
      onAuthStateChanged(auth, (u) => {
        setSession(u)
        resolve()
      })
    })
  }

  async function login({ email, password }) {
    const cred = await signInWithEmailAndPassword(auth, email, password)
    setSession(cred.user)
    return cred.user
  }

  // Google sign-in. The API verifies whatever Firebase ID token arrives and does not
  // care which provider minted it, so nothing changes server-side.
  async function loginWithGoogle() {
    const cred = await signInWithPopup(auth, googleProvider)
    setSession(cred.user)
    return cred.user
  }

  async function logout() {
    await signOut(auth)
    setSession(null)
  }

  return { user, isAuthenticated, init, login, loginWithGoogle, logout }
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
  const loading = ref(false)
  const error = ref(null)

  // Drug search/browse for the selector lives in useDrugSearch (per-instance so
  // several slot dropdowns don't share results); this store owns the check itself.

  // Interactions among the supplied drug names, each already tagged with a
  // fixed-lookup severity by the backend. Pairs with no interaction aren't
  // returned (the UI treats their absence as compatible).
  async function checkInteractions(drugNames) {
    if (!drugNames || !drugNames.length) {
      interactions.value = []
      unresolved.value = []
      duplications.value = []
      return []
    }
    loading.value = true
    error.value = null
    try {
      const res = await api.post('/api/interactions/check', { drugs: drugNames })
      interactions.value = res.data
      unresolved.value = res.unresolved || []
      duplications.value = res.duplications || []
      return res.data
    } catch (e) {
      error.value = e.message
      throw e
    } finally {
      loading.value = false
    }
  }

  // Reset the last check — the store owns its state, so views ask for a clear
  // rather than mutating `interactions` directly.
  function clear() {
    interactions.value = []
    unresolved.value = []
    duplications.value = []
    error.value = null
  }

  return { interactions, unresolved, duplications, loading, error, checkInteractions, clear }
})
