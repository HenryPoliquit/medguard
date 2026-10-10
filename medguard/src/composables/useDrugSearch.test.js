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

  it('headlines the generic and demotes the matched brand to the subtitle', async () => {
    const [item] = await load([
      { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_brand: 'Panadol' },
    ])
    expect(item.title).toBe('Acetaminophen')
    expect(item.value).toBe('Acetaminophen')
    expect(item.subtitle).toBe('Brand: Panadol')
  })

  it('keeps the alias the user typed as the title', async () => {
    const [item] = await load([
      { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_alias: 'Paracetamol' },
    ])
    expect(item.title).toBe('Paracetamol')
    expect(item.value).toBe('Acetaminophen')
    expect(item.subtitle).toBe('acetaminophen')
  })

  it('falls back to the drug name when no brand matched', async () => {
    const [item] = await load([
      { drug_name: 'Warfarin', generic_name: 'warfarin', matched_brand: null },
    ])
    expect(item.title).toBe('Warfarin')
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
    expect(item.title).toBe('Abacavir')
    expect(item.subtitle).toBe('Brand: Ziagen')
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
