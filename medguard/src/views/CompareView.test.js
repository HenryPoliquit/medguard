import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
// The page reads its picks from the address (the medicine pages' Compare links).
// Reactive, as vue-router's route is: Compare is kept alive between visits, so it must read a
// new address while it stays mounted.
const { hold } = vi.hoisted(() => ({ hold: { route: null } }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  hold.route = reactive({ query: {} })
  return {
    useRoute: () => hold.route,
    RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  }
})
// The field imports Vuetify's components, whose CSS vitest cannot load, and it is not
// what these tests are about.
vi.mock('@/components/DrugSearchField.vue', () => ({ default: { template: '<div />' } }))

import { api } from '@/util/api'
import { setPhNames } from '@/util/phNames'
import { STRENGTHS_BY_POSITION } from '@/config/site'
import CompareView from './CompareView.vue'

const route = hold.route
enableAutoUnmount(afterEach)

const stubs = { 'v-icon': true }

// The table: a row by its label, that row's value cells, and the columns' heads.
const rowOf = (w, label) => w.findAll('.cmp-table tbody tr').find((r) => r.find('th').text() === label)
const cells = (w, label) => rowOf(w, label)?.findAll('td') ?? []
const columns = (w) => w.findAll('.cmp-table thead th.cmp-col')

afterEach(() => { vi.restoreAllMocks(); route.query = {} })

// Looks one medicine up by typing it in the first field, and returns the page once the profile
// the API sent has rendered. (The example chips fill both fields since 2026-10-31.)
async function lookUp(profile) {
  vi.useFakeTimers()
  try {
    api.get.mockResolvedValue({ data: profile })
    const w = mount(CompareView, { global: { stubs } })
    w.vm.nameA = 'Panadol'
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    return w
  } finally {
    vi.useRealTimers()
  }
}

// Types two names, A then B, and returns the page once both profiles have rendered.
// `byName` maps each name to the profile the API answers it with.
async function compare(byName) {
  const [a, b] = Object.keys(byName)
  vi.useFakeTimers()
  try {
    api.get.mockImplementation((path) => Promise.resolve({ data: byName[decodeURIComponent(path.split('/').pop())] }))
    const w = mount(CompareView, { global: { stubs } })
    w.vm.nameA = a
    w.vm.nameB = b
    await vi.advanceTimersByTimeAsync(300)
    await flushPromises()
    return w
  } finally {
    vi.useRealTimers()
  }
}

// The shape GET /api/public/drugs/:name returns.
const acetaminophen = {
  drugName: 'Acetaminophen',
  genericName: 'acetaminophen',
  brandNames: ['Biogesic', 'Panadol'],
  className: 'Anilides',
  classAtc: 'N02BE',
  markets: [{ country: 'SG', brands: ['Biogesic', 'Panadol'], legalStatuses: ['general'] }],
  formularies: [],
}

describe('Compare', () => {
  it('says when the Philippine National Drug Formulary lists the medicine', async () => {
    const w = await lookUp({ ...acetaminophen, formularies: ['pndf'] })
    expect(rowOf(w, 'Formulary').text()).toContain('Philippine National Drug Formulary')
  })

  it('says nothing when no listing was matched, rather than calling the medicine unlisted', async () => {
    const w = await lookUp(acetaminophen)
    expect(w.find('.cmp-table').exists()).toBe(true)
    expect(w.find('.cmp-table').text()).not.toMatch(/formulary/i)
  })

  // The ingredient opens its medicine page, by DDInter's name (spec §7.4).
  it('links the active ingredient to its medicine page', async () => {
    const w = await lookUp(acetaminophen)
    const link = w.find('.ingredient-part a')
    expect(link.text()).toBe('acetaminophen')
    expect(link.attributes('href')).toBe('/medicines/Acetaminophen')
    expect(link.attributes('target')).toBeUndefined() // Compare has nothing to lose: same tab
  })

  it('still says it does not tell you whether two medicines are safe together', () => {
    const w = mount(CompareView, { global: { stubs } })
    expect(w.text()).toContain('does not tell you whether two medicines are safe to take together')
  })

  // On a phone the readout sits below the fields, not beside them.
  it('never points left or right, which a phone layout makes false', () => {
    const w = mount(CompareView, { global: { stubs } })
    expect(w.text()).not.toMatch(/on the (left|right)/)
  })
})

// Page reorganisation (2026-10-31): Compare puts two medicines side by side; one medicine on its
// own has its page.
describe('Compare, for two', () => {
  it('offers example pairs that fill both fields', async () => {
    const w = mount(CompareView, { global: { stubs } })
    const chips = w.findAll('.example-chip')
    expect(chips.map((c) => c.text())).toEqual(['Panadol and Biogesic', 'Lipitor and Crestor', 'Alaxan and Medicol'])
    await chips[0].trigger('click')
    expect([w.vm.nameA, w.vm.nameB]).toEqual(['Panadol', 'Biogesic'])
  })

  it('asks for a second medicine while only one is picked', async () => {
    const w = await lookUp(acetaminophen)
    expect(w.text()).toContain('Add a second medicine to compare them.')
  })

  it('stops asking once both are picked', async () => {
    const w = await compare({ Panadol: acetaminophen, Biogesic: acetaminophen })
    expect(w.text()).not.toContain('Add a second medicine')
  })

  it('links a medicine looked up by name to its page', async () => {
    const w = await lookUp(acetaminophen)
    const link = columns(w)[0].findAll('a').find((a) => a.text() === 'Medicine details')
    expect(link.attributes('href')).toBe('/medicines/Acetaminophen')
  })
})

describe('Compare, when a name is not looked up', () => {
  async function failWith(status) {
    vi.useFakeTimers()
    try {
      api.get.mockRejectedValue(Object.assign(new Error('no'), { status, kind: { 404: 'not-found', 409: 'ambiguous' }[status] ?? 'failed' }))
      const w = mount(CompareView, { global: { stubs } })
      w.vm.nameA = 'Neozep'
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      return w
    } finally {
      vi.useRealTimers()
    }
  }

  it('shows a name matching several products, or none, in amber, never as a failure', async () => {
    const several = await failWith(409)
    expect(several.find('.warn-strip').text()).toContain('matches several products')
    expect(several.find('.error-strip').exists()).toBe(false)
    const none = await failWith(404)
    expect(none.find('.warn-strip').text()).toContain('couldn’t find that medicine')
    expect(none.find('.error-strip').exists()).toBe(false)
  })

  it('shows a failed lookup in red, and never as "couldn\'t find"', async () => {
    const w = await failWith(500)
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.find('.warn-strip').exists()).toBe(false)
  })

  it('asks again when Try again is pressed', async () => {
    const w = await failWith(500)
    api.get.mockReset()
    api.get.mockResolvedValue({ data: neozep })
    // By the event, not a click: the page rendered under fake timers, whose clock ran ahead, and
    // Vue ignores an event older than its listener.
    w.findComponent({ name: 'FailedState' }).vm.$emit('retry')
    await flushPromises()
    expect(api.get).toHaveBeenCalledWith('/api/public/drugs/Neozep')
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(columns(w)[0].text()).toContain('Neozep')
  })

  it('offers the products a name could mean, and picks by the one chosen', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockRejectedValue(Object.assign(new Error('ambiguous'), {
        status: 409, kind: 'ambiguous',
        candidates: [
          { productId: 8377, brand: 'Voltaren', countryCodes: ['SG', 'PH'], ingredients: ['Diclofenac'] },
          { productId: 634544, brand: 'Voltaren', countryCodes: ['US'], ingredients: ['Diclofenac (topical)'] },
        ],
      }))
      const w = mount(CompareView, { global: { stubs } })
      w.vm.nameA = 'Voltaren'
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      const choices = w.findAll('.warn-strip .cmp-choice')
      expect(choices.map((c) => c.text())).toEqual([
        'Diclofenac Registered in Singapore and the Philippines', 'Diclofenac (topical) Sold in the US',
      ])
      await choices[1].trigger('click')
      expect(w.vm.nameA).toEqual({ title: 'Voltaren', value: 'product:634544' })
    } finally {
      vi.useRealTimers()
    }
  })
})

// The shape GET /api/public/products/:id returns for a combination.
const neozep = {
  kind: 'product',
  brand: 'Neozep',
  ingredients: [
    { drugName: 'Acetaminophen', genericName: 'acetaminophen', className: 'Anilides', classAtc: 'N02BE' },
    { drugName: 'Chlorpheniramine', genericName: 'chlorpheniramine', className: 'Substituted alkylamines', classAtc: 'R06AB' },
    { drugName: 'Phenylephrine', genericName: 'phenylephrine', className: 'Sympathomimetics', classAtc: 'R01BA' },
  ],
  markets: [{ country: 'SG', brands: ['Neozep'], legalStatuses: [] }],
  formularies: [],
}

describe('Compare, for a combination', () => {
  it('writes an ingredient by its Philippine name where it has one, still linking its page', async () => {
    const ph = { ...neozep, ingredients: neozep.ingredients.map((i) => ({ ...i, phName: { Acetaminophen: 'Paracetamol', Chlorpheniramine: 'Chlorphenamine' }[i.drugName] ?? null })) }
    const w = await lookUp(ph)
    expect(w.findAll('.ingredient-part a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['paracetamol', '/medicines/Acetaminophen'],
      ['chlorphenamine', '/medicines/Chlorpheniramine'],
      ['phenylephrine', '/medicines/Phenylephrine'],
    ])
  })

  it('links each active ingredient to its medicine page', async () => {
    const w = await lookUp(neozep)
    expect(w.findAll('.ingredient-part a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['acetaminophen', '/medicines/Acetaminophen'],
      ['chlorpheniramine', '/medicines/Chlorpheniramine'],
      ['phenylephrine', '/medicines/Phenylephrine'],
    ])
  })

  it('lists each active ingredient with its class, and no formulary line when none matched', async () => {
    const w = await lookUp(neozep)
    const block = rowOf(w, 'Active ingredients')
    expect(block.text()).toContain('chlorpheniramine')
    expect(block.text()).toContain('Substituted alkylamines')
    expect(w.find('.cmp-table').text()).not.toMatch(/formulary/i)
  })

  it('says when two medicines are two sources of one ingredient', async () => {
    vi.useFakeTimers()
    try {
      api.get.mockImplementation((path) => Promise.resolve({ data: path.includes('Neozep') ? neozep : acetaminophen }))
      const w = mount(CompareView, { global: { stubs } })
      w.vm.nameA = 'Panadol'
      w.vm.nameB = 'Neozep'
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      const verdict = w.find('.verdict')
      expect(verdict.text()).toContain('Shares an ingredient')
      expect(verdict.find('.verdict-sources').text()).toBe('Together, they are two sources of acetaminophen.')
    } finally {
      vi.useRealTimers()
    }
  })
})

// A product looked up as itself: the countries that register it and what it comes as there.
const pres = (label, dosage_form, route, country, strength) => ({
  label, dosage_form, route, country, strengths: [{ ingredient: 'acetaminophen', strength }],
})
const biogesic = {
  ...acetaminophen,
  countryCodes: ['PH'],
  presentations: [
    pres('500 mg Tablet', 'tablet', 'oral', 'PH', '500 mg'),
    pres('120 mg/5 mL Syrup (Orange Flavor)', 'syrup', 'oral', 'PH', '120 mg/5 mL'),
  ],
}
const panadol = {
  ...acetaminophen,
  countryCodes: ['SG', 'US'],
  presentations: [
    pres('500 mg tablet', 'tablet', 'oral', 'SG', '500 mg'),
    pres('acetaminophen 32 MG/ML Oral Solution', 'solution', 'oral', 'US', '32 mg/mL'),
    pres('acetaminophen 500 MG Oral Tablet', 'tablet', 'oral', 'US', '500 mg'),
  ],
}
// A drug looked up by its own name: no product, so no countries and no presentations.
const warfarin = {
  drugName: 'Warfarin', genericName: 'warfarin', className: 'Vitamin K antagonists', classAtc: 'B01AA', formularies: [],
}

describe('Compare, forms and strengths', () => {
  it('Compare states the strength match under the verdict', async () => {
    const w = await compare({ Biogesic: biogesic, Panadol: panadol })
    const text = w.find('.verdict').text()
    expect(text).toContain('Same medicine')
    expect(text.indexOf('Both come as a 500 mg tablet.')).toBeGreaterThan(text.indexOf('Same medicine'))
  })

  it('each column lists its forms by country, the strength in both marked', async () => {
    const w = await compare({ Biogesic: biogesic, Panadol: panadol })
    expect(cells(w, 'Where on record').map((c) => c.text())).toEqual([
      'Registered in the Philippines', 'Registered in Singapore; sold in the US',
    ])

    const [bio, pan] = cells(w, 'Forms and strengths')
    expect(pan.text()).toContain('Singapore')
    expect(pan.text()).toContain('US')
    const marked = (c) => c.findAll('.form-strength.hl').map((s) => s.text())
    // Both of Panadol's 500 mg tablets are in both; its oral solution is not.
    expect(marked(pan)).toEqual(['500 mg', '500 mg'])
    // Biogesic's tablet is marked, its syrup is not.
    expect(marked(bio)).toEqual(['500 mg'])
    // Colour never says it alone.
    expect(w.find('.cmp-key').text()).toContain('both')
    expect(w.find('.cmp-table').text()).not.toContain('in both')
  })

  it('names the country of its forms whenever the product is on record in more than one', async () => {
    // Registered in Singapore too, with no presentation there: the forms are still the Philippines'.
    const w = await lookUp({ ...biogesic, countryCodes: ['PH', 'SG'] })
    expect(cells(w, 'Where on record')[0].text()).toBe('Registered in the Philippines and Singapore')
    expect(w.findAll('.forms-country-name').map((n) => n.text())).toEqual(['Philippines'])
  })

  it('names no country beside the forms of a product on record in one', async () => {
    const w = await lookUp(biogesic)
    expect(w.find('.forms-country-name').exists()).toBe(false)
  })

  it('a drug looked up by name shows no strength line', async () => {
    const w = await compare({ Warfarin: warfarin, Biogesic: biogesic })
    expect(w.find('.verdict').exists()).toBe(true)
    expect(w.text()).not.toContain('Both come as')
    expect(w.find('.strength-line').exists()).toBe(false)
    expect(cells(w, 'Where on record')[0].text()).toBe('')
    expect(cells(w, 'Forms and strengths')[0].text()).toBe('')
  })

  it('shows no brand lists, no country selector and no supply chip', async () => {
    const w = await lookUp(panadol)
    expect(w.find('#market-select').exists()).toBe(false)
    expect(w.find('.brand-chip').exists()).toBe(false)
    expect(w.text()).not.toContain('General sale')
  })
})

// One table (docs/audit/2026-11-02-ui-redesign-spec.md, Pages).
describe('Compare, as one table', () => {
  const ingredient = (genericName, className) => ({ drugName: genericName, genericName, className, classAtc: null })
  const alaxan = {
    kind: 'product', brand: 'Alaxan', formularies: [], countryCodes: ['PH'], presentations: [],
    ingredients: [
      { ...ingredient('acetaminophen', 'Anilides'), drugName: 'Acetaminophen', phName: 'Paracetamol' },
      { ...ingredient('ibuprofen', 'Propionic acid derivatives'), drugName: 'Ibuprofen' },
    ],
  }
  // As the API sends a brand of one medicine: its drug's fields, and a one-item ingredient list.
  const paracetamol = {
    ...biogesic, kind: 'drug', brand: 'Biogesic', phName: 'Paracetamol',
    ingredients: [{ drugName: 'Acetaminophen', genericName: 'acetaminophen', phName: 'Paracetamol', className: 'Anilides', classAtc: 'N02BE' }],
  }

  it('heads a column per medicine and marks the shared ingredient in both', async () => {
    const w = await compare({ Biogesic: paracetamol, Alaxan: alaxan })
    expect(columns(w).map((c) => c.find('.cmp-name').text())).toEqual(['Biogesic', 'Alaxan'])
    const marked = cells(w, 'Active ingredients').map((c) => c.findAll('.hl').map((m) => m.text()))
    expect(marked).toEqual([['paracetamol'], ['paracetamol']])
    expect(rowOf(w, 'Active ingredients').text()).toContain('ibuprofen')
    // A single medicine's class is its own row, never repeated beside its ingredient.
    expect(cells(w, 'Active ingredients')[0].text()).toBe('paracetamol')
  })

  it('reads its rows in order, leaving out one nothing fills', async () => {
    const w = await compare({ Biogesic: paracetamol, Alaxan: alaxan })
    expect(w.findAll('.cmp-table tbody th').map((h) => h.text())).toEqual([
      'Where on record', 'Active ingredients', 'Class', 'Forms and strengths',
    ])
    // The class row is for single medicines: a combination's classes sit beside its ingredients.
    expect(cells(w, 'Class').map((c) => c.text())).toEqual(['Anilides', ''])
  })

  it('says a strength with no ingredient named may not match the order of the ingredients', async () => {
    const unpaired = { ...alaxan, presentations: [{ label: '200 mg/325 mg Tablet', dosage_form: 'tablet', route: 'oral', country: 'PH', strengths: null }] }
    const w = await compare({ Biogesic: paracetamol, Alaxan: unpaired })
    expect(cells(w, 'Forms and strengths')[1].text()).toContain('200 mg/325 mg Tablet')
    expect(w.find('.cmp-order-note').text()).toBe(STRENGTHS_BY_POSITION)
  })

  it('says nothing about order when no strength could be misread', async () => {
    const w = await compare({ Biogesic: paracetamol, Alaxan: alaxan })
    expect(w.find('.cmp-order-note').exists()).toBe(false)
  })

  it('shows one medicine as one column and asks for the second', async () => {
    const w = await lookUp(alaxan)
    expect(columns(w)).toHaveLength(1)
    expect(w.findAll('.cmp-table tbody tr')[0].findAll('td')).toHaveLength(1)
    expect(w.text()).toContain('Add a second medicine to compare them.')
  })

  it('renders every ingredient of a five-ingredient combination in its cell', async () => {
    const names = ['acetaminophen', 'caffeine', 'chlorpheniramine', 'phenylephrine', 'dextromethorphan']
    const w = await lookUp({ ...alaxan, ingredients: names.map((n) => ingredient(n, null)) })
    expect(cells(w, 'Active ingredients')[0].findAll('.ingredient-part').map((p) => p.text())).toEqual(names)
  })

  it('says what is compared before anything is picked, with the examples beside it', () => {
    const w = mount(CompareView, { global: { stubs } })
    expect(w.find('.cmp-table').exists()).toBe(false)
    expect(w.find('.empty-say').text()).toContain('Enter two medicines')
    expect(w.find('.empty-action .example-chip').exists()).toBe(true)
  })

  it('says the verdict in words, with no glyph and no tinted card', async () => {
    const w = await compare({ Biogesic: biogesic, Panadol: panadol })
    expect(w.find('.verdict').text()).not.toMatch(/[=≈≠∩]/)
    expect(w.find('.verdict').classes()).not.toContain('paper-card')
  })
})

describe('Compare, in words', () => {
  it('never says a medicine is sold, for a product registered only in the Philippines', async () => {
    // The Philippine and Singapore lists are registers: a registration is not a shelf.
    const w = await lookUp(biogesic)
    expect(cells(w, 'Where on record')[0].text()).toBe('Registered in the Philippines')
    expect(w.text()).not.toMatch(/\bsold\b/i)
  })
})

// The medicine pages link here with the product to start from: /compare?a=product:28928.
describe('Compare, picks from the address', () => {
  const product = { ...biogesic, brand: 'Biogesic' } // a product's profile names its brand
  const open = async (query, answers) => {
    route.query = query
    vi.useFakeTimers()
    try {
      api.get.mockImplementation((path) => Promise.resolve({ data: answers[path] }))
      const w = mount(CompareView, { global: { stubs } })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      return w
    } finally {
      vi.useRealTimers()
    }
  }

  it('starts with the product the address names, picked under its brand, and looks it up', async () => {
    const w = await open({ a: 'product:28928' }, { '/api/public/products/28928': product })
    expect(w.vm.nameA).toEqual({ title: 'Biogesic', value: 'product:28928' })
    expect(w.find('.cmp-table').text()).toContain('Biogesic')
    expect(w.vm.nameB).toBeNull()
    // Opened from a medicine page with one pick: the card, and the ask for a second.
    expect(w.text()).toContain('Add a second medicine to compare them.')
  })

  it('links a product looked up by its id to its brand page', async () => {
    const w = await open({ a: 'product:28928', b: 'Warfarin' }, {
      '/api/public/products/28928': product, '/api/public/drugs/Warfarin': warfarin,
    })
    const [first, second] = columns(w)
    const link = first.findAll('a').find((a) => a.text() === 'Brand details')
    expect(link.attributes('href')).toBe('/brands/28928')
    // A drug looked up by its name is no one brand.
    expect(second.findAll('a').some((a) => a.text() === 'Brand details')).toBe(false)
  })

  it('links a brand typed by name to its brand page, by the product the API resolved', async () => {
    const w = await open({ a: 'Biogesic', b: 'Warfarin' }, {
      '/api/public/drugs/Biogesic': { ...product, productId: 28928 }, '/api/public/drugs/Warfarin': warfarin,
    })
    const link = columns(w)[0].findAll('a').find((a) => a.text() === 'Brand details')
    expect(link.attributes('href')).toBe('/brands/28928')
  })

  it('takes both picks, and a plain drug name as typed', async () => {
    const w = await open({ a: 'product:28928', b: 'Warfarin' }, {
      '/api/public/products/28928': product,
      '/api/public/drugs/Warfarin': warfarin,
    })
    expect(w.vm.nameB).toBe('Warfarin')
    expect(columns(w)).toHaveLength(2)
  })

  const refusing = (kind) => async (query) => {
    route.query = query
    api.get.mockRejectedValue(Object.assign(new Error('no'), { status: kind === 'not-found' ? 404 : 503, kind }))
    const w = mount(CompareView, { global: { stubs } })
    await flushPromises()
    return w
  }

  it('leaves the pick empty, and says nothing wrong, when the product is not found', async () => {
    const w = await refusing('not-found')({ a: 'product:999999' })
    expect(w.vm.nameA).toBeNull()
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  // Audit, 2026-11-24: an outage left the pick empty with no word, as if the medicine did not exist.
  it('says a product that could not be read for an outage failed, and asks again on Try again', async () => {
    const w = await refusing('failed')({ a: 'product:28928' })
    expect(w.vm.nameA).toBeNull()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    api.get.mockReset()
    api.get.mockResolvedValue({ data: product })
    w.findComponent({ name: 'FailedState' }).vm.$emit('retry')
    await flushPromises()
    expect(w.vm.nameA).toEqual({ title: 'Biogesic', value: 'product:28928' })
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  // Review, 2026-10-27: Compare is kept alive, so a second visit with a new ?a= reuses the
  // page; the medicine page's Compare links must still land on their product.
  it('takes a new pick from the address while the page stays alive', async () => {
    const w = await open({}, { '/api/public/products/28928': product })
    expect(w.vm.nameA).toBeNull()
    vi.useFakeTimers()
    try {
      route.query = { a: 'product:28928' }
      await flushPromises()
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
    } finally {
      vi.useRealTimers()
    }
    expect(w.vm.nameA).toEqual({ title: 'Biogesic', value: 'product:28928' })
  })

  // Review, 2026-10-27: the product's brand arrives after a request; a reader who typed in the
  // meantime keeps what they typed.
  it('never replaces a pick the reader made while the address pick was loading', async () => {
    let answer
    api.get.mockImplementation((path) => (path === '/api/public/products/28928'
      ? new Promise((r) => { answer = r }) : Promise.resolve({ data: warfarin })))
    route.query = { a: 'product:28928' }
    vi.useFakeTimers()
    try {
      const w = mount(CompareView, { global: { stubs } })
      await flushPromises()
      w.vm.nameA = 'Warfarin'
      answer({ data: product })
      await flushPromises()
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      expect(w.vm.nameA).toBe('Warfarin')
    } finally {
      vi.useRealTimers()
    }
  })

  it('ignores a pick that is not a name or a product token', async () => {
    const w = await open({ a: ['x', 'y'], b: '' }, {})
    expect(w.vm.nameA).toBeNull()
    expect(w.vm.nameB).toBeNull()
  })
})

// Combination names (docs/audit/2026-10-27-combination-names-spec.md §4): picked from the list as
// `combination:<name>`, looked up by the name, shown by its ingredients with no countries or forms.
describe('Compare, for a combination name', () => {
  it('shows a combination name by its ingredients, with no countries and no forms', async () => {
    const codydramol = {
      kind: 'combination', name: 'Co-dydramol', markets: [], formularies: [],
      ingredients: [
        { drugName: 'Acetaminophen', genericName: 'acetaminophen', className: 'Anilides', classAtc: 'N02BE' },
        { drugName: 'Dihydrocodeine', genericName: 'dihydrocodeine', className: 'Natural opium alkaloids', classAtc: 'N02AA' },
      ],
    }
    vi.useFakeTimers()
    try {
      api.get.mockImplementation((path) => Promise.resolve(
        path === '/api/public/drugs/Co-dydramol' ? { data: codydramol } : Promise.reject(Object.assign(new Error('nf'), { status: 404, kind: 'not-found' }))))
      const w = mount(CompareView, { global: { stubs } })
      w.vm.nameA = { title: 'Co-dydramol', value: 'combination:Co-dydramol' }
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      expect(columns(w)[0].find('.cmp-name').text()).toBe('Co-dydramol')
      expect(w.findAll('.ingredient-part').map((p) => p.text())).toEqual(['acetaminophen', 'dihydrocodeine'])
      expect(rowOf(w, 'Where on record')).toBeUndefined()
      expect(rowOf(w, 'Forms and strengths')).toBeUndefined()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('a name matching several products, with Philippine names', () => {
  it('says what each choice contains by them', async () => {
    vi.useFakeTimers()
    setPhNames({ Acetaminophen: 'Paracetamol' })
    try {
      api.get.mockRejectedValue(Object.assign(new Error('ambiguous'), {
        status: 409, kind: 'ambiguous',
        candidates: [{ productId: 1, brand: 'Norgesic', countryCodes: ['US'], ingredients: ['Acetaminophen', 'Orphenadrine'] }],
      }))
      const w = mount(CompareView, { global: { stubs } })
      w.vm.nameA = 'Norgesic'
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
      expect(w.find('.warn-strip .cmp-choice').text()).toContain('Paracetamol + Orphenadrine')
    } finally {
      vi.useRealTimers()
      setPhNames({})
    }
  })
})
