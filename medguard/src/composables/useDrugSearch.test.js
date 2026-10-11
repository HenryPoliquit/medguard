import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import { useDrugSearch } from './useDrugSearch'

beforeEach(() => vi.clearAllMocks())

// The row -> suggestion mapping is the only logic here worth pinning: it decides
// which name the pharmacist reads in the dropdown while keeping `value` on the
// canonical name the interactions table is keyed on. Getting that backwards would
// send a brand name to an endpoint that only knows canonical names.
describe('suggestion shape', () => {
  const load = async (rows) => {
    api.get.mockResolvedValue({ data: rows })
    const search = useDrugSearch()
    await search.loadInitial()
    return search.items.value
  }

  it('lists the generic first, and keeps the brand it was found by for once it is picked', async () => {
    const [item] = await load([
      { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_brand: 'Panadol' },
    ])
    // The list row leads with the generic and demotes the brand to the subtitle...
    expect(item.heading).toBe('Acetaminophen')
    expect(item.subtitle).toBe('Brand: Panadol')
    // ...and the field, once it is picked, shows the name the user typed.
    expect(item.title).toBe('Panadol')
    expect(item.value).toBe('Acetaminophen')
  })

  it('keeps the alias the user typed as the title', async () => {
    const [item] = await load([
      { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_alias: 'Paracetamol' },
    ])
    expect(item.title).toBe('Paracetamol')
    expect(item.heading).toBe('Paracetamol')
    expect(item.value).toBe('Acetaminophen')
    expect(item.subtitle).toBe('acetaminophen')
  })

  it('falls back to the drug name when no brand matched', async () => {
    const [item] = await load([
      { drug_name: 'Warfarin', generic_name: 'warfarin', matched_brand: null },
    ])
    expect(item.title).toBe('Warfarin')
    expect(item.heading).toBe('Warfarin')
    expect(item.value).toBe('Warfarin')
    // Subtitle would only repeat the title, so it's dropped.
    expect(item.subtitle).toBeNull()
  })

  it('drops the subtitle case-insensitively', async () => {
    const [item] = await load([{ drug_name: 'Ibuprofen', generic_name: 'IBUPROFEN' }])
    expect(item.subtitle).toBeNull()
  })

  it('still names the brand when no generic is recorded', async () => {
    const [item] = await load([
      { drug_name: 'Abacavir', generic_name: null, matched_brand: 'Ziagen' },
    ])
    expect(item.heading).toBe('Abacavir')
    expect(item.title).toBe('Ziagen')
    expect(item.subtitle).toBe('Brand: Ziagen')
  })

  it('keeps a medicine found through its generic under that name', async () => {
    // "Aspirin" finds the row DDInter files as "Acetylsalicylic acid" through RxNorm's
    // generic. Once picked it must stay "Aspirin", or the answer renames what was typed.
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({
        data: [
          { drug_name: 'Acetylsalicylic acid', generic_name: 'aspirin' },
          { drug_name: 'Aspirin and dipyridamole', generic_name: 'aspirin / dipyridamole' },
        ],
      })
      const search = useDrugSearch()
      search.onSearch('Aspir')
      await vi.advanceTimersByTimeAsync(200)
      const [viaGeneric, viaName] = search.items.value
      expect(viaGeneric.heading).toBe('Acetylsalicylic acid')
      expect(viaGeneric.title).toBe('Aspirin')
      expect(viaGeneric.value).toBe('Acetylsalicylic acid')
      // The reference name itself matched, so it is the name it was found by.
      expect(viaName.title).toBe('Aspirin and dipyridamole')
    } finally {
      vi.useRealTimers()
    }
  })

  it('names a picked value by what it was found as, and nothing for one it never listed', async () => {
    api.get.mockResolvedValue({
      data: [{ drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_brand: 'Panadol' }],
    })
    const search = useDrugSearch()
    await search.loadInitial()
    expect(search.labelFor('Acetaminophen')).toBe('Panadol')
    expect(search.labelFor('Warfarin')).toBeNull()
  })
})

describe('search behaviour', () => {
  it('clears items and issues no request for an empty query', async () => {
    const search = useDrugSearch()
    search.onSearch('   ')
    expect(api.get).not.toHaveBeenCalled()
    expect(search.items.value).toEqual([])
  })

  it('hits the endpoint it was configured with', async () => {
    api.get.mockResolvedValue({ data: [] })
    const search = useDrugSearch({ endpoint: '/api/public/drugs', initialLimit: 20 })
    await search.loadInitial()
    expect(api.get).toHaveBeenCalledWith('/api/public/drugs?limit=20')
  })

  it('leaves items empty when the request fails', async () => {
    api.get.mockRejectedValue(new Error('offline'))
    const search = useDrugSearch()
    await search.loadInitial()
    expect(search.items.value).toEqual([])
    expect(search.loading.value).toBe(false)
  })
})
