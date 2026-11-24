import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import {
  nameOf, labelOf, usePublicDrugProfile, verdictFor, countryName, supplyLabel, brandHeading, registeredIn,
  titleOf, otherNamesOf, genericOf,
} from './usePublicDrugProfile'

// Philippine names (docs/audit/2026-11-01-deferred-items-plan.md, Task 2).
describe('the name a medicine is shown by', () => {
  const acetaminophen = { name: 'Acetaminophen', phName: 'Paracetamol', aliases: ['Paracetamol', 'APAP'] }
  const warfarin = { name: 'Warfarin', phName: null, aliases: ['Warfarin Sodium'] }
  it("titles it by its Philippine name where it has one, else by DDInter's", () => {
    expect(titleOf(acetaminophen)).toBe('Paracetamol')
    expect(titleOf(warfarin)).toBe('Warfarin')
  })
  it("lists DDInter's name first among the others, and never the title twice", () => {
    expect(otherNamesOf(acetaminophen)).toEqual(['Acetaminophen', 'APAP'])
    expect(otherNamesOf(warfarin)).toEqual(['Warfarin Sodium'])
  })
  it('writes an ingredient in lower case, as the generic names are, keeping capitals inside', () => {
    expect(genericOf({ genericName: 'acetaminophen', phName: 'Paracetamol' })).toBe('paracetamol')
    expect(genericOf({ genericName: 'hepatitis b immune globulin', phName: 'Hepatitis B immunoglobulin' })).toBe('hepatitis B immunoglobulin')
    expect(genericOf({ genericName: 'warfarin', phName: null })).toBe('warfarin')
  })
})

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
    expect(v.detail).toContain('acetaminophen')
  })

  it('calls different ingredients in one class the same drug class', () => {
    const v = verdictFor(panadol, ibuprofen)
    expect(v.label).toBe('Same drug class')
    expect(v.detail).toContain('Analgesics')
  })

  // The class shown on each card is one of several: dexamethasone is shown as C05AA and
  // prednisolone as A07EA, yet both are H02AB glucocorticoids.
  it('finds a class the two share beyond the one each card shows', () => {
    const dexamethasone = {
      drugName: 'Dexamethasone', genericName: 'dexamethasone', className: 'Corticosteroids', classAtc: 'C05AA',
      classes: [{ atc: 'C05AA', name: 'Corticosteroids' }, { atc: 'H02AB', name: 'Glucocorticoids' }],
    }
    const prednisolone = {
      drugName: 'Prednisolone', genericName: 'prednisolone', className: 'Antiinflammatory agents', classAtc: 'A07EA',
      classes: [{ atc: 'A07EA', name: 'Antiinflammatory agents' }, { atc: 'H02AB', name: 'Glucocorticoids' }],
    }
    const v = verdictFor(dexamethasone, prednisolone)
    expect(v.label).toBe('Same drug class')
    expect(v.detail).toBe('Different active ingredients, both in Glucocorticoids.')
  })

  it('names the class shown on a card when the other medicine has it too', () => {
    const aspirin = {
      drugName: 'Acetylsalicylic acid', genericName: 'aspirin', className: 'Platelet aggregation inhibitors', classAtc: 'B01AC',
      classes: [{ atc: 'B01AC', name: 'Platelet aggregation inhibitors' }, { atc: 'N02BA', name: 'Salicylic acid and derivatives' }],
    }
    const diflunisal = {
      drugName: 'Diflunisal', genericName: 'diflunisal', className: 'Salicylic acid and derivatives', classAtc: 'N02BA',
      classes: [{ atc: 'N02BA', name: 'Salicylic acid and derivatives' }],
    }
    expect(verdictFor(aspirin, diflunisal).detail).toBe('Different active ingredients, both in Salicylic acid and derivatives.')
  })

  it('calls unrelated medicines different', () => {
    const v = verdictFor(panadol, warfarin)
    expect(v.label).toBe('Different medicines')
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

  it('every verdict says its answer in words, so it never depends on colour', () => {
    for (const v of [
      verdictFor(panadol, biogesic),
      verdictFor(panadol, ibuprofen),
      verdictFor(panadol, warfarin),
    ]) {
      expect(v.label).toBeTruthy()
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
  })

  it('names a shared ingredient by its Philippine name, while matching on the generic', () => {
    const para = { genericName: 'acetaminophen', phName: 'Paracetamol', className: 'Anilides', classAtc: null }
    const a = { kind: 'drug', drugName: 'Acetaminophen', genericName: 'acetaminophen', phName: 'Paracetamol', className: 'Anilides', ingredients: [para] }
    const b = { kind: 'product', brand: 'Alaxan', ingredients: [para, { genericName: 'ibuprofen', phName: null, className: 'Propionic acid derivatives', classAtc: null }] }
    const v = verdictFor(a, b)
    expect(v.detail).toBe('Both contain paracetamol. Alaxan also contains ibuprofen.')
    expect(verdictFor({ ...a, drugName: 'Biogesic' }, a).detail).toBe('Both are paracetamol.')
  })

  it('calls two combinations with the same ingredients the same medicine', () => {
    const v = verdictFor(
      combo('Neozep', ['acetaminophen', 'chlorpheniramine', 'phenylephrine']),
      combo('Bioflu', ['phenylephrine', 'chlorpheniramine', 'acetaminophen']),
    )
    expect(v.label).toBe('Same medicine')
    expect(v.detail).toBe('Both contain acetaminophen, chlorpheniramine and phenylephrine.')
    expect(v.sources).toBeUndefined()
  })

  it('calls a combination with nothing in common a different medicine, and never the same class', () => {
    // Every ingredient here is in one class, so a class comparison would say "Same drug
    // class": that answer stays for two single medicines only.
    const v = verdictFor(single('ibuprofen'), combo('Neozep', ['acetaminophen', 'phenylephrine']))
    expect(v.label).toBe('Different medicines')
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
      api.get.mockRejectedValue(Object.assign(new Error('ambiguous'), { status: 409, kind: 'ambiguous' }))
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

  // A failure is not an answer about the data: it must never say "couldn't find" (2026-10-31).
  it('marks a failed lookup as failed, and only a failure', async () => {
    vi.useFakeTimers()
    const settle = async (field, name) => { field.value.value = name; await nextTick(); await vi.advanceTimersByTimeAsync(300) }
    try {
      const field = usePublicDrugProfile()
      for (const [status, kind] of [[404, 'not-found'], [409, 'ambiguous']]) {
        api.get.mockRejectedValueOnce(Object.assign(new Error('no'), { status, kind }))
        await settle(field, `name-${status}`)
        expect(field.failure.value).toBeNull()
      }
      // A 404 that was not the API's own (a proxy, an outage) is a failure, not "couldn't find".
      const misrouted = Object.assign(new Error('Request failed (404)'), { status: 404, kind: 'failed' })
      api.get.mockRejectedValueOnce(misrouted)
      await settle(field, 'name-misrouted')
      expect(field.failure.value).toBe(misrouted)
      expect(field.error.value).toBe('')
      const boom = Object.assign(new Error('boom'), { status: 500 })
      api.get.mockRejectedValueOnce(boom)
      await settle(field, 'name-500')
      expect(field.failure.value).toBe(boom)
      expect(field.error.value).toBe('')
      api.get.mockResolvedValueOnce({ data: { drugName: 'Warfarin' } })
      await settle(field, 'Warfarin')
      expect(field.failure.value).toBeNull()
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

describe('registeredIn', () => {
  it("names where a product is on record, in brandHeading's words without the brands", () => {
    expect(registeredIn(['PH'])).toBe('Registered in the Philippines')
    expect(registeredIn(['SG'])).toBe('Registered in Singapore')
    expect(registeredIn(['US'])).toBe('Sold in the US')
  })

  it('says each verb once, for the countries that share it', () => {
    expect(registeredIn(['PH', 'SG'])).toBe('Registered in the Philippines and Singapore')
    expect(registeredIn(['PH', 'SG', 'US'])).toBe('Registered in the Philippines and Singapore; sold in the US')
    expect(registeredIn(['SG', 'US'])).toBe('Registered in Singapore; sold in the US')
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
