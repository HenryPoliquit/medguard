import { describe, expect, it } from 'vitest'
import { medicineLink } from './medicineLink'

describe('medicineLink', () => {
  it('links a DDInter drug name, encoded', () => {
    expect(medicineLink('Warfarin')).toBe('/medicines/Warfarin')
    expect(medicineLink('Diclofenac (topical)')).toBe('/medicines/Diclofenac%20(topical)')
    expect(medicineLink('Insulin human (zinc extended)')).toBe('/medicines/Insulin%20human%20(zinc%20extended)')
  })
})
