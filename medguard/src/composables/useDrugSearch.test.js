import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import { useDrugSearch } from './useDrugSearch'

beforeEach(() => vi.clearAllMocks())

describe('suggestion shape', () => {
  const load = async (rows) => {
    api.get.mockResolvedValue({ data: rows })
    const search = useDrugSearch()
    await search.loadInitial()
    return search.items.value
  }

  it('heads a product with its brand, and keeps it once it is picked', async () => {
    const [item] = await load([
      { kind: 'product', product_id: 7, brand: 'Panadol', country_codes: ['SG'], ingredients: ['Acetaminophen'] },
    ])
    expect(item.heading).toBe('Panadol')
    expect(item.subtitle).toBe('Acetaminophen; Singapore')
    expect(item.title).toBe('Panadol')
    expect(item.detail).toBe('Acetaminophen; Singapore')
    expect(item.value).toBe('product:7')
  })

  it('heads a combination name with its name, and keeps the name once it is picked', async () => {
    const [item] = await load([
      { kind: 'combination', name: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'], country_codes: ['PH'] },
    ])
    expect(item).toEqual({
      title: 'Co-amoxiclav', heading: 'Co-amoxiclav', value: 'combination:Co-amoxiclav',
      subtitle: 'Amoxicillin + Clavulanic acid; Philippines', detail: 'Amoxicillin + Clavulanic acid; Philippines',
    })
  })

  it('heads a combination with its brand, and lists what it contains', async () => {
    const [item] = await load([{
      kind: 'product', product_id: 9, brand: 'Neozep', country_codes: ['SG'],
      ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'],
    }])
    expect(item.heading).toBe('Neozep')
    expect(item.title).toBe('Neozep')
    expect(item.subtitle).toBe('Acetaminophen + Chlorpheniramine + Phenylephrine; Singapore')
    expect(item.detail).toBe('Acetaminophen + Chlorpheniramine + Phenylephrine; Singapore')
    expect(item.value).toBe('product:9')
  })

  const pres = (label, dosage_form, route, country, strength, ingredient = 'diclofenac') => ({
    label, dosage_form, route, country, strengths: strength ? [{ ingredient, strength }] : null,
  })
  const voltarenPH = {
    kind: 'product', product_id: 30344, brand: 'Voltaren', country_codes: ['PH'], ingredients: ['Diclofenac'],
    presentations: [
      pres('25 mg Tablet', 'tablet', 'oral', 'PH', '25 mg'),
      pres('25 mg/mL Solution for Injection (IM/IV)', 'solution', 'parenteral', 'PH', '25 mg/mL'),
    ],
  }

  it('a product row names its countries, ingredients and forms', async () => {
    const [item] = await load([voltarenPH])
    expect(item.detail).toBe('Diclofenac; Philippines: tablet 25 mg, injection 25 mg/mL')
    expect(item.subtitle).toBe(item.detail)
    expect(item.heading).toBe('Voltaren')
    expect(item.title).toBe('Voltaren')
  })

  it('a brand on record in two countries lists each country with its own forms', async () => {
    const [both, us] = await load([
      { ...voltarenPH, country_codes: ['PH', 'SG'], presentations: [
        ...voltarenPH.presentations,
        pres('12.5 mg suppository', 'suppository', 'rectal', 'SG', '12.5 mg'),
      ] },
      { kind: 'product', product_id: 3, brand: 'Voltaren', country_codes: ['US'], ingredients: ['Diclofenac (topical)'],
        presentations: [pres('diclofenac sodium 10 MG/ML Topical Gel', 'gel', 'topical', 'US', '10 mg/mL')] },
    ])
    expect(both.detail).toBe(
      'Diclofenac; Philippines: tablet 25 mg, injection 25 mg/mL; Singapore: suppository 12.5 mg')
    expect(both.subtitle).toBe(both.detail)
    expect(us.subtitle).toBe('Diclofenac (topical); US: gel 10 mg/mL')
  })

  it('a brand family reads as its brands, not as one ingredient repeated', async () => {
    const items = await load(['Voltaren', 'Voltaren 50', 'Voltaren Emulgel', 'Voltaren SR'].map((brand, i) => ({
      kind: 'product', product_id: 100 + i, brand, country_codes: ['PH'], ingredients: ['Diclofenac'], presentations: [],
    })))
    expect(items.map((i) => i.heading)).toEqual(['Voltaren', 'Voltaren 50', 'Voltaren Emulgel', 'Voltaren SR'])
  })

  it('a country with nothing on record is still named', async () => {
    const [item] = await load([{ ...voltarenPH, country_codes: ['PH', 'SG'] }])
    expect(item.detail).toBe('Diclofenac; Philippines: tablet 25 mg, injection 25 mg/mL; Singapore')
  })

  it('a product with no presentations still reads', async () => {
    const [item] = await load([{ ...voltarenPH, presentations: [] }])
    expect(item.detail).toBe('Diclofenac; Philippines')
    expect(item.subtitle).toBe('Diclofenac; Philippines')
  })

  it('a long form list is cut short', async () => {
    const presentations = Array.from({ length: 9 }, (_, i) => pres(`${i + 1}00 mg Tablet`, 'tablet', 'oral', 'PH', `${i + 1}00 mg`))
    const [item] = await load([{ ...voltarenPH, presentations }])
    expect(item.subtitle.endsWith('+ 6 more')).toBe(true)
  })

  it('a release named only in the brand shows as written', async () => {
    const [item] = await load([{ kind: 'product', product_id: 4, brand: 'Tegretol CR 200', country_codes: ['SG'],
      ingredients: ['Carbamazepine'],
      presentations: [pres('200 mg tablet, film coated', 'tablet', 'oral', 'SG', '200 mg', 'carbamazepine')] }])
    expect(item.detail).toBe('Carbamazepine; Singapore: 200 mg tablet, film coated')
  })

  it('keeps the alias the user typed as the title', async () => {
    const [item] = await load([
      { drug_name: 'Acetaminophen', generic_name: 'acetaminophen', matched_alias: 'Paracetamol' },
    ])
    expect(item.title).toBe('Paracetamol')
    expect(item.heading).toBe('Paracetamol')
    expect(item.value).toBe('Acetaminophen')
    expect(item.subtitle).toBe('acetaminophen')
    expect(item.detail).toBe('Acetaminophen')
  })

  it('falls back to the drug name when no brand matched', async () => {
    const [item] = await load([
      { drug_name: 'Warfarin', generic_name: 'warfarin', matched_brand: null },
    ])
    expect(item.title).toBe('Warfarin')
    expect(item.heading).toBe('Warfarin')
    expect(item.value).toBe('Warfarin')
    expect(item.subtitle).toBeNull()
    expect(item.detail).toBeNull()
  })

  it('drops the subtitle case-insensitively', async () => {
    const [item] = await load([{ drug_name: 'Ibuprofen', generic_name: 'IBUPROFEN' }])
    expect(item.subtitle).toBeNull()
  })

  it('keeps a medicine found through its generic under that name', async () => {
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
    expect(search.detailFor('product:7')).toBe('Acetaminophen; Singapore')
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

  it('is loading from the keystroke until its own answer arrives', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({ data: [{ kind: 'drug', drug_name: 'Abacavir' }] })
      const search = useDrugSearch()
      await search.loadInitial()
      search.onSearch('Xyzzy')
      expect(search.loading.value).toBe(true)
      api.get.mockResolvedValue({ data: [] })
      await vi.advanceTimersByTimeAsync(300)
      expect(search.loading.value).toBe(false)
      expect(search.items.value).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })

  it('never lets an older answer replace a newer one', async () => {
    vi.useFakeTimers()
    try {
      let answerOld
      api.get
        .mockReturnValueOnce(new Promise((r) => { answerOld = r }))
        .mockResolvedValueOnce({ data: [{ kind: 'drug', drug_name: 'Warfarin' }] })
      const search = useDrugSearch()
      search.onSearch('war')
      await vi.advanceTimersByTimeAsync(300)
      search.onSearch('warfarin')
      await vi.advanceTimersByTimeAsync(300)
      answerOld({ data: [{ kind: 'drug', drug_name: 'Warfarin' }, { kind: 'drug', drug_name: 'Warfarin sodium' }] })
      await vi.advanceTimersByTimeAsync(0)
      expect(search.items.value.map((i) => i.value)).toEqual(['Warfarin'])
      expect(search.loading.value).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a failed search', () => {
  it('says it failed, and a later answer clears that', async () => {
    api.get.mockRejectedValueOnce(new Error('down'))
    const search = useDrugSearch()
    await search.loadInitial()
    expect(search.items.value).toEqual([])
    expect(search.failed.value).toBe(true)
    api.get.mockResolvedValueOnce({ data: [] })
    await search.loadInitial()
    expect(search.failed.value).toBe(false)
  })
})
