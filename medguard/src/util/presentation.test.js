import { afterEach, describe, expect, it } from 'vitest'
import { asWritten, formLabel, formsLine, formsTable, groupForms, inBoth, isModifiedRelease, productDetail, strengthMatch, strengthsByPosition } from './presentation'
import { setPhNames } from './phNames'

// A presentation as the public API serves it.
const pres = (label, dosage_form, route, country, strengths) => ({ label, dosage_form, route, country, strengths })
const one = (strength, ingredient = 'acetaminophen') => [{ ingredient, strength }]

const BIOGESIC = [
  pres('500 mg Tablet', 'tablet', 'oral', 'PH', one('500 mg')),
  pres('120 mg/5 mL Syrup (Orange Flavor)', 'syrup', 'oral', 'PH', one('120 mg/5 mL')),
]
const PANADOL = [
  pres('500 mg tablet', 'tablet', 'oral', 'SG', one('500 mg')),
  pres('acetaminophen 32 MG/ML Oral Solution', 'solution', 'oral', 'US', one('32 mg/mL')),
  pres('acetaminophen 500 MG Oral Tablet', 'tablet', 'oral', 'US', one('500 mg')),
]
const VOLTAREN = [
  pres('25 mg Enteric Coated Tablet', 'tablet', 'oral', 'PH', one('25 mg', 'diclofenac')),
  pres('25 mg/mL Solution for Injection (IM/IV)', 'solution', 'parenteral', 'PH', one('25 mg/mL', 'diclofenac')),
]
const ALAXAN = [
  pres('200 mg/325 mg Tablet', 'tablet', 'oral', 'PH', [
    { ingredient: 'ibuprofen', strength: '200 mg' },
    { ingredient: 'acetaminophen', strength: '325 mg' },
  ]),
]
const REORDERED = [
  pres('10 mg/2 mg/500 mg Tablet', 'tablet', 'oral', 'PH', [
    { ingredient: 'phenylephrine', strength: '10 mg' },
    { ingredient: 'chlorpheniramine', strength: '2 mg' },
    { ingredient: 'acetaminophen', strength: '500 mg' },
  ]),
  pres('2 mg/10 mg/500 mg Tablet', 'tablet', 'oral', 'PH', [
    { ingredient: 'chlorpheniramine', strength: '2 mg' },
    { ingredient: 'phenylephrine', strength: '10 mg' },
    { ingredient: 'acetaminophen', strength: '500 mg' },
  ]),
]
const TYLENOL = [pres('650 mg Extended-Release Tablet', 'tablet', 'oral', 'US', one('650 mg'))]

describe('isModifiedRelease', () => {
  it('spots release modifiers', () => {
    for (const label of [
      '650 mg Extended-Release Tablet', '25 mg Enteric Coated Tablet',
      '8 HR acetaminophen 650 MG Extended Release Oral Tablet',
      'Tablet ER', '10 mg SR Tablet', '30 mg XR Capsule', '20 mg CR Tablet', 'Tablet MR',
      '10 mg Sustained Release Tablet', '10 mg Sustained-Release Tablet', 'Prolonged-release tablet',
      'Controlled Release Tablet', 'Modified-Release Capsule', 'Delayed Release Capsule',
      '40 mg Enteric-Coated Tablet', '20 mg Gastro-Resistant Tablet', 'gastro resistant capsule',
      'Long Acting Injection', 'long-acting tablet', 'Medroxyprogesterone Depot Injection', '500 mg Retard Tablet',
    ]) expect(isModifiedRelease(label), label).toBe(true)
  })

  it('spots the Philippine register\'s own spellings', () => {
    for (const label of [
      '500 mg Extended-Released Tablet', '2 mg Prolonged-Released Tablet',
      'Powder For Prolong-Release Suspension for Injection', 'Delayed Released Capsule',
      'Delayed-Released Tablet', 'Enteric Film-Coated Tablet', '40 mg Enteric-Film Coated Tablet',
    ]) expect(isModifiedRelease(label), label).toBe(true)
  })

  it('spots the brand-style marks, as whole words', () => {
    for (const text of [
      'Tegretol CR 200', 'Xanax XR Extended-Release', 'Nifecard XL', 'Adalat LA 30', 'Ritalin LA',
      'Aspec-EC', 'Nexium Mups', 'Losec MUPS', 'MST Continus', 'Doxyline Enteric', 'Penrazol Enteric',
      'Nifetex-TR', 'Dilzem SA', 'Clarityn-D 24Hour Extended', 'Clarityn-D 12Hour Repetabs',
      '240 mg Slow-Release Tablet', '2 mg/mL Pegylated Liposomal Concentrate Solution for I.V. Infusion',
      'amphotericin B liposomal 50 MG Injection',
    ]) expect(isModifiedRelease(text), text).toBe(true)
    for (const text of ['Xlax', 'Lamictal', 'Ecotrin', 'Continuum', 'Tegretol', 'Xanax', 'Sa-Cee', 'Lifegesic OD', 'Qurled Lp']) {
      expect(isModifiedRelease(text), text).toBe(false)
    }
  })

  it('leaves coatings and forms that are not a release alone', () => {
    for (const label of [
      '500 mg Film-Coated Tablet', '160 MG Chewable Tablet', '1000 mg Effervescent Tablet',
      '500 mg Tablet', '120 mg/5 mL Syrup (Orange Flavor)', '1 g Cream', null, undefined,
    ]) expect(isModifiedRelease(label), String(label)).toBe(false)
  })
})

describe('formLabel', () => {
  it('names an injectable solution or suspension an injection, and a powder for injection', () => {
    expect(formLabel('solution', 'parenteral')).toBe('injection')
    expect(formLabel('suspension', 'parenteral')).toBe('injection')
    expect(formLabel('powder', 'parenteral')).toBe('powder for injection')
    expect(formLabel('emulsion', 'parenteral')).toBe('emulsion for injection')
  })

  it('names an ophthalmic, otic, nasal, inhaled, vaginal or rectal form by where it goes', () => {
    expect(formLabel('solution', 'ophthalmic')).toBe('eye solution')
    expect(formLabel('ointment', 'ophthalmic')).toBe('eye ointment')
    expect(formLabel('suspension', 'otic')).toBe('ear suspension')
    expect(formLabel('spray', 'nasal')).toBe('nasal spray')
    expect(formLabel('solution', 'nasal')).toBe('nasal solution')
    expect(formLabel('powder', 'inhalation')).toBe('inhaled powder')
    expect(formLabel('solution', 'inhalation')).toBe('inhaled solution')
    expect(formLabel('tablet', 'vaginal')).toBe('vaginal tablet')
    expect(formLabel('cream', 'vaginal')).toBe('vaginal cream')
    expect(formLabel('cream', 'rectal')).toBe('rectal cream')
  })

  it('adds nothing where the form already says its route, or the route is oral, topical or transdermal', () => {
    expect(formLabel('injection', 'parenteral')).toBe('injection')
    expect(formLabel('infusion', 'parenteral')).toBe('infusion')
    expect(formLabel('inhaler', 'inhalation')).toBe('inhaler')
    expect(formLabel('suppository', 'rectal')).toBe('suppository')
    expect(formLabel('enema', 'rectal')).toBe('enema')
    expect(formLabel('pessary', 'vaginal')).toBe('pessary')
    expect(formLabel('suppository', 'vaginal')).toBe('vaginal suppository')
    expect(formLabel('cream', 'topical')).toBe('cream')
    expect(formLabel('patch', 'transdermal')).toBe('patch')
    expect(formLabel('powder', 'oral')).toBe('powder')
    expect(formLabel('solution', null)).toBe('solution')
  })

  it('says where drops go', () => {
    expect(formLabel('drops', 'oral')).toBe('oral drops')
    expect(formLabel('drops', 'ophthalmic')).toBe('eye drops')
    expect(formLabel('drops', 'otic')).toBe('ear drops')
    expect(formLabel('drops', 'nasal')).toBe('nose drops')
  })

  it('says other for an unknown form and otherwise the stored word', () => {
    expect(formLabel(null, 'oral')).toBe('other')
    expect(formLabel('tablet', 'oral')).toBe('tablet')
    expect(formLabel('solution', 'oral')).toBe('solution')
    expect(formLabel('drops', null)).toBe('drops')
  })
})

describe('groupForms', () => {
  it('groups Panadol by country in code order, then form and route', () => {
    expect(groupForms(PANADOL)).toEqual([
      { country: 'SG', forms: [{ dosageForm: 'tablet', route: 'oral', strengths: ['500 mg'] }] },
      {
        country: 'US',
        forms: [
          { dosageForm: 'solution', route: 'oral', strengths: ['32 mg/mL'] },
          { dosageForm: 'tablet', route: 'oral', strengths: ['500 mg'] },
        ],
      },
    ])
  })

  it('sorts the countries whatever order the presentations arrive in', () => {
    expect(groupForms([...PANADOL].reverse()).map((g) => g.country)).toEqual(['SG', 'US'])
  })

  it('lists a form once with each distinct strength, in first-seen order', () => {
    const tablets = [
      pres('500 mg Tablet', 'tablet', 'oral', 'PH', one('500 mg')),
      pres('250 mg Tablet', 'tablet', 'oral', 'PH', one('250 mg')),
      pres('500 mg Tablet (Strawberry)', 'tablet', 'oral', 'PH', one('500 mg')),
    ]
    expect(groupForms(tablets)).toEqual([
      { country: 'PH', forms: [{ dosageForm: 'tablet', route: 'oral', strengths: ['500 mg', '250 mg'] }] },
    ])
  })

  it('keeps one form apart by route', () => {
    expect(groupForms(VOLTAREN)[0].forms.map((f) => [f.dosageForm, f.route]))
      .toEqual([['tablet', 'oral'], ['solution', 'parenteral']])
  })

  it('joins a combination its ingredients and strengths, by ingredient, whatever order the register used', () => {
    expect(groupForms(ALAXAN)[0].forms[0].strengths).toEqual(['acetaminophen 325 mg + ibuprofen 200 mg'])
  })

  // Decolgen's two registrations are "10 mg/2 mg/500 mg" and "2 mg/10 mg/500 mg": one tablet.
  it('lists one combination once when two registrations give its strengths in another order', () => {
    expect(groupForms(REORDERED)[0].forms[0].strengths)
      .toEqual(['acetaminophen 500 mg + chlorpheniramine 2 mg + phenylephrine 10 mg'])
  })

  it('gives the label exactly as written when no strength was paired', () => {
    const unpaired = [pres('1 g/2 mL Ampoule (Saphdecon)', 'solution', 'parenteral', 'SG', null)]
    expect(groupForms(unpaired)[0].forms[0].strengths).toEqual(['1 g/2 mL Ampoule (Saphdecon)'])
  })

  it('groups an unknown form under one other, with no route', () => {
    const odd = [
      pres('Kit A', null, 'oral', 'PH', null),
      pres('Kit B', null, null, 'PH', null),
    ]
    expect(groupForms(odd)).toEqual([
      { country: 'PH', forms: [{ dosageForm: null, route: null, strengths: ['Kit A', 'Kit B'] }] },
    ])
  })

  it('is empty for a drug looked up by name, which has no presentations', () => {
    expect(groupForms(undefined)).toEqual([])
    expect(groupForms([])).toEqual([])
  })

  it('shows a modified release by its label as written, never as the bare strength', () => {
    expect(groupForms(VOLTAREN)[0].forms[0].strengths).toEqual(['25 mg Enteric Coated Tablet'])
  })

  it('keeps an extended-release 650 mg and a plain 650 mg tablet of one product as two entries', () => {
    const both = [
      pres('650 mg Tablet', 'tablet', 'oral', 'US', one('650 mg')),
      pres('650 mg Extended-Release Tablet', 'tablet', 'oral', 'US', one('650 mg')),
    ]
    expect(groupForms(both)).toEqual([
      { country: 'US', forms: [{ dosageForm: 'tablet', route: 'oral', strengths: ['650 mg', '650 mg Extended-Release Tablet'] }] },
    ])
  })

  it('folds a form with no route into the one entry of that form with a known route', () => {
    // Biogesic: the oral drops suspension is stored oral, the strawberry one with no route.
    const suspensions = [
      pres('100 mg/mL Suspension (Oral Drops)', 'suspension', 'oral', 'PH', one('100 mg/mL')),
      pres('120 mg/5 mL Suspension (Strawberry Flavor)', 'suspension', null, 'PH', one('120 mg/5 mL')),
    ]
    expect(groupForms(suspensions)).toEqual([
      { country: 'PH', forms: [{ dosageForm: 'suspension', route: 'oral', strengths: ['100 mg/mL', '120 mg/5 mL'] }] },
    ])
    // Whichever comes first.
    expect(groupForms([...suspensions].reverse())[0].forms)
      .toEqual([{ dosageForm: 'suspension', route: 'oral', strengths: ['120 mg/5 mL', '100 mg/mL'] }])
  })

  it('keeps a form with no route apart when the label would differ or two known routes compete', () => {
    // A solution with no route is not known to be an injection.
    const solutions = [
      pres('25 mg/mL Injection', 'solution', 'parenteral', 'PH', one('25 mg/mL')),
      pres('5 mg/mL Solution', 'solution', null, 'PH', one('5 mg/mL')),
    ]
    expect(groupForms(solutions)[0].forms.map((f) => f.route)).toEqual(['parenteral', null])
    const creams = [
      pres('1% Cream', 'cream', 'topical', 'PH', one('1%')),
      pres('2% Cream', 'cream', 'vaginal', 'PH', one('2%')),
      pres('3% Cream', 'cream', null, 'PH', one('3%')),
    ]
    expect(groupForms(creams)[0].forms.map((f) => f.route)).toEqual(['topical', 'vaginal', null])
  })

  it('shows a paired strength with an unknown form by its label as written', () => {
    const odd = [pres('500 mg Kit', null, 'oral', 'PH', one('500 mg'))]
    expect(groupForms(odd)).toEqual([
      { country: 'PH', forms: [{ dosageForm: null, route: null, strengths: ['500 mg Kit'] }] },
    ])
  })
})

describe('strengthMatch', () => {
  const biogesic = { brand: 'Biogesic', presentations: BIOGESIC }
  const panadol = { brand: 'Panadol', presentations: PANADOL }

  it('finds the one form Biogesic and Panadol share, once', () => {
    expect(strengthMatch(biogesic, panadol)).toEqual({
      shared: [{ dosageForm: 'tablet', route: 'oral', strength: '500 mg' }],
      line: 'Both come as a 500 mg tablet.',
    })
  })

  it('lists several shared forms in the first side\'s order, each with its article', () => {
    const a = { brand: 'A', presentations: BIOGESIC }
    const b = { brand: 'B', presentations: [...PANADOL, pres('120 mg/5 mL Syrup', 'syrup', 'oral', 'SG', one('120 mg/5 mL'))] }
    const { shared, line } = strengthMatch(a, b)
    expect(shared.map((s) => s.strength)).toEqual(['500 mg', '120 mg/5 mL'])
    expect(line).toBe('Both come as a 500 mg tablet and a 120 mg/5 mL syrup.')
  })

  it('gives no article to a plural form, in either case', () => {
    const plural = [
      pres('5 g Granules', 'granules', 'oral', 'PH', one('5 g')),
      pres('10 mg/mL Oral Drops', null, 'oral', 'PH', null),
    ]
    expect(strengthMatch({ presentations: [plural[0]] }, { presentations: [plural[0]] }).line)
      .toBe('Both come as 5 g granules.')
    expect(strengthMatch({ brand: 'A', presentations: [plural[1]] }, { brand: 'B', presentations: BIOGESIC }).line)
      .toBe('A is 10 mg/mL Oral Drops; B is a 500 mg tablet or a 120 mg/5 mL syrup.')
  })

  it('joins three or more shared forms with commas and and, and gives plural drops no article', () => {
    const forms = [
      pres('500 mg Tablet', 'tablet', 'oral', 'PH', one('500 mg')),
      pres('250 mg Capsule', 'capsule', 'oral', 'PH', one('250 mg')),
      pres('100 mg/mL Drops', 'drops', 'oral', 'PH', one('100 mg/mL')),
    ]
    expect(strengthMatch({ presentations: forms }, { presentations: forms }).line)
      .toBe('Both come as a 500 mg tablet, a 250 mg capsule and 100 mg/mL oral drops.')
  })

  it('names a combination by its ingredients and strengths, and an for a vowel', () => {
    const { shared, line } = strengthMatch({ presentations: ALAXAN }, { presentations: ALAXAN })
    expect(shared).toEqual([{ dosageForm: 'tablet', route: 'oral', strength: 'acetaminophen 325 mg + ibuprofen 200 mg' }])
    expect(line).toBe('Both come as an acetaminophen 325 mg + ibuprofen 200 mg tablet.')
  })

  it('matches a combination whichever order the other register lists its ingredients', () => {
    const reversed = [pres('325 mg/200 mg Tablet', 'tablet', 'oral', 'SG', [...ALAXAN[0].strengths].reverse())]
    expect(strengthMatch({ presentations: ALAXAN }, { presentations: reversed }).shared).toHaveLength(1)
  })

  it('says an before a number that is spoken with a vowel', () => {
    const eight = [pres('800 mg Tablet', 'tablet', 'oral', 'PH', one('800 mg', 'ibuprofen'))]
    const odd = [pres('11 mg Tablet', 'tablet', 'oral', 'PH', one('11 mg', 'x'))]
    expect(strengthMatch({ presentations: eight }, { presentations: eight }).line).toBe('Both come as an 800 mg tablet.')
    expect(strengthMatch({ presentations: odd }, { presentations: odd }).line).toBe('Both come as an 11 mg tablet.')
    const hundred = [pres('110 mg Tablet', 'tablet', 'oral', 'PH', one('110 mg', 'x'))]
    expect(strengthMatch({ presentations: hundred }, { presentations: hundred }).line).toBe('Both come as a 110 mg tablet.')
  })

  it('does not match a modified release to a plain tablet of the same strength', () => {
    const plain = [pres('650 mg Tablet', 'tablet', 'oral', 'PH', one('650 mg'))]
    const { shared } = strengthMatch({ brand: 'Tylenol', presentations: TYLENOL }, { brand: 'Generic', presentations: plain })
    expect(shared).toEqual([])
  })

  it('does not match a release named only in the brand: Tegretol CR against Tegretol', () => {
    // Singapore's label is the strength and form; the release is in the brand.
    const cr = { brand: 'Tegretol CR 200', presentations: [pres('200 mg tablet, film coated', 'tablet', 'oral', 'SG', one('200 mg', 'carbamazepine'))] }
    const tegretol = { brand: 'Tegretol', presentations: [pres('200 mg Tablet', 'tablet', 'oral', 'PH', one('200 mg', 'carbamazepine'))] }
    for (const [a, b] of [[cr, tegretol], [tegretol, cr]]) {
      const { shared, line } = strengthMatch(a, b)
      expect(shared).toEqual([])
      expect(line).not.toMatch(/^Both come as/)
    }
    // The brand's side is stated in its own words.
    expect(strengthMatch(cr, tegretol).line).toBe('Tegretol CR 200 is a 200 mg tablet, film coated; Tegretol is a 200 mg tablet.')
  })

  it('does not match Xanax XR against Xanax', () => {
    const xr = { brand: 'Xanax XR Extended-Release', presentations: [
      pres('0.5 mg tablet, sugar coated', 'tablet', 'oral', 'SG', one('0.5 mg', 'alprazolam')),
      pres('1 mg tablet', 'tablet', 'oral', 'SG', one('1 mg', 'alprazolam')),
    ] }
    const xanax = { brand: 'Xanax', presentations: [
      pres('0.5 mg Tablet', 'tablet', 'oral', 'PH', one('0.5 mg', 'alprazolam')),
      pres('1 mg Tablet', 'tablet', 'oral', 'PH', one('1 mg', 'alprazolam')),
    ] }
    expect(strengthMatch(xr, xanax).shared).toEqual([])
    expect(strengthMatch(xr, xanax).line).not.toMatch(/^Both come as/)
    expect(strengthMatch(xanax, xr).shared).toEqual([])
  })

  it('says a powder for injection and an eye solution in the sentence, with the article', () => {
    const iv = [pres('1 g Powder for Injection (IV)', 'powder', 'parenteral', 'PH', one('1 g', 'ceftriaxone'))]
    expect(strengthMatch({ presentations: iv }, { presentations: iv }).line).toBe('Both come as a 1 g powder for injection.')
    const eye = [pres('0.5% Ophthalmic Solution', 'solution', 'ophthalmic', 'PH', one('0.5%', 'timolol'))]
    const oral = [pres('0.5% Oral Solution', 'solution', 'oral', 'PH', one('0.5%', 'timolol'))]
    expect(strengthMatch({ presentations: eye }, { presentations: eye }).line).toBe('Both come as a 0.5% eye solution.')
    expect(strengthMatch({ brand: 'A', presentations: eye }, { brand: 'B', presentations: oral }).line)
      .toBe('A is a 0.5% eye solution; B is a 0.5% solution.')
    const ear = [pres('5 mg/mL Ear Drops', 'drops', 'otic', 'PH', one('5 mg/mL', 'x'))]
    expect(strengthMatch({ presentations: ear }, { presentations: ear }).line).toBe('Both come as 5 mg/mL ear drops.')
  })

  it('does not match two modified releases either', () => {
    expect(strengthMatch({ presentations: TYLENOL }, { presentations: TYLENOL }).shared).toEqual([])
  })

  it('does not match an injection to an oral solution of the same strength', () => {
    const injection = [pres('25 mg/mL Solution for Injection', 'solution', 'parenteral', 'PH', one('25 mg/mL'))]
    const oral = [pres('25 mg/mL Oral Solution', 'solution', 'oral', 'US', one('25 mg/mL'))]
    expect(strengthMatch({ presentations: injection }, { presentations: oral }).shared).toEqual([])
  })

  it('does not match the same form at another strength', () => {
    const other = [pres('250 mg Tablet', 'tablet', 'oral', 'PH', one('250 mg'))]
    expect(strengthMatch({ presentations: BIOGESIC }, { presentations: other }).shared).toEqual([])
  })

  it('never matches a presentation whose strengths were not paired, or whose form or route is unknown', () => {
    const unpaired = [pres('500 mg Tablet', 'tablet', 'oral', 'PH', null)]
    const noRoute = [pres('500 mg Tablet', 'tablet', null, 'PH', one('500 mg'))]
    const noForm = [pres('500 mg', null, 'oral', 'PH', one('500 mg'))]
    for (const odd of [unpaired, noRoute, noForm]) {
      expect(strengthMatch({ presentations: odd }, { presentations: odd }).shared).toEqual([])
      expect(strengthMatch({ presentations: odd }, { presentations: BIOGESIC }).shared).toEqual([])
    }
  })

  it('has no line when either side has no presentations', () => {
    expect(strengthMatch({ presentations: undefined }, panadol)).toEqual({ shared: [], line: null })
    expect(strengthMatch(biogesic, { presentations: undefined })).toEqual({ shared: [], line: null })
    expect(strengthMatch(biogesic, { presentations: [] }).line).toBeNull()
    expect(strengthMatch({}, {}).line).toBeNull()
  })

  it('states each side in its own words when nothing is shared', () => {
    const alaxan = { brand: 'Alaxan', presentations: ALAXAN }
    expect(strengthMatch(alaxan, biogesic)).toEqual({
      shared: [],
      line: 'Alaxan is an acetaminophen 325 mg + ibuprofen 200 mg tablet; Biogesic is a 500 mg tablet or a 120 mg/5 mL syrup.',
    })
  })

  it('gives each side its first two distinct forms and says how many more there are', () => {
    const many = [
      pres('500 mg Tablet', 'tablet', 'oral', 'PH', one('500 mg')),
      pres('500 mg Tablet', 'tablet', 'oral', 'SG', one('500 mg')),
      pres('250 mg Capsule', 'capsule', 'oral', 'PH', one('250 mg')),
      pres('100 mg Suppository', 'suppository', 'rectal', 'PH', one('100 mg')),
      pres('50 mg Suppository', 'suppository', 'rectal', 'PH', one('50 mg')),
    ]
    const { line } = strengthMatch({ brand: 'Many', presentations: many }, { brand: 'Few', presentations: ALAXAN })
    expect(line).toBe(
      'Many is a 500 mg tablet, a 250 mg capsule or 2 more; Few is an acetaminophen 325 mg + ibuprofen 200 mg tablet.',
    )
  })

  it('still shows a modified release as one when nothing is shared, so the two sides do not read the same', () => {
    const plain = [pres('650 mg Tablet', 'tablet', 'oral', 'PH', one('650 mg'))]
    expect(strengthMatch({ brand: 'Tylenol', presentations: TYLENOL }, { brand: 'Generic', presentations: plain }).line)
      .toBe('Tylenol is a 650 mg Extended-Release Tablet; Generic is a 650 mg tablet.')
  })

  it('gives a side with no paired strengths its labels as written', () => {
    const cream = [pres('30 g Cream', 'cream', 'topical', 'PH', null), pres('Ointment 1%', 'ointment', 'topical', 'PH', null)]
    expect(strengthMatch({ brand: 'Cremo', presentations: cream }, { brand: 'Biogesic', presentations: BIOGESIC }))
      .toEqual({
        shared: [],
        line: 'Cremo is a 30 g Cream or an Ointment 1%; Biogesic is a 500 mg tablet or a 120 mg/5 mL syrup.',
      })
  })

  it('names a side by its brand, else what it was looked up as, else its drug name', () => {
    const odd = [pres('250 mg Tablet', 'tablet', 'oral', 'PH', one('250 mg'))]
    const line = (a) => strengthMatch(a, { brand: 'B', presentations: odd }).line
    expect(line({ brand: 'Biogesic', lookedUp: 'x', drugName: 'y', presentations: BIOGESIC })).toMatch(/^Biogesic is /)
    expect(line({ lookedUp: 'Paracetamol', drugName: 'y', presentations: BIOGESIC })).toMatch(/^Paracetamol is /)
    expect(line({ drugName: 'Acetaminophen', presentations: BIOGESIC })).toMatch(/^Acetaminophen is /)
  })
})

describe('inBoth', () => {
  const biogesic = { presentations: BIOGESIC }
  const panadol = { presentations: PANADOL }

  it("marks a card's groupForms strengths that strengthMatch shares, on each card", () => {
    const onPanadol = inBoth(panadol, biogesic)
    expect(onPanadol({ dosageForm: 'tablet', route: 'oral' }, '500 mg')).toBe(true)
    expect(onPanadol({ dosageForm: 'solution', route: 'oral' }, '32 mg/mL')).toBe(false)
    const onBiogesic = inBoth(biogesic, panadol)
    expect(onBiogesic({ dosageForm: 'tablet', route: 'oral' }, '500 mg')).toBe(true)
    expect(onBiogesic({ dosageForm: 'syrup', route: 'oral' }, '120 mg/5 mL')).toBe(false)
  })

  it('marks a combination on both cards when the other register lists its ingredients in another order', () => {
    const reversed = [pres('325 mg/200 mg Tablet', 'tablet', 'oral', 'SG', [...ALAXAN[0].strengths].reverse())]
    const a = { presentations: ALAXAN }
    const b = { presentations: reversed }
    const [formA] = groupForms(ALAXAN)[0].forms
    const [formB] = groupForms(reversed)[0].forms
    expect(inBoth(a, b)(formA, formA.strengths[0])).toBe(true)
    expect(inBoth(b, a)(formB, formB.strengths[0])).toBe(true)
  })

  it('marks the right strength after a form with no route is folded in', () => {
    const side = { presentations: [
      pres('120 mg/5 mL Suspension (Strawberry Flavor)', 'suspension', null, 'PH', one('120 mg/5 mL')),
      pres('100 mg/mL Suspension (Oral Drops)', 'suspension', 'oral', 'PH', one('100 mg/mL')),
    ] }
    const other = { presentations: [pres('100 mg/mL Oral Suspension', 'suspension', 'oral', 'SG', one('100 mg/mL'))] }
    const [form] = groupForms(side.presentations)[0].forms
    const mark = inBoth(side, other)
    expect(form.strengths.map((s) => [s, mark(form, s)])).toEqual([['120 mg/5 mL', false], ['100 mg/mL', true]])
  })

  it('never marks a modified release or a label shown as written', () => {
    const plain = { presentations: [pres('650 mg Tablet', 'tablet', 'oral', 'PH', one('650 mg'))] }
    const tylenol = { presentations: TYLENOL }
    const [form] = groupForms(TYLENOL)[0].forms
    expect(inBoth(tylenol, plain)(form, form.strengths[0])).toBe(false)
    // Nor the plain side's matching strength.
    const [plainForm] = groupForms(plain.presentations)[0].forms
    expect(inBoth(plain, tylenol)(plainForm, plainForm.strengths[0])).toBe(false)
  })

  it('never marks either card when the release is named only in a brand', () => {
    const cr = { brand: 'Tegretol CR 200', presentations: [pres('200 mg tablet, film coated', 'tablet', 'oral', 'SG', one('200 mg', 'carbamazepine'))] }
    const tegretol = { brand: 'Tegretol', presentations: [pres('200 mg Tablet', 'tablet', 'oral', 'PH', one('200 mg', 'carbamazepine'))] }
    const [crForm] = groupForms(cr.presentations, { brand: cr.brand })[0].forms
    const [form] = groupForms(tegretol.presentations, { brand: tegretol.brand })[0].forms
    expect(crForm.strengths).toEqual(['200 mg tablet, film coated'])
    expect(form.strengths).toEqual(['200 mg'])
    expect(inBoth(cr, tegretol)(crForm, crForm.strengths[0])).toBe(false)
    expect(inBoth(tegretol, cr)(form, form.strengths[0])).toBe(false)
  })

  it('marks nothing when the other side has no presentations', () => {
    expect(inBoth(biogesic, {})({ dosageForm: 'tablet', route: 'oral' }, '500 mg')).toBe(false)
    expect(inBoth(undefined, biogesic)({ dosageForm: 'tablet', route: 'oral' }, '500 mg')).toBe(false)
  })
})

describe('formsLine', () => {
  it('reads Voltaren as its enteric-coated tablet, by its label, and an injection', () => {
    expect(formsLine(VOLTAREN)).toBe('25 mg Enteric Coated Tablet, injection 25 mg/mL')
  })

  it('names the route of an eye solution and a powder for injection', () => {
    expect(formsLine([
      pres('0.5% Ophthalmic Solution', 'solution', 'ophthalmic', 'PH', one('0.5%', 'timolol')),
      pres('1 g Powder for Injection', 'powder', 'parenteral', 'PH', one('1 g', 'x')),
    ])).toBe('eye solution 0.5%, powder for injection 1 g')
  })

  it('reads every form of a brand that names a release by its label', () => {
    const cr = [pres('200 mg tablet, film coated', 'tablet', 'oral', 'SG', one('200 mg', 'carbamazepine'))]
    expect(formsLine(cr, { brand: 'Tegretol CR 200' })).toBe('200 mg tablet, film coated')
    expect(formsLine(cr, { brand: 'Tegretol' })).toBe('tablet 200 mg')
  })

  it('keeps an extended-release and a plain tablet of one strength apart', () => {
    const both = [
      pres('650 mg Tablet', 'tablet', 'oral', 'US', one('650 mg')),
      pres('650 mg Extended-Release Tablet', 'tablet', 'oral', 'US', one('650 mg')),
    ]
    expect(formsLine(both)).toBe('tablet 650 mg, 650 mg Extended-Release Tablet')
  })

  it('shows a paired strength with an unknown form by its label as written', () => {
    expect(formsLine([pres('500 mg Kit', null, 'oral', 'PH', one('500 mg'))])).toBe('500 mg Kit')
  })

  it('lists a form and strength once, whichever country lists it', () => {
    expect(formsLine(PANADOL)).toBe('tablet 500 mg, solution 32 mg/mL')
  })

  it('stops at max and counts the rest', () => {
    expect(formsLine(PANADOL, { max: 1 })).toBe('tablet 500 mg + 1 more')
    expect(formsLine([...BIOGESIC, ...VOLTAREN, ...ALAXAN], { max: 3 }))
      .toBe('tablet 500 mg, 25 mg Enteric Coated Tablet, tablet acetaminophen 325 mg + ibuprofen 200 mg + 2 more')
  })

  // A capped line must not hide the form most people mean behind the register's alphabetical
  // order: Biogesic's suspensions and syrups would otherwise push its 500 mg tablet out.
  it('puts tablets and capsules first', () => {
    expect(formsLine([
      pres('100 mg/mL Suspension', 'suspension', 'oral', 'PH', one('100 mg/mL')),
      pres('120 mg/5 mL Syrup', 'syrup', 'oral', 'PH', one('120 mg/5 mL')),
      pres('500 mg Capsule', 'capsule', 'oral', 'PH', one('500 mg')),
      pres('500 mg Tablet', 'tablet', 'oral', 'PH', one('500 mg')),
    ], { max: 2 })).toBe('capsule 500 mg, tablet 500 mg + 2 more')
  })

  it('lists one combination once when two registrations give its strengths in another order', () => {
    expect(formsLine(REORDERED)).toBe('tablet acetaminophen 500 mg + chlorpheniramine 2 mg + phenylephrine 10 mg')
  })

  it('shows a combination its ingredients and the label when a strength was not paired', () => {
    expect(formsLine(ALAXAN)).toBe('tablet acetaminophen 325 mg + ibuprofen 200 mg')
    expect(formsLine([pres('1 g/2 mL Ampoule', 'solution', 'parenteral', 'SG', null)])).toBe('1 g/2 mL Ampoule')
  })

  it('is empty when there are no presentations', () => {
    expect(formsLine(undefined)).toBe('')
    expect(formsLine([])).toBe('')
  })
})

// A medicine page's forms table: every brand of one country, each form once with the strengths
// brands list for it and how many brands come that way (Medicines, spec §7.3). Built here, not
// on the server, because the modified-release rule is this module's.
describe('formsTable', () => {
  const pres = (country, label, dosage_form, route, strength) => ({
    label, dosage_form, route, country, strengths: strength ? [{ ingredient: 'diclofenac', strength }] : null,
  })
  const brand = (id, name, ...presentations) => ({ product_id: id, brand: name, presentations })

  it('lists each form once, with the strengths its brands come in and how many brands', () => {
    const table = formsTable([
      brand(1, 'Biogesic', pres('PH', '500 mg Tablet', 'tablet', 'oral', '500 mg')),
      brand(2, 'Calpol', pres('PH', '500 mg Tablet', 'tablet', 'oral', '500 mg'), pres('PH', '250 mg/5 mL Syrup', 'syrup', 'oral', '250 mg/5 ml')),
      brand(3, 'Tempra', pres('PH', '650 mg Tablet', 'tablet', 'oral', '650 mg')),
    ], 'PH')
    expect(table).toEqual([
      { dosageForm: 'syrup', route: 'oral', strengths: ['250 mg/5 ml'], products: 1 },
      { dosageForm: 'tablet', route: 'oral', strengths: ['500 mg', '650 mg'], products: 3 },
    ])
  })

  it('reads only the chosen country, and nothing from another', () => {
    const table = formsTable([brand(1, 'Voltaren', pres('SG', '50 mg suppository', 'suppository', 'rectal', '50 mg'),
      pres('PH', '25 mg Tablet', 'tablet', 'oral', '25 mg'))], 'SG')
    expect(table.map((f) => f.dosageForm)).toEqual(['suppository'])
    expect(formsTable([brand(1, 'Voltaren', pres('SG', '50 mg suppository', 'suppository', 'rectal', '50 mg'))], 'PH')).toEqual([])
  })

  // Never filed under a plain strength: 100 mg sustained-release is not a 100 mg tablet.
  it('keeps a modified release, and an unpaired strength, by their labels as written', () => {
    const table = formsTable([
      brand(1, 'Cataflam', pres('PH', '100 mg Tablet', 'tablet', 'oral', '100 mg')),
      brand(2, 'Voltaren SR', pres('PH', '100 mg Sustained-Release Film-Coated Tablet', 'tablet', 'oral', '100 mg')),
      brand(3, 'Voltaren Emulgel', pres('PH', '1 g/100 g (1%) Emulgel', 'gel', null, null)),
    ], 'PH')
    const tablet = table.find((f) => f.dosageForm === 'tablet')
    expect(tablet.strengths).toEqual(['100 mg', '100 mg Sustained-Release Film-Coated Tablet'])
    expect(tablet.products).toBe(2)
    expect(table.find((f) => f.dosageForm === 'gel').strengths).toEqual(['1 g/100 g (1%) Emulgel'])
  })

  // Review, 2026-10-27: a suspension with no route in one brand and an oral one in another were
  // two rows (acetaminophen in the Philippines: 74 brands and 36), splitting the count.
  it('puts a form with no route under its one known route, across brands, as groupForms does within one', () => {
    const table = formsTable([
      brand(1, 'Tempra', pres('PH', '120 mg/5 mL Suspension', 'suspension', 'oral', '120 mg/5 ml')),
      brand(2, 'Calpol', pres('PH', '250 mg/5 mL Suspension', 'suspension', null, '250 mg/5 ml')),
    ], 'PH')
    expect(table).toEqual([{ dosageForm: 'suspension', route: 'oral', strengths: ['120 mg/5 ml', '250 mg/5 ml'], products: 2 }])
  })

  it('keeps a form with no route apart when its known routes are two, or its label would change', () => {
    const twoRoutes = formsTable([
      brand(1, 'A', pres('PH', '1% Cream', 'cream', 'topical', '1%')),
      brand(2, 'B', pres('PH', '1% Vaginal Cream', 'cream', 'vaginal', '1%')),
      brand(3, 'C', pres('PH', '2% Cream', 'cream', null, '2%')),
    ], 'PH')
    expect(twoRoutes).toHaveLength(3)
    const injection = formsTable([
      brand(1, 'A', pres('PH', '10 mg/mL Injection', 'solution', 'parenteral', '10 mg/ml')),
      brand(2, 'B', pres('PH', '5 mg/5 mL Solution', 'solution', null, '5 mg/5 ml')),
    ], 'PH')
    expect(injection).toHaveLength(2) // a solution is not known to be an injection
  })

  it('sorts numbers as numbers, and puts an unknown form last', () => {
    const table = formsTable([brand(1, 'X', pres('PH', '5 mg Tab', 'tablet', 'oral', '5 mg'), pres('PH', '10 mg Tab', 'tablet', 'oral', '10 mg'),
      pres('PH', '100 mg Tab', 'tablet', 'oral', '100 mg'), pres('PH', 'Something', null, null, null))], 'PH')
    expect(table[0].strengths).toEqual(['5 mg', '10 mg', '100 mg'])
    expect(table.at(-1).dosageForm).toBeNull()
  })
})

describe('productDetail, with Philippine names', () => {
  afterEach(() => setPhNames({}))

  it('says a paired strength by them too', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    expect(productDetail({ ingredients: ['Acetaminophen', 'Ibuprofen'], country_codes: ['PH'], presentations: ALAXAN }))
      .toBe('Paracetamol + Ibuprofen; Philippines: tablet paracetamol 325 mg + ibuprofen 200 mg')
  })

  it('still matches two presentations, and marks them, with the names loaded', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const a = { brand: 'Alaxan', presentations: ALAXAN }
    const b = { brand: 'Other', presentations: ALAXAN }
    expect(strengthMatch(a, b).line).toBe('Both come as a paracetamol 325 mg + ibuprofen 200 mg tablet.')
    const [g] = groupForms(ALAXAN)
    expect(inBoth(a, b)(g.forms[0], g.forms[0].strengths[0])).toBe(true)
  })

  it('says what a brand contains by them', () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    expect(productDetail({ ingredients: ['Acetaminophen', 'Phenylephrine'], country_codes: ['PH'], presentations: [] }))
      .toBe('Paracetamol + Phenylephrine; Philippines')
  })
})

// A combination's label gives its amounts in the register's order and does not say which ingredient
// each is, while MedGuard lists the ingredients in its own: Alaxan is ibuprofen 200 mg and
// paracetamol 325 mg on the register, and "Paracetamol + Ibuprofen; 200 mg/325 mg Tablet" read as
// the reverse (owner, 2026-11-02).
describe('a combination whose label gives its amounts by position', () => {
  const UNPAIRED = pres('200 mg/325 mg Tablet', 'tablet', 'oral', 'PH', null)
  const row = (presentations, ingredients = ['Acetaminophen', 'Ibuprofen']) => ({ ingredients, country_codes: ['PH'], presentations })

  it('says only the form on a line beside its ingredients', () => {
    expect(productDetail(row([UNPAIRED]))).toBe('Acetaminophen + Ibuprofen; Philippines: tablet')
  })

  it('keeps a paired strength, which names each ingredient', () => {
    expect(productDetail(row(ALAXAN))).toBe('Acetaminophen + Ibuprofen; Philippines: tablet acetaminophen 325 mg + ibuprofen 200 mg')
  })

  it("keeps a US label as written, since RxNorm's names each ingredient", () => {
    const us = pres('12 HR amoxicillin 1000 MG / clavulanate 62.5 MG Extended Release Oral Tablet', 'tablet', 'oral', 'US', null)
    expect(formsLine([us], { combination: true })).toBe(us.label)
  })

  it('never reads a modified release as the plain form, by its label or its brand', () => {
    const paired = [{ ingredient: 'bupropion', strength: '90 mg' }, { ingredient: 'naltrexone', strength: '8 mg' }]
    expect(formsLine([pres('90 mg/ 8 mg Extended Release Tablet', 'tablet', 'oral', 'PH', paired)], { combination: true }))
      .toBe('modified-release tablet')
    expect(formsLine([UNPAIRED], { combination: true, brand: 'Alaxan CR' })).toBe('modified-release tablet')
  })

  it('lists a form once, and not beside a paired strength of the same form', () => {
    const other = pres('325 mg/200 mg Tablet', 'tablet', 'oral', 'PH', null)
    const syrup = pres('100 mg/125 mg per 5 mL Syrup', 'syrup', 'oral', 'PH', null)
    expect(formsLine([UNPAIRED, other, syrup], { combination: true })).toBe('tablet, syrup')
    expect(formsLine([UNPAIRED, ...ALAXAN], { combination: true })).toBe('tablet acetaminophen 325 mg + ibuprofen 200 mg')
  })

  it('leaves out a label whose form MedGuard could not read', () => {
    const unknown = pres('10mg/1g Film-Coated Table', null, null, 'PH', null)
    expect(productDetail(row([unknown]))).toBe('Acetaminophen + Ibuprofen; Philippines')
  })

  it('leaves a single medicine as written, where there is no order to misread', () => {
    const single = pres('25 mg Enteric Coated Tablet', 'tablet', 'oral', 'PH', one('25 mg', 'diclofenac'))
    expect(productDetail(row([single], ['Diclofenac']))).toBe('Diclofenac; Philippines: 25 mg Enteric Coated Tablet')
  })

  it('tells a full page when it must say so, and only then', () => {
    const ingredients = [{ drugName: 'Acetaminophen' }, { drugName: 'Ibuprofen' }]
    expect(strengthsByPosition({ ingredients, presentations: [UNPAIRED] })).toBe(true)
    expect(strengthsByPosition({ ingredients, presentations: ALAXAN })).toBe(false)
    expect(strengthsByPosition({ ingredients: ingredients.slice(0, 1), presentations: [UNPAIRED] })).toBe(false)
    expect(strengthsByPosition({ ingredients, presentations: [pres('amoxicillin 500 MG / clavulanate 125 MG Extended Release Oral Tablet', 'tablet', 'oral', 'US', null)] })).toBe(false)
    expect(strengthsByPosition(null)).toBe(false)
  })
})

// HSA's data file joins the amounts of one presentation with "&&". That is its delimiter, not
// part of the strength, so a reader never sees it.
describe("Singapore's joined amounts", () => {
  const EVRA = pres('600 mcg/patch&&6 mg/patch patch', 'patch', 'transdermal', 'SG', null)
  const PACK = pres('125 mg&&80 mg capsule', 'capsule', 'oral', 'SG', null)

  it('reads them with a plus, spaced alike however the register spaced them', () => {
    expect(asWritten('30 mg&&20 mg&&10 mg tablet, film coated')).toBe('30 mg + 20 mg + 10 mg tablet, film coated')
    expect(asWritten('0.5 g/vial &&1.5 g/vial injection, powder, for solution'))
      .toBe('0.5 g/vial + 1.5 g/vial injection, powder, for solution')
  })

  it('changes nothing else in a label', () => {
    expect(asWritten('3.000mg & 3.250mg tablet, multilayer, extended release'))
      .toBe('3.000mg & 3.250mg tablet, multilayer, extended release')
    expect(asWritten(null)).toBeNull()
  })

  it('reads them so on a full page, in a compact list and in a sentence', () => {
    expect(groupForms([EVRA])[0].forms[0].strengths).toEqual(['600 mcg/patch + 6 mg/patch patch'])
    expect(formsLine([PACK])).toBe('125 mg + 80 mg capsule')
    expect(strengthMatch({ brand: 'Evra', presentations: [EVRA] }, { brand: 'Biogesic', presentations: BIOGESIC }).line)
      .toContain('Evra is a 600 mcg/patch + 6 mg/patch patch;')
  })

  it('still reads a release from the label', () => {
    const release = pres('2.5 mg&&5 mg tablet, film coated, extended release', 'tablet', 'oral', 'SG', [
      { ingredient: 'naloxone', strength: '2.5 mg' },
      { ingredient: 'oxycodone', strength: '5 mg' },
    ])
    expect(groupForms([release])[0].forms[0].strengths).toEqual(['2.5 mg + 5 mg tablet, film coated, extended release'])
  })
})
