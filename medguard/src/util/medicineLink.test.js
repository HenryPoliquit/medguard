import { describe, expect, it } from 'vitest'
import { medicineLink } from './medicineLink'

describe('medicineLink', () => {
  // The medicine page canonicalises its own address (a route entry opens its base's page at the
  // section), so the website holds no route rule: it links by DDInter's name as it stands.
  it('links a DDInter drug name, encoded', () => {
    expect(medicineLink('Warfarin')).toBe('/medicines/Warfarin')
    expect(medicineLink('Diclofenac (topical)')).toBe('/medicines/Diclofenac%20(topical)')
    expect(medicineLink('Insulin human (zinc extended)')).toBe('/medicines/Insulin%20human%20(zinc%20extended)')
  })
})
