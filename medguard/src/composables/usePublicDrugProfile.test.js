import { describe, expect, it, vi } from 'vitest'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { nameOf, verdictFor } from './usePublicDrugProfile'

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
