import { defineStore } from 'pinia'
import { ref } from 'vue'
import { signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'firebase/auth'
import { auth } from '@/util/firebase'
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

  async function logout() {
    await signOut(auth)
    setSession(null)
  }

  return { user, isAuthenticated, init, login, logout }
})

export const useInteractionsStore = defineStore('interactions', () => {
  const interactions = ref([]) // result of the last check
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
      return []
    }
    loading.value = true
    error.value = null
    try {
      const { data } = await api.post('/api/interactions/check', { drugs: drugNames })
      interactions.value = data
      return data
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
    error.value = null
  }

  return { interactions, loading, error, checkInteractions, clear }
})
