import { afterEach, describe, expect, it } from 'vitest'
import { phGeneric, phName, setPhNames } from './phNames'

afterEach(() => setPhNames({}))

describe('phName', () => {
  it("keeps DDInter's name until the list has loaded, or if it never does", () => {
    expect(phName('Acetaminophen')).toBe('Acetaminophen')
  })

  it("gives the Philippine name where there is one, and any other name as it is", () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    expect(phName('Acetaminophen')).toBe('Paracetamol')
    expect(phName('Warfarin')).toBe('Warfarin')
    expect(phName('Biogesic')).toBe('Biogesic')
  })

  it('reads an ingredient in lower case the same way, as a strength names it', () => {
    setPhNames({ Acetaminophen: 'Paracetamol', 'Hepatitis B Immune Globulin': 'Hepatitis B immunoglobulin' })
    expect(phGeneric('acetaminophen')).toBe('paracetamol')
    expect(phGeneric('hepatitis b immune globulin')).toBe('hepatitis B immunoglobulin')
    expect(phGeneric('ibuprofen')).toBe('ibuprofen')
  })
})
