import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

// The route is reactive, as vue-router's is, so a change of address reloads the page.
const { hold, router, auth } = vi.hoisted(() => ({
  hold: { route: null },
  router: { replace: vi.fn() },
  auth: { isAuthenticated: false, isPharmacist: false },
}))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  hold.route = reactive({ params: { key: 'acetaminophen' }, hash: '' })
  return {
    useRoute: () => hold.route,
    useRouter: () => router,
    RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
  }
})
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))
vi.mock('@/config/site', async (orig) => ({ ...(await orig()), defaultMarket: () => 'PH' }))

import { api } from '@/util/api'
import { PUBLIC_DISCLAIMER, site } from '@/config/site'
import { setPhNames } from '@/util/phNames'
import { describePage } from '@/util/pageMeta'
import MedicineView from './MedicineView.vue'

const route = hold.route
enableAutoUnmount(afterEach)
const headTag = (name) => document.head.querySelector(`meta[name="${name}"]`)?.getAttribute('content')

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
    await w.find('button.classes-more').trigger('click')
    expect(w.text()).toContain('Opioids in combination with non-opioid analgesics')
    expect(w.text()).toContain('Listed in the Philippine National Drug Formulary')
  })

  // The dated record (docs/audit/2026-10-31-formulary-record-spec.md §1).
  const SEPT = { source: 'pndf', label: 'September 2026' }
  const NOV = { source: 'pndf-2022-11', label: 'November 2022' }
  const topLine = (w) => w.find('.med-identity .formulary-line')

  it('says a medicine came onto the formulary by a dated circular, linked', async () => {
    const added = { circular: 'DC 2023-0169', issued: '2023-04-11', url: 'https://hta.dost.gov.ph/dc2023-0169.pdf' }
    const w = await show({ ...acetaminophen, formularyRecord: { editions: [SEPT], added } })
    expect(topLine(w).text()).toBe(
      'Added to the Philippine National Drug Formulary by DOH Department Circular 2023-0169, dated 11 April 2023.')
    const circular = topLine(w).find(`a[href="${added.url}"]`)
    expect(circular.text()).toBe('DOH Department Circular 2023-0169')
    expect(circular.attributes('target')).toBe('_blank')
    expect(circular.attributes('rel')).toBe('noopener noreferrer')
    expect(topLine(w).find('a[href="/formulary"]').text()).toBe('Philippine National Drug Formulary')
  })

  it('says a medicine is in both editions', async () => {
    const w = await show({ ...acetaminophen, formularyRecord: { editions: [NOV, SEPT], added: null } })
    expect(topLine(w).text()).toBe('Listed in the Philippine National Drug Formulary in November 2022 and in September 2026.')
    expect(topLine(w).find('a[href="/formulary"]').exists()).toBe(true)
  })

  it('keeps the plain line when the documents show nothing more', async () => {
    const w = await show({ ...acetaminophen, formularyRecord: { editions: [SEPT], added: null } })
    expect(topLine(w).text()).toBe('Listed in the Philippine National Drug Formulary')
  })

  it('puts no line at the top when only a route section is listed', async () => {
    const w = await show({ ...hydrocortisone, formularyRecord: { editions: [], added: null } })
    expect(topLine(w).exists()).toBe(false)
    expect(w.find('#topical .formulary-line').text()).toBe('Listed in the Philippine National Drug Formulary')
  })

  // Page reorganisation (2026-10-31): a summary first, the long lists behind jumps.
  it("titles a medicine by its Philippine name, DDInter's name beneath, and names the tab so", async () => {
    const w = await show({ ...acetaminophen, phName: 'Paracetamol' })
    expect(w.find('h1').text()).toBe('Paracetamol')
    expect(w.find('.med-aka').text()).toBe('Also known as Acetaminophen')
    expect(document.title).toBe('Paracetamol · MedGuard')
    expect(headTag('description')).toBe('What MedGuard has on record for Paracetamol: its class, brands, forms and strengths by country.')
  })

  it('shows the US boxed warning under the class line, as the US label, for every country', async () => {
    const usBoxedWarning = { setId: '19a69a72-ac5d-45d5-a94d-a5aaecbe4730', effective: '2025-07-08', text: 'WARNING: BLEEDING RISK Warfarin Sodium can cause major or fatal bleeding.' }
    const w = await show({ ...acetaminophen, usBoxedWarning })
    const box = w.findComponent({ name: 'UsLabelNote' })
    expect(box.text()).toContain(usBoxedWarning.text)
    expect(box.text()).toContain('From the US prescribing label (FDA)')
    expect(w.find('.med-identity').findComponent({ name: 'UsLabelNote' }).exists()).toBe(true)
    await w.findAll('.country-tab')[1].trigger('click')
    expect(w.findComponent({ name: 'UsLabelNote' }).exists()).toBe(true)
  })

  it('shows no box when no single-ingredient US product carries a boxed warning', async () => {
    const w = await show({ ...acetaminophen, usBoxedWarning: null })
    expect(w.findComponent({ name: 'UsLabelNote' }).exists()).toBe(false)
  })

  // A summary first (docs/audit/2026-11-02-ui-redesign-spec.md, Pages).
  it('sums the medicine up as facts: class, formulary, supply class, what is on record', async () => {
    const w = await show(acetaminophen)
    expect(w.findAll('.med-identity .facts dt').map((d) => d.text())).toEqual(['Class', 'Formulary', 'Supply class', 'On record'])
    expect(w.findAll('.med-identity .facts dd')[3].text()).toBe('416 with this medicine alone, 370 combinations containing it')
  })

  it('offers the countries as one segmented control', async () => {
    const w = await show(acetaminophen)
    expect(w.find('[role="group"][aria-label="Country"]').classes()).toContain('seg')
  })

  it('lists the US label second in the contents, right after the summary it sits in', async () => {
    const usBoxedWarning = { setId: '19a69a72-ac5d-45d5-a94d-a5aaecbe4730', effective: '2025-07-08', text: 'WARNING: BLEEDING RISK.' }
    const w = await show({ ...acetaminophen, usBoxedWarning })
    expect(w.find('nav.med-jump').findAll('a').map((a) => a.text()).slice(0, 2)).toEqual(['Summary', 'US label'])
    expect(w.find('#us-label').findComponent({ name: 'UsLabelNote' }).exists()).toBe(true)
  })

  it('sets only codes in the monospace', async () => {
    const w = await show(acetaminophen)
    expect(w.findAll('.data-token').map((c) => c.text())).toEqual(['N02BE'])
  })

  it('says a failed load failed, and Try again asks again', async () => {
    api.get.mockRejectedValueOnce(Object.assign(new Error('Too many'), { status: 429, kind: 'rate-limited' }))
    route.params.key = 'acetaminophen'
    const w = mount(MedicineView, { global: { stubs } })
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('Too many lookups from this network')
    api.get.mockResolvedValue({ data: acetaminophen })
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(w.find('h1').text()).toBe('Acetaminophen')
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  it('shows one class, and the rest on request', async () => {
    const w = await show(acetaminophen)
    expect(w.text()).toContain('Anilides')
    expect(w.text()).not.toContain('Opioids in combination')
    const more = w.find('button.classes-more')
    expect(more.text()).toBe('+1 more')
    await more.trigger('click')
    expect(w.text()).toContain('Opioids in combination with non-opioid analgesics')
  })

  it('offers no "more" when the medicine has one class', async () => {
    expect((await show(hydrocortisone)).find('button.classes-more').exists()).toBe(false)
  })

  it('offers jumps to the forms, brands and combinations, with counts', async () => {
    const w = await show(acetaminophen)
    expect(w.find('nav.med-jump').findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Summary', '#summary'], ['Forms and strengths', '#forms'], ['Brands (2)', '#brands'], ['Combinations (1)', '#combinations']])
    for (const id of ['forms', 'brands', 'combinations']) expect(w.find(`#${id}`).exists()).toBe(true)
  })

  it('lists the route sections in the jump row, keeping their anchors', async () => {
    const w = await show(hydrocortisone, 'hydrocortisone')
    expect(w.find('nav.med-jump').findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Summary', '#summary'], ['Other forms', '#other-forms'], ['On the skin', '#topical']])
    expect(w.find('#topical').exists()).toBe(true)
    expect(w.find('#other-forms').exists()).toBe(true)
    // The first section no longer repeats the page's title.
    expect(w.findAll('h2').map((h) => h.text())).toEqual(['Other forms', 'On the skin'])
  })

  // A jump changes the address's hash, and the router renames the tab on every navigation.
  it('keeps the tab named for the medicine after a jump down the page', async () => {
    await show(hydrocortisone, 'hydrocortisone')
    document.title = 'Medicine · MedGuard'
    route.hash = '#topical'
    await flushPromises()
    expect(document.title).toBe('Hydrocortisone · MedGuard')
  })

  // The hash changes in the same step as the address, before the next medicine has loaded.
  it('does not name the page after the medicine left behind when the next is not found', async () => {
    await show(hydrocortisone, 'hydrocortisone', '#topical')
    document.title = 'Medicine · MedGuard' // the router's, for the new address
    describePage() // and so is this
    api.get.mockRejectedValue(Object.assign(new Error('Medicine not found'), { status: 404, kind: 'not-found' }))
    route.hash = '' // first, as the real router's change reaches the page
    route.params.key = 'no-such-medicine'
    await flushPromises()
    expect(document.title).toBe('Medicine · MedGuard')
    expect(headTag('description')).toBe(site.description)
    expect(headTag('robots')).toBe('noindex')
  })

  // Final review: the page is kept alive, so the hash watch also fires when the reader leaves.
  it('leaves the tab alone once the reader has left the page', async () => {
    await show(hydrocortisone, 'hydrocortisone', '#topical')
    document.title = 'Compare medicines · MedGuard' // the router's, for the page left to
    route.params.key = undefined
    route.hash = ''
    await flushPromises()
    expect(document.title).toBe('Compare medicines · MedGuard')
  })

  it('has no jump row in a country with nothing on file', async () => {
    const w = await show(nothing)
    expect(w.find('nav.med-jump').exists()).toBe(false)
    expect(w.text()).toContain('No registered products on file in the Philippines.')
  })

  it('opens on the reader\'s country with its counts, supply class, forms and brands', async () => {
    const w = await show(acetaminophen)
    expect(w.find('.country-tab[aria-pressed="true"]').text()).toContain('Philippines')
    expect(w.text()).toContain('416')
    expect(w.text()).toContain('370')
    expect(w.text()).toContain('Varies by preparation')
    const row = w.findAll('.form-row').find((r) => r.text().includes('tablet'))
    expect(row.text()).toContain('500 mg')
    const biogesic = w.findAll('.brand-row').find((r) => r.text().includes('Biogesic'))
    expect(biogesic.text()).toContain('tablet 500 mg')
    // The brand opens its own page; Compare starts from it.
    expect(biogesic.findAll('a').map((a) => a.attributes('href'))).toEqual(['/brands/28928', '/compare?a=product:28928'])
  })

  it('lists a combination with its other ingredients, each linking to its page', async () => {
    const w = await show(acetaminophen)
    const neozep = w.findAll('.combo-row').find((r) => r.text().includes('Neozep'))
    expect(neozep.findAll('a').map((a) => [a.text(), a.attributes('href')])).toEqual([
      ['Chlorpheniramine', '/medicines/Chlorpheniramine'],
      ['Phenylephrine', '/medicines/Phenylephrine'],
    ])
  })

  it('names a combination\'s other ingredients by their Philippine names, linking by DDInter\'s', async () => {
    setPhNames({ Chlorpheniramine: 'Chlorphenamine' })
    const w = await show(acetaminophen)
    const neozep = w.findAll('.combo-row').find((r) => r.text().includes('Neozep'))
    expect(neozep.findAll('a').map((a) => [a.text(), a.attributes('href')])[0])
      .toEqual(['Chlorphenamine', '/medicines/Chlorpheniramine'])
    setPhNames({})
  })

  it('shows another country\'s tab, and says plainly when nothing is on file there', async () => {
    const w = await show(acetaminophen)
    await w.findAll('.country-tab').find((t) => t.text().includes('Singapore')).trigger('click')
    expect(w.text()).toContain('No registered products on file in Singapore.')
    expect(w.text()).not.toContain('Biogesic')
    await w.findAll('.country-tab').find((t) => t.text().includes('US')).trigger('click')
    expect(w.text()).toContain('Tylenol')
  })

  // Review, 2026-10-27. The country buttons are toggles: there are no tab panels behind them.
  it('offers the countries as pressed buttons, not half a tab pattern', async () => {
    const w = await show(acetaminophen)
    expect(w.find('[role="tab"]').exists()).toBe(false)
    expect(w.find('[role="group"][aria-label="Country"]').findAll('.country-tab')).toHaveLength(3)
  })

  // A US product is a record of a product sold, not a registration (brands are national).
  it('never calls a US product registered', async () => {
    const w = await show(nothing)
    await w.findAll('.country-tab').find((t) => t.text().includes('US')).trigger('click')
    expect(w.text()).toContain('No products on file in the US.')
    expect(w.text()).not.toMatch(/registered/i)
  })

  // Review, 2026-10-27: supply class is recorded per drug, and the importers file a route's
  // class under the plain drug, so a section's own line put the gels' OTC beside the tablets.
  it('states the supply class once per country, for the whole medicine', async () => {
    const med = JSON.parse(JSON.stringify(hydrocortisone))
    med.sections[0].countries[0].supply = ['rx']
    med.sections[1].countries[0].supply = ['otc']
    const w = await show(med, 'hydrocortisone')
    expect(w.findAll('.med-supply')).toHaveLength(1)
    expect(w.find('.med-supply dd').text()).toBe('Varies by preparation: Over-the-counter, Prescription drug')
    expect(w.findAll('.med-section .med-supply')).toHaveLength(0)
  })

  it('shows the supply class when only a route has products there', async () => {
    const med = JSON.parse(JSON.stringify(hydrocortisone))
    med.sections[0].countries[0] = { ...med.sections[0].countries[0], singles: 0, brands: [], supply: ['rx'] }
    const w = await show(med, 'hydrocortisone')
    expect(w.find('.med-supply dd').text()).toBe('Prescription drug')
  })

  // Review, 2026-10-27: Acetaminophen -> Caffeine -> Back before Caffeine loads.
  it("never lets an earlier medicine's answer replace the one asked for since", async () => {
    let answerCaffeine
    api.get.mockImplementationOnce(() => new Promise((r) => { answerCaffeine = r }))
    route.params.key = 'Caffeine'
    route.hash = ''
    const w = mount(MedicineView, { global: { stubs } })
    await flushPromises()
    api.get.mockResolvedValueOnce({ data: acetaminophen })
    route.params.key = 'acetaminophen'
    await flushPromises()
    answerCaffeine({ data: { ...nothing, slug: 'caffeine', name: 'Caffeine' } })
    await flushPromises()
    expect(w.find('h1').text()).toBe('Acetaminophen')
    expect(router.replace).not.toHaveBeenCalled()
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
    router.replace.mockImplementation(async () => { document.title = 'Medicine · MedGuard' })
    await show(hydrocortisone, 'Hydrocortisone (topical)')
    expect(document.title).toBe('Hydrocortisone · MedGuard')
    router.replace.mockReset()
    await show(acetaminophen)
    expect(document.title).toBe('Acetaminophen · MedGuard')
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

  // A 404 that was not the API's own (a proxy, an outage) is a failure: the page is not hidden.
  it('an outage answering 404 is a failure, not a medicine that does not exist', async () => {
    api.get.mockRejectedValue(Object.assign(new Error('Request failed (404)'), { status: 404, kind: 'failed' }))
    route.params.key = 'acetaminophen'
    const w = mount(MedicineView, { global: { stubs } })
    await flushPromises()
    expect(w.text()).not.toContain('We could not find that medicine.')
    expect(w.findComponent({ name: 'FailedState' }).exists()).toBe(true)
  })

  it('says so when the medicine is not found', async () => {
    api.get.mockRejectedValue(Object.assign(new Error('Medicine not found'), { status: 404, kind: 'not-found' }))
    route.params.key = 'no-such-medicine'
    const w = mount(MedicineView, { global: { stubs } })
    await flushPromises()
    expect(w.text()).toContain('We could not find that medicine.')
    expect(headTag('robots')).toBe('noindex')
    expect(w.find('a[href="/medicines"]').exists()).toBe(true)
  })

  it('is identity only: nothing on it speaks of interactions, and the footer is Compare\'s', async () => {
    const w = await show(acetaminophen)
    expect(w.text()).not.toMatch(/interact/i)
    expect(w.text()).toContain(PUBLIC_DISCLAIMER)
  })

  it('puts the safety note under the heading, before the summary', async () => {
    const w = await show(acetaminophen)
    const before = (a, b) => Boolean(a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING)
    const note = w.find('.page-note')
    expect(note.text()).toContain(PUBLIC_DISCLAIMER)
    expect(before(w.find('h1'), note) && before(note, w.find('.med-identity'))).toBe(true)
  })

  it('points a signed-in patient to My list, and no one else', async () => {
    expect((await show(acetaminophen)).find('a[href="/dashboard"]').exists()).toBe(false)
    auth.isAuthenticated = true
    const w = await show(acetaminophen)
    expect(w.find('a[href="/dashboard"]').text()).toBe('My list')
    expect(w.text()).toContain('My list checks the medicines you take.')
  })

  // Review, 2026-10-27: one filter and one "Show all" served every section.
  it('gives each section its own brand filter and "Show all"', async () => {
    const brands = (prefix) => Array.from({ length: 30 }, (_, i) => ({
      product_id: (prefix === 'Oral' ? 100 : 200) + i, brand: `${prefix} ${String(i).padStart(2, '0')}`,
      presentations: [pres('PH', '10 mg Tablet', 'tablet', 'oral', '10 mg', 'hydrocortisone')],
    }))
    const med = JSON.parse(JSON.stringify(hydrocortisone))
    med.sections[0].countries[0].brands = brands('Oral')
    med.sections[1].countries[0].brands = brands('Skin')
    const w = await show(med, 'hydrocortisone')
    const [plain, topical] = w.findAll('.med-section')
    await plain.find('.brand-filter').setValue('Oral 07')
    expect(plain.findAll('.brand-row')).toHaveLength(1)
    expect(topical.findAll('.brand-row')).toHaveLength(24)
    expect(topical.find('.brand-filter').element.value).toBe('')
    await topical.find('.brand-more').trigger('click')
    expect(topical.findAll('.brand-row')).toHaveLength(30)
    await plain.find('.brand-filter').setValue('')
    expect(plain.findAll('.brand-row')).toHaveLength(24)
  })

  it('says so when no brand matches the filter, and leaves the combinations alone', async () => {
    const med = JSON.parse(JSON.stringify(acetaminophen))
    med.sections[0].countries[0].brands = Array.from({ length: 30 }, (_, i) => ({
      product_id: 100 + i, brand: `Brand ${i}`, presentations: [pres('PH', '500 mg Tablet', 'tablet', 'oral', '500 mg')],
    }))
    const w = await show(med)
    await w.find('.brand-filter').setValue('zzz')
    expect(w.findAll('.brand-row')).toHaveLength(0)
    expect(w.text()).toContain('No brand matches “zzz”.')
    expect(w.findAll('.combo-row')).toHaveLength(1) // Neozep still listed
  })

  // Review, 2026-10-27: the page is kept alive, and the router retitles the tab on every
  // navigation, so a revisit must name the medicine again.
  it('names the tab again when the page is shown again from the cache', async () => {
    api.get.mockResolvedValue({ data: acetaminophen })
    route.params.key = 'acetaminophen'
    route.hash = ''
    const Host = {
      components: { MedicineView },
      data: () => ({ on: true }),
      template: '<KeepAlive><MedicineView v-if="on" /></KeepAlive>',
    }
    const w = mount(Host, { global: { stubs } })
    await flushPromises()
    expect(document.title).toBe('Acetaminophen · MedGuard')
    w.vm.on = false
    await flushPromises()
    document.title = 'Medicine · MedGuard'
    w.vm.on = true
    await flushPromises()
    expect(document.title).toBe('Acetaminophen · MedGuard')
  })
})
