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
      { kind: 'product', product_id: 7, brand: 'Panadol', country_codes: ['SG'], ingredients: ['Acetaminophen'] },
    ])
    // The list row leads with the generic and demotes the brand to the subtitle...
    expect(item.heading).toBe('Acetaminophen')
    expect(item.subtitle).toBe('Brand: Panadol')
    // ...and the field, once it is picked, shows the name the user typed, with the
    // ingredient beneath. The value is the product: one brand can be several.
    expect(item.title).toBe('Panadol')
    expect(item.detail).toBe('Acetaminophen')
    expect(item.value).toBe('product:7')
  })

  it('heads a combination with its brand, and lists what it contains', async () => {
    const [item] = await load([{
      kind: 'product', product_id: 9, brand: 'Neozep', country_codes: ['SG'],
      ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'],
    }])
    expect(item.heading).toBe('Neozep')
    expect(item.title).toBe('Neozep')
    expect(item.subtitle).toBe('Acetaminophen + Chlorpheniramine + Phenylephrine')
    expect(item.detail).toBe('Acetaminophen + Chlorpheniramine + Phenylephrine')
    expect(item.value).toBe('product:9')
  })

  it('keeps the alias the user typed as the title', async () => {
    const [item] = await load([
      { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_alias: 'Paracetamol' },
    ])
    expect(item.title).toBe('Paracetamol')
    expect(item.heading).toBe('Paracetamol')
    expect(item.value).toBe('Acetaminophen')
    expect(item.subtitle).toBe('acetaminophen')
    // Picked by another name, so the reference name shows beneath it.
    expect(item.detail).toBe('Acetaminophen')
  })

  it('falls back to the drug name when no brand matched', async () => {
    const [item] = await load([
      { drug_name: 'Warfarin', generic_name: 'warfarin', matched_brand: null },
    ])
    expect(item.title).toBe('Warfarin')
    expect(item.heading).toBe('Warfarin')
    expect(item.value).toBe('Warfarin')
    // Subtitle would only repeat the title, so it's dropped, and so is the line beneath.
    expect(item.subtitle).toBeNull()
    expect(item.detail).toBeNull()
  })

  it('drops the subtitle case-insensitively', async () => {
    const [item] = await load([{ drug_name: 'Ibuprofen', generic_name: 'IBUPROFEN' }])
    expect(item.subtitle).toBeNull()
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
      data: [{ kind: 'product', product_id: 7, brand: 'Panadol', country_codes: ['SG'], ingredients: ['Acetaminophen'] }],
    })
    const search = useDrugSearch()
    await search.loadInitial()
    expect(search.labelFor('product:7')).toBe('Panadol')
    expect(search.detailFor('product:7')).toBe('Acetaminophen')
    expect(search.labelFor('Warfarin')).toBeNull()
    expect(search.detailFor('Warfarin')).toBeNull()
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
