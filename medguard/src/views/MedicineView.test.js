import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { route, router, auth } = vi.hoisted(() => ({
  route: { params: { key: 'acetaminophen' }, hash: '' },
  router: { replace: vi.fn() },
  auth: { isAuthenticated: false, isPharmacist: false },
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => router,
  RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
}))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
vi.mock('@/config/site', async (orig) => ({ ...(await orig()), defaultMarket: () => 'PH' }))

import { api } from '@/util/api'
import { PUBLIC_DISCLAIMER } from '@/config/site'
import MedicineView from './MedicineView.vue'

const stubs = { 'v-icon': true }
const pres = (country, label, dosage_form, route, strength, ingredient = 'acetaminophen') => ({
  label, dosage_form, route, country, strengths: strength ? [{ ingredient, strength }] : null,
})
const empty = (country) => ({ country, supply: [], singles: 0, combinations: 0, brands: [], combos: [] })

const acetaminophen = {
  slug: 'acetaminophen', name: 'Acetaminophen', aliases: ['Paracetamol'], formulary: true, requested: null,
  classes: [{ atc_code: 'N02BE', class_name: 'Anilides' }, { atc_code: 'N02AJ', class_name: 'Opioids in combination with non-opioid analgesics' }],
  sections: [{
    section: null, drugName: 'Acetaminophen', formulary: true,
    countries: [
      {
        country: 'PH', supply: ['hr', 'otc', 'rx'], singles: 416, combinations: 370,
        brands: [
          { product_id: 28928, brand: 'Biogesic', presentations: [pres('PH', '500 mg Tablet', 'tablet', 'oral', '500 mg')] },
          { product_id: 28929, brand: 'Calpol', presentations: [pres('PH', '250 mg/5 mL Suspension', 'suspension', 'oral', '250 mg/5 ml')] },
        ],
        combos: [{ product_id: 5, brand: 'Neozep', others: ['Chlorpheniramine', 'Phenylephrine'] }],
      },
      empty('SG'),
      { ...empty('US'), supply: [], singles: 19, brands: [{ product_id: 9, brand: 'Tylenol', presentations: [pres('US', 'acetaminophen 325 MG Oral Tablet', 'tablet', 'oral', '325 mg')] }] },
    ],
  }],
}

const hydrocortisone = {
  slug: 'hydrocortisone', name: 'Hydrocortisone', aliases: [], formulary: false, requested: 'topical',
  classes: [{ atc_code: 'H02AB', class_name: 'Glucocorticoids' }],
  sections: [
    { section: null, drugName: 'Hydrocortisone', formulary: false, countries: [{ ...empty('PH'), singles: 3, brands: [{ product_id: 1, brand: 'Cortef', presentations: [pres('PH', '10 mg Tablet', 'tablet', 'oral', '10 mg', 'hydrocortisone')] }] }, empty('SG'), empty('US')] },
    { section: 'topical', drugName: 'Hydrocortisone (topical)', formulary: true, countries: [{ ...empty('PH'), singles: 2, brands: [{ product_id: 2, brand: 'Dermacort', presentations: [pres('PH', '1% Cream', 'cream', 'topical', '1%', 'hydrocortisone')] }] }, empty('SG'), empty('US')] },
  ],
}

const nothing = {
  slug: 'typhoid-vaccine-live', name: 'Typhoid vaccine (live)', aliases: [], formulary: false, requested: null, classes: [],
  sections: [{ section: null, drugName: 'Typhoid vaccine (live)', formulary: false, countries: [empty('PH'), empty('SG'), empty('US')] }],
}

async function show(medicine, key = medicine.slug, hash = '') {
  route.params.key = key
  route.hash = hash
  api.get.mockResolvedValue({ data: medicine })
  const w = mount(MedicineView, { global: { stubs } })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  auth.isAuthenticated = false
  auth.isPharmacist = false
})

describe('Medicine page', () => {
  it('asks the API for the medicine by its key, encoded', async () => {
    await show(hydrocortisone, 'Hydrocortisone (topical)')
    expect(api.get).toHaveBeenCalledWith('/api/public/medicines/Hydrocortisone%20(topical)')
  })

  it('names the medicine, its other names, classes and formulary listing', async () => {
    const w = await show(acetaminophen)
    expect(w.find('h1').text()).toBe('Acetaminophen')
    expect(w.text()).toContain('Also known as Paracetamol')
    expect(w.text()).toContain('Anilides')
    expect(w.text()).toContain('N02BE')
    expect(w.text()).toContain('Opioids in combination with non-opioid analgesics')
    expect(w.text()).toContain('Listed in the Philippine National Drug Formulary')
  })

  it('opens on the reader\'s country with its counts, supply class, forms and brands', async () => {
    const w = await show(acetaminophen)
    expect(w.find('[role="tab"][aria-selected="true"]').text()).toContain('Philippines')
    expect(w.text()).toContain('416')
    expect(w.text()).toContain('370')
    expect(w.text()).toContain('Varies by preparation')
    const row = w.findAll('.form-row').find((r) => r.text().includes('tablet'))
    expect(row.text()).toContain('500 mg')
    const biogesic = w.findAll('.brand-row').find((r) => r.text().includes('Biogesic'))
    expect(biogesic.text()).toContain('tablet 500 mg')
    expect(biogesic.find('a').attributes('href')).toBe('/compare?a=product:28928')
  })

  it('lists a combination with its other ingredients, each linking to its page', async () => {
    const w = await show(acetaminophen)
    const neozep = w.findAll('.combo-row').find((r) => r.text().includes('Neozep'))
    expect(neozep.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Chlorpheniramine', '/medicines/Chlorpheniramine'],
      ['Phenylephrine', '/medicines/Phenylephrine'],
    ])
  })

  it('shows another country\'s tab, and says plainly when nothing is on file there', async () => {
    const w = await show(acetaminophen)
    await w.findAll('[role="tab"]').find((t) => t.text().includes('Singapore')).trigger('click')
    expect(w.text()).toContain('No registered products on file in Singapore.')
    expect(w.text()).not.toContain('Biogesic')
    await w.findAll('[role="tab"]').find((t) => t.text().includes('US')).trigger('click')
    expect(w.text()).toContain('Tylenol')
  })

  it('a medicine with no product anywhere still has its page, never "not available"', async () => {
    const w = await show(nothing)
    expect(w.find('h1').text()).toBe('Typhoid vaccine (live)')
    expect(w.text()).toContain('No registered products on file in the Philippines.')
    expect(w.text()).not.toMatch(/not available/i)
  })

  it('gives a route its own section, anchored, with its words', async () => {
    const w = await show(hydrocortisone, 'hydrocortisone')
    expect(w.find('#topical').exists()).toBe(true)
    expect(w.find('#topical').text()).toContain('On the skin')
    expect(w.find('#topical').text()).toContain('Dermacort')
    expect(w.find('#topical').text()).not.toContain('Cortef')
  })

  it('opens a route entry at its base medicine\'s address and section', async () => {
    await show(hydrocortisone, 'Hydrocortisone (topical)')
    expect(router.replace).toHaveBeenCalledWith({ path: '/medicines/hydrocortisone', hash: '#topical' })
  })

  // The router sets the tab's title from the route when it replaces the address; the medicine's
  // name must be what is left.
  it('names the tab for the medicine, after the address is replaced', async () => {
    router.replace.mockImplementation(async () => { document.title = 'Medicine — MedGuard' })
    await show(hydrocortisone, 'Hydrocortisone (topical)')
    expect(document.title).toBe('Hydrocortisone — MedGuard')
    router.replace.mockReset()
    await show(acetaminophen)
    expect(document.title).toBe('Acetaminophen — MedGuard')
  })

  it('does not move the address when it is already the medicine\'s own', async () => {
    await show(acetaminophen)
    expect(router.replace).not.toHaveBeenCalled()
  })

  // A 100 mg sustained-release tablet is not a 100 mg tablet.
  it('never files a modified release under a plain strength', async () => {
    const med = JSON.parse(JSON.stringify(acetaminophen))
    med.sections[0].countries[0].brands = [
      { product_id: 1, brand: 'Cataflam', presentations: [pres('PH', '100 mg Tablet', 'tablet', 'oral', '100 mg', 'diclofenac')] },
      { product_id: 2, brand: 'Voltaren SR', presentations: [pres('PH', '100 mg Sustained-Release Film-Coated Tablet', 'tablet', 'oral', '100 mg', 'diclofenac')] },
    ]
    const w = await show(med)
    const row = w.findAll('.form-row').find((r) => r.text().includes('tablet'))
    expect(row.findAll('.form-strength').map((s) => s.text())).toEqual(['100 mg', '100 mg Sustained-Release Film-Coated Tablet'])
  })

  it('shows the first 24 brands, the rest on request, and filters them by name', async () => {
    const med = JSON.parse(JSON.stringify(acetaminophen))
    med.sections[0].countries[0].brands = Array.from({ length: 30 }, (_, i) => ({
      product_id: 100 + i, brand: i === 7 ? 'Biogesic' : `Brand ${String(i).padStart(2, '0')}`,
      presentations: [pres('PH', '500 mg Tablet', 'tablet', 'oral', '500 mg')],
    }))
    const w = await show(med)
    expect(w.findAll('.brand-row')).toHaveLength(24)
    expect(w.find('.brand-more').text()).toBe('Show all 30')
    await w.find('.brand-more').trigger('click')
    expect(w.find('.brand-more').exists()).toBe(false)
    expect(w.findAll('.brand-row')).toHaveLength(30)
    await w.find('.brand-filter').setValue('bio')
    expect(w.findAll('.brand-row').map((r) => r.text())[0]).toContain('Biogesic')
    expect(w.findAll('.brand-row')).toHaveLength(1)
  })

  it('says so when the medicine is not found', async () => {
    api.get.mockRejectedValue(Object.assign(new Error('Medicine not found'), { status: 404 }))
    route.params.key = 'no-such-medicine'
    const w = mount(MedicineView, { global: { stubs } })
    await flushPromises()
    expect(w.text()).toContain('We could not find that medicine.')
    expect(w.find('a[href="/medicines"]').exists()).toBe(true)
  })

  it('is identity only: nothing on it speaks of interactions, and the footer is Compare\'s', async () => {
    const w = await show(acetaminophen)
    expect(w.text()).not.toMatch(/interact/i)
    expect(w.text()).toContain(PUBLIC_DISCLAIMER)
  })

  it('points a signed-in patient to My medicines, and no one else', async () => {
    expect((await show(acetaminophen)).find('a[href="/dashboard"]').exists()).toBe(false)
    auth.isAuthenticated = true
    const w = await show(acetaminophen)
    expect(w.find('a[href="/dashboard"]').text()).toContain('My medicines')
    expect(w.text()).toContain('checks your own list')
  })
})
