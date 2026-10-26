import { describe, expect, it } from 'vitest'
import { productToken, readBack, slotFromParsed, splitSelection } from './selection'
import { productDetail } from '@/util/presentation'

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

describe('readBack', () => {
  const rows = [
    { kind: 'drug', drug_name: 'Warfarin', matched_text: 'warfarin' },
    { kind: 'ambiguous', matched_text: 'voltaren', candidates: [] },
    { kind: 'product', product_id: 7, brand: 'Alaxan', matched_text: 'alaxan' },
  ]
  const marked = (segs) => segs.filter((s) => s.kind).map((s) => [s.text, s.kind])

  it('marks each name read in the pasted text, whatever its case, and keeps the rest as written', () => {
    const text = 'WARFARIN 5mg OD\nVoltaren 25mg BD\nalaxan 1 tab TID'
    const segs = readBack(text, rows)
    expect(segs.map((s) => s.text).join('')).toBe(text)
    expect(marked(segs)).toEqual([['WARFARIN', 'read'], ['Voltaren', 'pick'], ['alaxan', 'read']])
  })

  it('finds a name of several words across any spacing or punctuation the parser split on', () => {
    const segs = readBack('Losartan/Hydrochlorothiazide  50mg;\nAcetylsalicylic\tacid 80', [
      { kind: 'drug', drug_name: 'Acetylsalicylic acid', matched_text: 'acetylsalicylic acid' },
    ])
    expect(marked(segs)).toEqual([['Acetylsalicylic\tacid', 'read']])
  })

  it('never marks a name inside a longer word, nor a shorter name inside a longer one already marked', () => {
    const segs = readBack('Acetylsalicylic acid 80mg, salicylic acid cream', [
      { kind: 'drug', drug_name: 'Acetylsalicylic acid', matched_text: 'acetylsalicylic acid' },
      { kind: 'drug', drug_name: 'Salicylic acid', matched_text: 'salicylic acid' },
      { kind: 'drug', drug_name: 'Acid', matched_text: 'acid' },
    ])
    expect(marked(segs)).toEqual([
      ['Acetylsalicylic acid', 'read'], ['salicylic acid', 'read'],
    ])
  })

  it('marks nothing when nothing was read', () => {
    expect(readBack('5mg OD', [])).toEqual([{ text: '5mg OD', kind: null }])
  })
})
