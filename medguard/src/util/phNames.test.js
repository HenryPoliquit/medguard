import { afterEach, describe, expect, it } from 'vitest'
import { phName, setPhNames } from './phNames'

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
})
