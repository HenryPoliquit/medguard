import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'

// Mock the Firebase client + auth SDK and the REST api wrapper before importing stores.
vi.mock('@/util/firebase', () => ({ auth: {} }))
vi.mock('firebase/auth', () => ({
  signInWithEmailAndPassword: vi.fn(),
  signOut: vi.fn().mockResolvedValue(undefined),
  onAuthStateChanged: vi.fn(),
}))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

import { signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { api } from '@/util/api'
import { useAuthStore, useInteractionsStore, usePatientStore } from './store'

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

  it('clears session on logout', async () => {
    const auth = useAuthStore()
    auth.isAuthenticated = true
    await auth.logout()
    expect(auth.isAuthenticated).toBe(false)
    expect(signOut).toHaveBeenCalled()
  })
})

describe('interactions store', () => {
  it('searchDrugs maps result rows to names', async () => {
    api.get.mockResolvedValue({ data: [{ drug_name: 'Abacavir', generic_name: 'abacavir' }] })
    const store = useInteractionsStore()
    const names = await store.searchDrugs('ziagen')
    expect(names).toEqual(['Abacavir'])
    expect(api.get).toHaveBeenCalledWith('/api/drugs?q=ziagen&limit=25')
  })

  it('searchDrugs short-circuits on empty query', async () => {
    const store = useInteractionsStore()
    expect(await store.searchDrugs('  ')).toEqual([])
    expect(api.get).not.toHaveBeenCalled()
  })

  it('checkInteractions stores returned rows', async () => {
    api.post.mockResolvedValue({ data: [{ drug_1: 'A', drug_2: 'B', severity: 'critical' }] })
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
})

describe('patient store', () => {
  it('stores the patient returned by the API', async () => {
    api.get.mockResolvedValue({
      data: {
        code: 'JDC2003', name: 'Juan', age: 21, sex: 'Male', dateOfBirth: 'July 21, 2003',
        address: 'x', contactNumber: '09', nationalId: 'PHL',
        medications: [{ name: 'Warfarin', dosage: '5mg', frequency: 'od', startDate: '11-02-2024', endDate: null, prescriber: 'Dr. Santos' }],
      },
    })
    const store = usePatientStore()
    await store.fetchPatientByCode('JDC2003')
    expect(store.patient.name).toBe('Juan')
    expect(store.patient.contactNumber).toBe('09')
    expect(store.patient.medications[0].name).toBe('Warfarin')
    expect(store.patient.medications[0].endDate).toBe(null)
  })

  it('clears patient and throws when not found', async () => {
    api.get.mockRejectedValue(new Error('Patient not found'))
    const store = usePatientStore()
    await expect(store.fetchPatientByCode('NOPE')).rejects.toThrow('Patient not found')
    expect(store.patient).toBe(null)
  })

  it('addMedication posts to the ledger then refetches the patient', async () => {
    api.get.mockResolvedValue({ data: { code: 'JDC2003', name: 'Juan', medications: [] } })
    api.post.mockResolvedValue({ data: [] })
    const store = usePatientStore()
    await store.fetchPatientByCode('JDC2003')
    api.get.mockClear()
    await store.addMedication({ drug: 'Warfarin', dosage: '5mg' })
    expect(api.post).toHaveBeenCalledWith('/api/patients/JDC2003/medications', {
      drug: 'Warfarin', dosage: '5mg', frequency: undefined, prescriber: undefined,
    })
    expect(api.get).toHaveBeenCalledWith('/api/patients/JDC2003') // refetched after write
  })

  it('addMedication is a no-op when no patient is loaded', async () => {
    const store = usePatientStore()
    await store.addMedication({ drug: 'Warfarin', dosage: '5mg' })
    expect(api.post).not.toHaveBeenCalled()
  })
})
