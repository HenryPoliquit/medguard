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
  const drugs = ref([]) // drug names for the candidate selector
  const loading = ref(false)
  const error = ref(null)

  // Server-side search by name / generic / brand (the backend resolves all three).
  // Results are canonical drug names, so selecting a brand match yields the
  // canonical name the interactions table and regimen are keyed on.
  async function searchDrugs(q) {
    if (!q || !q.trim()) {
      drugs.value = []
      return []
    }
    const { data } = await api.get(`/api/drugs?q=${encodeURIComponent(q.trim())}&limit=25`)
    drugs.value = data.map((d) => d.drug_name)
    return drugs.value
  }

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

  return { interactions, drugs, loading, error, searchDrugs, checkInteractions }
})

export const usePatientStore = defineStore('patient', () => {
  const patient = ref(null)
  const loading = ref(false)
  const error = ref(null)

  // The REST API already returns the camelCase, date-formatted shape the UI
  // renders (see medguard-api patients route), so no client-side reshaping.
  async function fetchPatientByCode(code) {
    loading.value = true
    error.value = null
    try {
      const { data } = await api.get(`/api/patients/${encodeURIComponent(code)}`)
      patient.value = data
      return patient.value
    } catch (e) {
      error.value = e.message
      patient.value = null
      throw e
    } finally {
      loading.value = false
    }
  }

  function clearPatient() {
    patient.value = null
  }

  // Persists a new medication, then refreshes the ledger from the server.
  async function addMedication({ drug, dosage, frequency, prescriber }) {
    if (!patient.value) return
    await api.post(`/api/patients/${encodeURIComponent(patient.value.code)}/medications`, {
      drug,
      dosage,
      frequency,
      prescriber,
    })
    await fetchPatientByCode(patient.value.code)
  }

  return { patient, loading, error, fetchPatientByCode, clearPatient, addMedication }
})
