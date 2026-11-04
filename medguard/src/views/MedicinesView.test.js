import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { market } = vi.hoisted(() => ({ market: { value: 'PH' } }))
vi.mock('vue-router', () => ({
  RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
}))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
vi.mock('@/config/site', async (orig) => ({ ...(await orig()), defaultMarket: () => market.value }))

import { api } from '@/util/api'
import MedicinesView from './MedicinesView.vue'

const stubs = { 'v-icon': true }
const acetaminophen = {
  slug: 'acetaminophen', name: 'Acetaminophen', aliases: ['Paracetamol'], className: 'Anilides', classAtc: 'N02BE',
  formulary: true, singles: 416, combinations: 370,
}
const diclofenac = {
  slug: 'diclofenac', name: 'Diclofenac', aliases: [], className: 'Acetic acid derivatives and related substances',
  classAtc: 'M01AB', formulary: false, singles: 1, combinations: 0,
}
const COUNTS = { PH: 767, SG: 831, US: 1311, ALL: 2165 }

// The list endpoint answers up to `limit` rows out of `total`; everything else is searched.
let total
const reply = (path) => {
  const url = new URL(path, 'http://x')
  if (url.pathname === '/api/public/medicines') {
    const offset = Number(url.searchParams.get('offset') ?? 0)
    const n = Math.min(Number(url.searchParams.get('limit') ?? 100), total - offset)
    const rows = Array.from({ length: n }, (_, i) => (offset + i === 0 ? acetaminophen : offset + i === 1 ? diclofenac
      : { ...diclofenac, slug: `m-${offset + i}`, name: `Medicine ${offset + i}` }))
    return { data: rows, total, counts: COUNTS }
  }
  if (url.pathname === '/api/public/drugs') {
    return { data: answers.drugs }
  }
  if (url.pathname === '/api/public/held-back') return { data: answers.heldBack }
  throw new Error(`unexpected ${path}`)
}
let answers
const calls = () => api.get.mock.calls.map((c) => c[0])
const listCalls = () => calls().filter((p) => p.startsWith('/api/public/medicines'))

async function open() {
  const w = mount(MedicinesView, { global: { stubs } })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  market.value = 'PH'
  total = 68
  answers = { drugs: [], heldBack: [] }
  api.get.mockImplementation((path) => Promise.resolve(reply(path)))
})

describe('Medicines browse page', () => {
  it("lists a medicine by its Philippine name, with DDInter's name among the others", async () => {
    acetaminophen.phName = 'Paracetamol'
    try {
      const w = await open()
      const row = w.findAll('.med-row')[0]
      expect(row.find('.med-name').text()).toBe('Paracetamol')
      expect(row.find('.med-aka').text()).toBe('Acetaminophen')
    } finally { delete acetaminophen.phName }
  })

  it('opens on the reader\'s country, on the letter A under its heading', async () => {
    const w = await open()
    expect(listCalls()[0]).toBe('/api/public/medicines?country=PH&letter=A&limit=200&offset=0')
    expect(w.find('.meds-heading').text()).toBe('A')
    expect(w.find('[aria-pressed="true"]').text()).toContain('Philippines')
  })

  it('opens on every country for a reader elsewhere', async () => {
    market.value = 'ALL'
    const w = await open()
    expect(listCalls()[0]).toBe('/api/public/medicines?letter=A&limit=200&offset=0')
    expect(w.find('[aria-pressed="true"]').text()).toContain('All countries')
  })

  it('shows each medicine with its other names, class, formulary mark and product counts', async () => {
    const w = await open()
    const [first, second] = w.findAll('.med-row')
    expect(first.find('a').attributes('href')).toBe('/medicines/acetaminophen')
    expect(first.text()).toContain('Acetaminophen')
    expect(first.text()).toContain('Paracetamol')
    expect(first.text()).toContain('Anilides')
    expect(first.find('.pndf-mark').exists()).toBe(true)
    expect(first.text()).toContain('416 products + 370 combinations')
    expect(second.find('.pndf-mark').exists()).toBe(false)
    expect(second.text()).toContain('1 product')
    expect(second.text()).not.toContain('combination')
  })

  it('counts the medicines per country on the chips, and says how many it lists', async () => {
    const w = await open()
    const chips = w.findAll('.country-chip').map((c) => c.text())
    expect(chips).toEqual(['All countries 2,165', 'Philippines 767', 'Singapore 831', 'US 1,311'])
    expect(w.text()).toContain('68 medicines')
  })

  it('changes country, and goes back to every country', async () => {
    const w = await open()
    await w.findAll('.country-chip').find((c) => c.text().startsWith('Singapore')).trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?country=SG&letter=A&limit=200&offset=0')
    await w.findAll('.country-chip').find((c) => c.text().startsWith('All')).trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?letter=A&limit=200&offset=0')
  })

  const browseBy = (w, label) => w.findAll('button.browse-by').find((b) => b.text() === label).trigger('click')

  it('filters by first letter and by body system, keeping the country, and clears them', async () => {
    const w = await open()
    await w.findAll('.letter').find((l) => l.text() === 'W').trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&letter=W&limit=200&offset=0')
    await browseBy(w, 'By body system')
    await w.findAll('.group').find((g) => g.text() === 'Skin').trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&group=D&limit=100&offset=0')
    await w.findAll('.group').find((g) => g.text() === 'No class on file').trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toContain('group=none')
    await w.findAll('.group').find((g) => g.text() === 'All body systems').trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&limit=100&offset=0')
  })

  // Page reorganisation (2026-10-31): what most visitors want comes first.
  it('puts the search first, before the filters', async () => {
    const html = (await open()).html()
    expect(html.indexOf('id="med-search"')).toBeGreaterThan(-1)
    expect(html.indexOf('id="med-search"')).toBeLessThan(html.indexOf('Country'))
  })

  it('browses by name or by body system, one at a time, name first', async () => {
    const w = await open()
    expect(w.findAll('button.letter')).toHaveLength(26)
    expect(w.find('.az-jump').exists()).toBe(true)
    expect(w.findAll('button.group')).toHaveLength(0)
    await browseBy(w, 'By body system')
    expect(w.findAll('button.letter')).toHaveLength(0)
    expect(w.findAll('button.group').length).toBeGreaterThan(0)
    expect(w.findAll('button.browse-by').find((b) => b.text() === 'By body system').attributes('aria-pressed')).toBe('true')
    expect(w.find('.meds-heading').text()).toBe('All body systems')
  })

  // C has 209 medicines, and the endpoint gives 200 a request.
  it('shows a whole letter, asking until it has them all', async () => {
    total = 209
    const w = await open()
    api.get.mockClear()
    await w.findAll('.letter').find((l) => l.text() === 'C').trigger('click')
    await flushPromises()
    expect(listCalls()).toEqual([
      '/api/public/medicines?country=PH&letter=C&limit=200&offset=0',
      '/api/public/medicines?country=PH&letter=C&limit=200&offset=200',
    ])
    expect(w.findAll('.med-row')).toHaveLength(209)
    expect(w.find('nav[aria-label="Pages"]').exists()).toBe(false)
    expect(w.find('.meds-heading').text()).toBe('C')
  })

  it('stops asking for a letter once another is chosen', async () => {
    total = 209
    const w = await open()
    api.get.mockClear()
    let answerSecond
    api.get.mockImplementation((path) => (path.includes('letter=C') && path.includes('offset=200')
      ? new Promise((resolve) => { answerSecond = () => resolve(reply(path)) })
      : Promise.resolve(reply(path))))
    await w.findAll('.letter').find((l) => l.text() === 'C').trigger('click')
    await flushPromises()
    total = 3
    await w.findAll('.letter').find((l) => l.text() === 'D').trigger('click')
    await flushPromises()
    answerSecond()
    await flushPromises()
    expect(w.findAll('.med-row')).toHaveLength(3)
    expect(w.find('.meds-heading').text()).toBe('D')
  })

  it('files a medicine under the name it shows', async () => {
    const w = await open()
    api.get.mockImplementation((path) => Promise.resolve(path.includes('letter=P')
      ? { data: [{ ...acetaminophen, phName: 'Paracetamol' }], total: 1, counts: COUNTS } : reply(path)))
    await w.findAll('.letter').find((l) => l.text() === 'P').trigger('click')
    await flushPromises()
    expect(w.find('.meds-heading').text()).toBe('P')
    expect(w.find('.med-name').text()).toBe('Paracetamol')
  })

  it('says a letter has nothing in the chosen country, rather than showing a blank', async () => {
    const w = await open()
    total = 0
    await w.findAll('.letter').find((l) => l.text() === 'J').trigger('click')
    await flushPromises()
    expect(w.find('.empty-say').text()).toBe('No medicines under J in the Philippines.')
  })

  it('says a failed load failed, shows no list from before it, and Try again asks again', async () => {
    const w = await open()
    api.get.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 503, kind: 'failed' }))
    await w.findAll('.letter').find((l) => l.text() === 'C').trigger('click')
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.find('.med-row').exists()).toBe(false)
    expect(w.find('.empty-say').exists()).toBe(false)
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&letter=C&limit=200&offset=0')
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(w.findAll('.med-row')).toHaveLength(68)
  })

  it('clears the hidden choice when switching, so it never narrows the list unseen', async () => {
    const w = await open()
    await w.findAll('.letter').find((l) => l.text() === 'B').trigger('click')
    await flushPromises()
    await browseBy(w, 'By body system')
    await flushPromises()
    expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&limit=100&offset=0')
  })

  // Owner, 2026-10-27: pages, not a list that keeps growing. A letter shows whole; a body system pages.
  describe('pages', () => {
    const openBySystem = async () => {
      const w = await open()
      await browseBy(w, 'By body system')
      await flushPromises()
      return w
    }
    const pager = (w) => w.find('nav[aria-label="Pages"]')
    const go = async (w, label) => {
      await pager(w).findAll('button').find((b) => b.text() === label || b.attributes('aria-label') === label).trigger('click')
      await flushPromises()
    }

    it('shows a hundred a page, says which, and moves between pages', async () => {
      total = 250
      const w = await openBySystem()
      expect(w.findAll('.med-row')).toHaveLength(100)
      expect(w.text()).toContain('Showing 1–100 of 250')
      expect(pager(w).find('[aria-current="page"]').text()).toBe('1')
      await go(w, '2')
      expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&limit=100&offset=100')
      expect(w.findAll('.med-row')).toHaveLength(100) // the page, not the pages so far
      expect(w.text()).toContain('Showing 101–200 of 250')
      await go(w, 'Next page')
      expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&limit=100&offset=200')
      expect(w.findAll('.med-row')).toHaveLength(50)
      expect(w.text()).toContain('Showing 201–250 of 250')
      expect(pager(w).find('button[aria-label="Next page"]').attributes('disabled')).toBeDefined()
      await go(w, 'Previous page')
      expect(listCalls().at(-1)).toContain('offset=100')
    })

    it('cannot go back from the first page', async () => {
      total = 250
      const w = await openBySystem()
      expect(pager(w).findAll('button').find((b) => b.attributes('aria-label') === 'Previous page').attributes('disabled')).toBeDefined()
    })

    it('shows the first, the last and the pages around the current one, with gaps marked', async () => {
      total = 767
      const w = await openBySystem()
      const labels = () => pager(w).findAll('.page-item').map((b) => b.text())
      expect(labels()).toEqual(['1', '2', '…', '8'])
      await go(w, '8')
      await go(w, '7')
      await go(w, '6')
      await go(w, '5')
      // 2 and 3 are two pages, a gap; 7 is one page, shown rather than a gap standing for it.
      expect(labels()).toEqual(['1', '…', '4', '5', '6', '7', '8'])
    })

    it('goes back to the first page when a filter changes', async () => {
      total = 250
      const w = await openBySystem()
      await go(w, '3')
      await w.findAll('.group').find((g) => g.text() === 'Skin').trigger('click')
      await flushPromises()
      expect(listCalls().at(-1)).toBe('/api/public/medicines?country=PH&group=D&limit=100&offset=0')
      expect(pager(w).find('[aria-current="page"]').text()).toBe('1')
    })

    it('has no pages to offer when everything fits on one', async () => {
      total = 100
      const w = await openBySystem()
      expect(pager(w).exists()).toBe(false)
      expect(w.text()).toContain('100 medicines')
      expect(w.text()).not.toContain('Showing')
    })
  })

  // A US product is sold, not registered: the page says neither of a country it is not about.
  it('never calls every country\'s products registered', async () => {
    market.value = 'ALL'
    total = 2
    const w = await open()
    expect(w.text()).toContain('its brands in each country')
    api.get.mockImplementation((path) => Promise.resolve(path.startsWith('/api/public/medicines')
      ? { data: [{ ...diclofenac, singles: 0, combinations: 0 }], total: 1, counts: COUNTS } : { data: [] }))
    await w.findAll('.letter').find((l) => l.text() === 'D').trigger('click')
    await flushPromises()
    expect(w.find('.med-row').text()).toContain('No products on file')
    expect(w.find('.med-row').text()).not.toMatch(/registered/i)
  })

  it('has no text about interactions', async () => {
    expect((await open()).text()).not.toMatch(/interact/i)
  })
})

describe('Medicines search', () => {
  const search = async (w, q) => {
    vi.useFakeTimers()
    try {
      await w.find('input[type="search"]').setValue(q)
      await vi.advanceTimersByTimeAsync(300)
      await flushPromises()
    } finally {
      vi.useRealTimers()
    }
  }

  it('finds a drug and a brand, the drug opening its medicine\'s page and the brand its own', async () => {
    answers.drugs = [
      { kind: 'drug', drug_name: 'Diclofenac', generic_name: 'diclofenac' },
      { kind: 'product', product_id: 7, brand: 'Voltaren', country_codes: ['PH', 'SG'], ingredients: ['Diclofenac'] },
      { kind: 'product', product_id: 9, brand: 'Diclo-Neuro', country_codes: ['PH'], ingredients: ['Diclofenac', 'Vitamin B12'] },
    ]
    const w = await open()
    await search(w, 'diclo')
    expect(calls()).toContain('/api/public/drugs?q=diclo&limit=20')
    const rows = w.findAll('.hit')
    expect(rows.map((r) => r.find('a').attributes('href'))).toEqual([
      '/medicines/Diclofenac', '/brands/7', '/brands/9',
    ])
    expect(rows[1].text()).toContain('Voltaren')
    expect(rows[1].text()).toContain('Philippines; Singapore')
    expect(w.find('.med-row').exists()).toBe(false) // the search replaces the list
  })

  // A combination name (Co-trimoxazole) opens its first ingredient's page, as a combination brand does.
  it("finds a combination name, opening its first ingredient's page", async () => {
    answers.drugs = [
      { kind: 'combination', name: 'Co-trimoxazole', ingredients: ['Sulfamethoxazole', 'Trimethoprim'], country_codes: ['SG', 'US'] },
    ]
    const w = await open()
    await search(w, 'co-trim')
    const [row] = w.findAll('.hit')
    expect(row.find('a').attributes('href')).toBe('/medicines/Sulfamethoxazole')
    expect(row.text()).toContain('Co-trimoxazole')
    expect(row.text()).toContain('Sulfamethoxazole + Trimethoprim')
  })

  // Owner, 2026-10-26: a held-back brand shows as held back, with its reason, not "no results".
  it('shows a held-back brand as held back, with its reason', async () => {
    answers.heldBack = [{
      brand: 'Solmux', country_code: 'PH', source: 'phfda', ingredients_known: ['Carbocisteine'],
      ingredients_missing: [{ name: 'Erdosteine', reason: 'unmatched-text' }, { name: 'Zinc', reason: 'not-in-ddinter' }],
    }]
    const w = await open()
    await search(w, 'solmux')
    expect(calls()).toContain('/api/public/held-back?q=solmux&limit=10')
    const hit = w.find('.hit.is-held')
    expect(hit.text()).toContain('Solmux')
    expect(hit.text()).toContain('Held back')
    expect(hit.text()).toContain('Erdosteine: MedGuard could not match the register\'s ingredient text')
    expect(hit.text()).toContain('Zinc: not in the reference data')
    expect(hit.find('a').exists()).toBe(false)
    expect(w.text()).not.toContain('Nothing on file')
  })

  it('words the third reason as the API does', async () => {
    answers.heldBack = [{ brand: 'NovoLog', country_code: 'US', source: 'rxnorm', ingredients_known: [], ingredients_missing: [{ name: 'Insulin aspart', reason: 'variants-only' }] }]
    const w = await open()
    await search(w, 'novolog')
    expect(w.find('.hit.is-held').text()).toContain('Insulin aspart: DDInter holds it only as route or form variants, and the register does not say which')
  })

  it('says so when nothing matches, and returns to the list when the box is cleared', async () => {
    const w = await open()
    await search(w, 'xyzzy')
    expect(w.text()).toContain('Nothing on file matches “xyzzy”.')
    await search(w, '')
    expect(w.text()).not.toContain('Nothing on file')
    expect(w.findAll('.med-row').length).toBeGreaterThan(0)
  })
})

// Owner, 2026-11-04: four choices and their counts took two rows, above a list that started below
// the first screen.
describe('Medicines on a phone', () => {
  beforeEach(() => {
    total = 2
    answers = { drugs: [], heldBack: [] }
    api.get.mockReset()
    api.get.mockImplementation(async (p) => reply(p))
    market.value = 'PH'
    window.matchMedia = () => ({ matches: true })
  })
  afterEach(() => { delete window.matchMedia })

  it("offers the countries in the phone's own picker, and asks for the one chosen", async () => {
    const w = mount(MedicinesView, { global: { stubs } })
    await flushPromises()
    const picker = w.find('select.meds-country')
    expect(picker.element.value).toBe('PH')
    expect(w.findAll('.country-chip')).toHaveLength(0)
    await picker.setValue('SG')
    await flushPromises()
    expect(listCalls().at(-1)).toContain('country=SG')
  })

  it('makes each row one target that opens the medicine', async () => {
    const w = mount(MedicinesView, { global: { stubs } })
    await flushPromises()
    const row = w.find('.med-row')
    expect(row.classes()).toContain('tap-row')
    expect(row.find('a.tap-link').attributes('href')).toBe('/medicines/acetaminophen')
  })
})
