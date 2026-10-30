import { describe, expect, it } from 'vitest'
import { combinationNameOf, combinationToken, pickByDose, productIdOf, productToken, readBack, slotFromParsed, splitSelection } from './selection'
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
      .toEqual({ name: 'Warfarin', label: null, detail: null, query: null, note: null })
  })

  // A3 (2026-10-11): a medicine shows the name it was found by. Found in the page audit, 2026-10-31.
  it('keeps the name a pasted drug was found by, with the reference name beneath', () => {
    expect(slotFromParsed({ kind: 'drug', drug_name: 'Acetylsalicylic acid', matched_text: 'aspirin' }))
      .toEqual({ name: 'Acetylsalicylic acid', label: 'Aspirin', detail: 'Acetylsalicylic acid', query: null, note: null })
  })

  it('fills a product by its id, under its brand, with what it contains', () => {
    expect(slotFromParsed({
      kind: 'product', product_id: 12, brand: 'Neozep', matched_text: 'Neozep',
      ingredients: ['Acetaminophen', 'Chlorpheniramine', 'Phenylephrine'],
    })).toEqual({
      name: 'product:12', label: 'Neozep', detail: 'Acetaminophen + Chlorpheniramine + Phenylephrine', query: null, note: null,
    })
  })

  it('leaves a name that matches several products in the search box, for the pharmacist to pick', () => {
    expect(slotFromParsed({ kind: 'ambiguous', matched_text: 'Excedrin', candidates: [] }))
      .toEqual({ name: null, label: null, detail: null, query: 'Excedrin', note: null })
  })

  it('says why a product the dose picked was picked', () => {
    const slot = slotFromParsed({ kind: 'product', product_id: 1, brand: 'Voltaren', ingredients: ['Diclofenac'], matched_text: 'voltaren', picked_by: '25mg' })
    expect(slot).toMatchObject({ name: 'product:1', label: 'Voltaren', note: 'Picked by the 25mg in the prescription.' })
  })
})

describe('pickByDose', () => {
  const pres = (country, label, strength) => ({ country, label, dosage_form: 'tablet', strengths: strength ? [{ ingredient: 'diclofenac', strength }] : null })
  const voltaren = {
    kind: 'ambiguous', matched_text: 'voltaren',
    candidates: [
      { productId: 1, brand: 'Voltaren', countryCodes: ['PH', 'SG'], ingredients: ['Diclofenac'], presentations: [pres('PH', '25 mg Tablet', '25 mg'), pres('SG', '50 mg suppository', '50 mg')] },
      { productId: 2, brand: 'Voltaren', countryCodes: ['US'], ingredients: ['Diclofenac (topical)'], presentations: [pres('US', 'diclofenac 0.01 MG/MG Topical Gel', '0.01 mg/mg')] },
    ],
  }
  const warfarin = { kind: 'drug', drug_name: 'Warfarin', matched_text: 'warfarin' }

  // Owner, 2026-10-26: "Voltaren 25mg" asked which Voltaren though only one comes as 25 mg.
  it('picks the one product that comes at the dose written beside the name, and says by what', () => {
    const [row] = pickByDose('Voltaren 25mg BD', [voltaren])
    expect(row).toMatchObject({
      kind: 'product', product_id: 1, brand: 'Voltaren', country_codes: ['PH', 'SG'],
      ingredients: ['Diclofenac'], matched_text: 'voltaren', picked_by: '25mg',
    })
    expect(row.presentations).toHaveLength(2)
  })

  it('reads a dose stuck to the name', () => {
    expect(pickByDose('Voltaren25mg BD', [voltaren])[0].picked_by).toBe('25mg')
  })

  it('reads the dose however it is spaced or cased', () => {
    expect(pickByDose('VOLTAREN 25 MG bd', [voltaren])[0].picked_by).toBe('25 MG')
  })

  it('leaves the name to the pharmacist when the dose fits several products, or none, or there is none', () => {
    const both = { ...voltaren, candidates: voltaren.candidates.map((c) => ({ ...c, presentations: [pres('PH', '25 mg tablet', '25 mg')] })) }
    expect(pickByDose('Voltaren 25mg', [both])[0].kind).toBe('ambiguous')
    expect(pickByDose('Voltaren 100mg', [voltaren])[0].kind).toBe('ambiguous')
    expect(pickByDose('Voltaren BD', [voltaren])[0].kind).toBe('ambiguous')
  })

  it('never takes a dose from the next line, or one written after another medicine', () => {
    expect(pickByDose('Voltaren\n25mg', [voltaren])[0].kind).toBe('ambiguous')
    expect(pickByDose('Voltaren, Warfarin 25mg', [voltaren, warfarin])[0].kind).toBe('ambiguous')
  })

  it('never matches a modified-release presentation, nor one whose strength is not paired', () => {
    const sr = { ...voltaren, candidates: [
      { ...voltaren.candidates[0], presentations: [pres('PH', '25 mg Sustained-Release Tablet', '25 mg')] },
      { ...voltaren.candidates[1], presentations: [pres('US', '25 mg tablet', null)] },
    ] }
    expect(pickByDose('Voltaren 25mg', [sr])[0].kind).toBe('ambiguous')
  })

  it('leaves every other row as it was', () => {
    expect(pickByDose('Warfarin 5mg', [warfarin])).toEqual([warfarin])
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

  // Owner, 2026-10-27: "Paracetamol500mg" read nothing. The parser now tries a word's letters
  // alone when the whole word is no name; the read-back marks the letters it matched.
  it('marks a name whose dose is stuck to it, and a brand that ends in digits whole', () => {
    expect(marked(readBack('Paracetamol500mg TID', [{ kind: 'drug', drug_name: 'Acetaminophen', matched_text: 'paracetamol' }])))
      .toEqual([['Paracetamol', 'read']])
    expect(marked(readBack('Para500 1 tab', [{ kind: 'product', product_id: 3, brand: 'Para500', matched_text: 'para500' }])))
      .toEqual([['Para500', 'read']])
  })

  it('still never marks a short name inside a longer word with digits', () => {
    expect(marked(readBack('B12 tab', [{ kind: 'drug', drug_name: 'B', matched_text: 'b' }]))).toEqual([])
  })

  it('marks nothing when nothing was read', () => {
    expect(readBack('5mg OD', [])).toEqual([{ text: '5mg OD', kind: null }])
  })
})

// Combination names (docs/audit/2026-10-27-combination-names-spec.md §4): a slot holds one by its
// name, as `combination:<name>`, and the check sends it among the names.
describe('combination names', () => {
  const row = {
    kind: 'combination', name: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'],
    country_codes: ['PH', 'US'], matched_text: 'co-amoxiclav',
  }

  it('round-trips a name through its token, and sends it as a name', () => {
    expect(combinationNameOf(combinationToken('Co-amoxiclav'))).toBe('Co-amoxiclav')
    expect(combinationNameOf('Co-amoxiclav')).toBe(null)
    expect(productIdOf(combinationToken('Co-amoxiclav'))).toBe(null)
    expect(splitSelection(['combination:Co-amoxiclav', 'product:3'])).toEqual({ drugs: ['Co-amoxiclav'], products: [3] })
  })

  it('fills a slot with a pasted combination name, under its name, with no note', () => {
    expect(slotFromParsed(row)).toEqual({
      name: 'combination:Co-amoxiclav', label: 'Co-amoxiclav', detail: productDetail(row), query: null, note: null,
    })
  })

  it('marks a pasted combination name read, and the dose beside it picks nothing', () => {
    const text = 'Co-amoxiclav 625mg TID'
    expect(pickByDose(text, [row])).toEqual([row])
    expect(readBack(text, [row])).toEqual([
      { text: 'Co-amoxiclav', kind: 'read' }, { text: ' 625mg TID', kind: null },
    ])
  })
})
