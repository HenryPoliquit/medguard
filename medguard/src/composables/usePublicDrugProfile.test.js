import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import {
  nameOf, labelOf, usePublicDrugProfile, verdictFor, countryName, supplyLabel, brandHeading, marketsFor,
} from './usePublicDrugProfile'

describe('nameOf', () => {
  it('reads the canonical value off a picked suggestion', () => {
    expect(nameOf({ title: 'Panadol', value: 'Acetaminophen' })).toBe('Acetaminophen')
  })

  it('passes free-typed text straight through', () => {
    expect(nameOf('Panadol')).toBe('Panadol')
  })

  it('is falsy for an empty field', () => {
    expect(nameOf(null)).toBeNull()
    expect(nameOf('')).toBe('')
  })
})

describe('the name the reader looked up', () => {
  it('reads a picked suggestion by the name it was found as, and echoes typed text', () => {
    expect(labelOf({ title: 'Panadol', value: 'Acetaminophen' })).toBe('Panadol')
    expect(labelOf('panadol')).toBe('panadol')
    expect(labelOf(null)).toBeNull()
  })

  it('travels with the profile it was looked up for, so a heading never names another medicine', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({ data: { drugName: 'Acetaminophen', genericName: 'acetaminophen' } })
      const field = usePublicDrugProfile()
      field.value.value = { title: 'Panadol', value: 'Acetaminophen' }
      await nextTick()
      await vi.advanceTimersByTimeAsync(300)
      expect(field.profile.value.lookedUp).toBe('Panadol')

      // A new entry does not relabel the profile still on screen while its own lookup waits.
      field.value.value = 'Advil'
      await nextTick()
      expect(field.profile.value.lookedUp).toBe('Panadol')
    } finally {
      vi.useRealTimers()
    }
  })
})

// The verdict is what a member of the public actually reads off the Compare view,
// so each branch is pinned — including the null-data cases, where guessing "same"
// or "different" would both be wrong.
describe('verdictFor', () => {
  const panadol = { drugName: 'Panadol', genericName: 'acetaminophen', className: 'Analgesics' }
  const biogesic = { drugName: 'Biogesic', genericName: 'Acetaminophen', className: 'Analgesics' }
  const ibuprofen = { drugName: 'Ibuprofen', genericName: 'ibuprofen', className: 'Analgesics' }
  const warfarin = { drugName: 'Warfarin', genericName: 'warfarin', className: 'Anticoagulants' }

  it('returns null until both sides are loaded', () => {
    expect(verdictFor(null, null)).toBeNull()
    expect(verdictFor(panadol, null)).toBeNull()
    expect(verdictFor(null, panadol)).toBeNull()
  })

  it('calls two brands of one ingredient the same medicine, ignoring case', () => {
    const v = verdictFor(panadol, biogesic)
    expect(v.label).toBe('Same medicine')
    expect(v.glyph).toBe('=')
    expect(v.detail).toContain('acetaminophen')
  })

  it('calls different ingredients in one class the same drug class', () => {
    const v = verdictFor(panadol, ibuprofen)
    expect(v.label).toBe('Same drug class')
    expect(v.glyph).toBe('≈')
    expect(v.detail).toContain('Analgesics')
  })

  it('calls unrelated medicines different', () => {
    const v = verdictFor(panadol, warfarin)
    expect(v.label).toBe('Different medicines')
    expect(v.glyph).toBe('≠')
  })

  // Enrichment is best-effort, so either field can be null. Two unenriched records
  // must not be judged identical just because both ingredients are missing.
  it('does not equate two missing ingredients', () => {
    const a = { drugName: 'A', genericName: null, className: null }
    const b = { drugName: 'B', genericName: null, className: null }
    expect(verdictFor(a, b).label).toBe('Different medicines')
  })

  it('does not equate two missing classes', () => {
    const a = { drugName: 'A', genericName: 'alfa', className: null }
    const b = { drugName: 'B', genericName: 'beta', className: null }
    expect(verdictFor(a, b).label).toBe('Different medicines')
  })

  it('every verdict carries a glyph, so the answer never depends on colour', () => {
    for (const v of [
      verdictFor(panadol, biogesic),
      verdictFor(panadol, ibuprofen),
      verdictFor(panadol, warfarin),
    ]) {
      expect(v.glyph).toBeTruthy()
      expect(v.label).toBeTruthy()
      expect(v.blockClass).toMatch(/^v-/)
    }
  })
})

// A combination is compared by its ingredients alone (combination-products spec §5.3).
describe('verdictFor with combinations', () => {
  const single = (generic, className = 'Anilides') => ({
    kind: 'drug', drugName: generic, genericName: generic, className,
    ingredients: [{ genericName: generic, className, classAtc: null }],
  })
  const combo = (brand, generics) => ({
    kind: 'product', brand, ingredients: generics.map((g) => ({ genericName: g, className: 'Anilides', classAtc: null })),
  })

  it('calls a medicine inside a combination a shared ingredient, as a fact about the boxes', () => {
    const v = verdictFor(single('acetaminophen'), combo('Neozep', ['phenylephrine', 'chlorpheniramine', 'acetaminophen']))
    expect(v.label).toBe('Shares an ingredient')
    expect(v.detail).toBe('Both contain acetaminophen. Neozep also contains phenylephrine and chlorpheniramine.')
    expect(v.sources).toBe('Together, they are two sources of acetaminophen.')
    expect(v.glyph).toBeTruthy()
    expect(v.blockClass).toMatch(/^v-/)
  })

  it('calls two combinations with the same ingredients the same medicine', () => {
    const v = verdictFor(
      combo('Neozep', ['acetaminophen', 'chlorpheniramine', 'phenylephrine']),
      combo('Bioflu', ['phenylephrine', 'chlorpheniramine', 'acetaminophen']),
    )
    expect(v.label).toBe('Same medicine')
    expect(v.glyph).toBe('=')
    expect(v.detail).toBe('Both contain acetaminophen, chlorpheniramine and phenylephrine.')
    expect(v.sources).toBeUndefined()
  })

  it('calls a combination with nothing in common a different medicine, and never the same class', () => {
    // Every ingredient here is in one class, so a class comparison would say "Same drug
    // class": that answer stays for two single medicines only.
    const v = verdictFor(single('ibuprofen'), combo('Neozep', ['acetaminophen', 'phenylephrine']))
    expect(v.label).toBe('Different medicines')
    expect(v.glyph).toBe('≠')
  })
})

describe('loading a profile', () => {
  it('loads a picked product by its id', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockResolvedValue({ data: { kind: 'product', brand: 'Neozep', ingredients: [] } })
      const field = usePublicDrugProfile()
      field.value.value = { title: 'Neozep', value: 'product:9' }
      await nextTick()
      await vi.advanceTimersByTimeAsync(300)
      expect(api.get).toHaveBeenLastCalledWith('/api/public/products/9')
      expect(field.profile.value.lookedUp).toBe('Neozep')
    } finally {
      vi.useRealTimers()
    }
  })

  it('says a typed name matching several products does, rather than that it was not found', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockRejectedValue(Object.assign(new Error('ambiguous'), { status: 409 }))
      const field = usePublicDrugProfile()
      field.value.value = 'Excedrin'
      await nextTick()
      await vi.advanceTimersByTimeAsync(300)
      expect(field.error.value).toMatch(/several products/)
      expect(field.error.value).not.toMatch(/couldn’t find/)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('supplyLabel', () => {
  it("names a single recorded status in its own country's words", () => {
    expect(supplyLabel('PH', ['rx'])).toBe('Prescription drug')
    expect(supplyLabel('PH', ['otc'])).toBe('Over-the-counter')
    expect(supplyLabel('PH', ['hr'])).toBe('Household remedy')
    expect(supplyLabel('SG', ['rx'])).toBe('Prescription only')
    expect(supplyLabel('SG', ['pharmacy'])).toBe('Pharmacy only')
    expect(supplyLabel('SG', ['general'])).toBe('General sale')
  })

  it("never reads one country's class in another's words", () => {
    // Nothing is translated between countries: Singapore's general sale is not a
    // Philippine class, and the FDA's over-the-counter is not a Singapore one.
    expect(supplyLabel('PH', ['general'])).toBeNull()
    expect(supplyLabel('SG', ['otc'])).toBeNull()
    expect(supplyLabel('US', ['rx'])).toBeNull()
  })

  it('says it varies rather than picking one', () => {
    // Paracetamol is general-sale as a tablet and prescription-only as an infusion.
    // Naming either would be false about the other.
    expect(supplyLabel('PH', ['otc', 'rx'])).toBe('Varies by preparation')
    expect(supplyLabel('SG', ['general', 'rx'])).toBe('Varies by preparation')
  })

  it('returns null when nothing was recorded, so no chip is shown', () => {
    // An empty list is NOT "general sale". Guessing would tell someone they can buy a
    // prescription medicine off the shelf.
    expect(supplyLabel('SG', [])).toBeNull()
    expect(supplyLabel('SG', undefined)).toBeNull()
    expect(supplyLabel('SG', ['something-new'])).toBeNull()
  })
})

describe('brandHeading', () => {
  it("heads a register's brands as registered, and the US list as sold", () => {
    expect(brandHeading('PH')).toBe('Registered in the Philippines as')
    expect(brandHeading('SG')).toBe('Registered in Singapore as')
    expect(brandHeading('US')).toBe('Sold in the US as')
  })
})

describe('countryName', () => {
  it('reads as prose inside a heading', () => {
    expect(countryName('SG')).toBe('Singapore')
    expect(countryName('PH')).toBe('the Philippines')
    expect(countryName('US')).toBe('the US')
  })

  it('falls back to the code rather than hiding an unknown country', () => {
    expect(countryName('ZZ')).toBe('ZZ')
  })
})

describe('marketsFor', () => {
  const profile = {
    markets: [
      { country: 'SG', brands: ['BIOGESIC', 'PANADOL'], legalStatuses: ['general'] },
      { country: 'US', brands: ['Tylenol'], legalStatuses: [] },
    ],
  }

  it('shows only the chosen country', () => {
    expect(marketsFor(profile, 'SG').map((m) => m.country)).toEqual(['SG'])
    expect(marketsFor(profile, 'US').map((m) => m.country)).toEqual(['US'])
  })

  it('shows everything when the reader asks for all countries', () => {
    // Useful in its own right: a pharmacist handed a box from abroad needs every name.
    expect(marketsFor(profile, 'ALL')).toHaveLength(2)
  })

  it('returns empty for a country with no data, rather than falling back to another', () => {
    // Silently showing US brands to someone who asked for the Philippines is the exact
    // problem the picker exists to fix. The view reports the gap by name instead.
    expect(marketsFor(profile, 'PH')).toEqual([])
  })

  it('survives a profile with no markets at all', () => {
    expect(marketsFor(null, 'SG')).toEqual([])
    expect(marketsFor({}, 'SG')).toEqual([])
  })
})
