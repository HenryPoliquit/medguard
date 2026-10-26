import { describe, expect, it } from 'vitest'
import { productToken, slotFromParsed, splitSelection } from './selection'
import { productDetail } from '@/composables/useDrugSearch'

describe('splitSelection', () => {
  it('sends drug names as names and picked products as ids', () => {
    expect(splitSelection(['Warfarin', 'product:12', 'Aspirin', 'product:7']))
      .toEqual({ drugs: ['Warfarin', 'Aspirin'], products: [12, 7] })
  })

  it('round-trips a product id through its token', () => {
    expect(splitSelection([productToken(5)])).toEqual({ drugs: [], products: [5] })
  })

  it('reads anything that is not a whole token as a name', () => {
    expect(splitSelection(['product:', 'product:1a'])).toEqual({ drugs: ['product:', 'product:1a'], products: [] })
  })
})

describe('slotFromParsed', () => {
  it('slotFromParsed describes a product as the search list does', () => {
    const row = {
      kind: 'product', product_id: 30344, brand: 'Voltaren', matched_text: 'voltaren', country_codes: ['PH'],
      ingredients: ['Diclofenac'],
      presentations: [{ label: '25 mg Tablet', dosage_form: 'tablet', route: 'oral', country: 'PH',
        strengths: [{ ingredient: 'diclofenac', strength: '25 mg' }] }],
    }
    expect(slotFromParsed(row).detail).toBe(productDetail(row))
    expect(slotFromParsed(row).detail).toBe('Philippines · Diclofenac · tablet 25 mg')
  })

  it('fills a drug by its name', () => {
    expect(slotFromParsed({ kind: 'drug', drug_name: 'Warfarin', matched_text: 'warfarin' }))
      .toEqual({ name: 'Warfarin', label: null, detail: null, query: null })
  })

  it('fills a product by its id, under its brand, with what it contains', () => {
    expect(slotFromParsed({
      kind: 'product', product_id: 12, brand: 'Neozep', matched_text: 'Neozep',
      ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'],
    })).toEqual({
      name: 'product:12', label: 'Neozep', detail: 'Acetaminophen + Chlorpheniramine + Phenylephrine', query: null,
    })
  })

  it('leaves a name that matches several products in the search box, for the pharmacist to pick', () => {
    expect(slotFromParsed({ kind: 'ambiguous', matched_text: 'Excedrin', candidates: [] }))
      .toEqual({ name: null, label: null, detail: null, query: 'Excedrin' })
  })
})
