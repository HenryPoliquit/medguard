import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

// The route is reactive, as vue-router's is, so a change of address reloads the page.
const { hold } = vi.hoisted(() => ({ hold: { route: null, auth: { canSendPhotos: false } } }))
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  hold.route = reactive({ params: { id: '5' }, hash: '' })
  return {
    useRoute: () => hold.route,
    RouterLink: { props: ['to'], template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>' },
  }
})
vi.mock('@/stores/store', () => ({ useAuthStore: () => hold.auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

import { api } from '@/util/api'
import { PUBLIC_DISCLAIMER } from '@/config/site'
import { setPhNames } from '@/util/phNames'
import { STRENGTHS_BY_POSITION } from '@/config/site'
import BrandView from './BrandView.vue'

const route = hold.route
enableAutoUnmount(afterEach)
const headTag = (name) => document.head.querySelector(`meta[name="${name}"]`)?.getAttribute('content')

const pres = (country, label, dosage_form, strength) => ({
  label, dosage_form, route: 'oral', country, strengths: [{ ingredient: 'metoprolol', strength }],
})
const ph = (ref, over = {}) => ({
  ref, kind: 'fda-ph', presentation: '100 mg Tablet', holder: null, manufacturer: 'Lloyd Laboratories, Inc.', manufacturerCountry: 'Philippines',
  importer: null, distributor: null, trader: null, packaging: 'Blister pack x 10', issued: '2026-02-21',
  expires: '2030-06-05', application: 'Renewal', leaflets: null, ...over,
})

const artol = {
  kind: 'drug', brand: 'Artol', drugName: 'Metoprolol', genericName: 'metoprolol', className: 'Beta blocking agents, selective',
  formularies: ['pndf'], countryCodes: ['PH'],
  presentations: [pres('PH', '100 mg Tablet', 'tablet', '100 mg'), pres('PH', '50 mg Tablet', 'tablet', '50 mg')],
  registerDate: '2026-10-22',
  registrations: [
    ph('DR-1', {
      leaflets: [
        { version: 'PI_01', link: 'https://drive.google.com/file/d/a/view' },
        { version: 'PI_01', link: 'https://drive.google.com/file/d/b/view' },
        { version: 'PIL_01', link: 'javascript:alert(1)' },
      ],
    }),
    ph('DR-2', { presentation: '50 mg Tablet', issued: '2025-12-08', expires: '2030-10-13' }),
  ],
  sameBrand: [{ productId: 77, countryCodes: ['US'], ingredients: ['Vardenafil'] }],
}

const panadol = {
  kind: 'drug', brand: 'Panadol', drugName: 'Acetaminophen', genericName: 'acetaminophen', className: 'Anilides',
  formularies: [], countryCodes: ['SG', 'US'], presentations: [], registerDate: null, sameBrand: [],
  registrations: [
    { ref: '1095636', kind: 'rxnorm', holder: null, manufacturer: null, manufacturerCountry: null, importer: null,
      distributor: null, trader: null, packaging: null, issued: null, expires: null, application: null, leaflets: null },
    { ref: '200977', kind: 'rxnorm', holder: null, manufacturer: null, manufacturerCountry: null, importer: null,
      distributor: null, trader: null, packaging: null, issued: null, expires: null, application: null, leaflets: null },
    { ref: 'SIN05919P', kind: 'hsa', holder: null, manufacturer: 'HALEON PTY LTD', manufacturerCountry: 'MALAYSIA',
      importer: null, distributor: null, trader: null, packaging: null, issued: '1991-05-23', expires: null,
      application: null, leaflets: null },
  ],
}

async function show(profile, id = '5') {
  route.params.id = id
  if (profile instanceof Error) api.get.mockRejectedValue(profile)
  else api.get.mockResolvedValue({ data: profile })
  const w = mount(BrandView)
  await flushPromises()
  return w
}

// The product and the photo list are two requests, so each can be held or fail on its own.
function answer(profile, photos) {
  api.get.mockImplementation((url) => (url === '/api/public/photos' ? photos() : Promise.resolve({ data: profile })))
}
const photoOf = (ref) => ({ ref, url: `https://photos.example/${ref}.jpg`, credit: 'Photo: MedGuard' })

describe('BrandView photos', () => {
  afterEach(() => api.get.mockReset())

  it('a box with a photo shows it, and a box without one shows none', async () => {
    route.params.id = '5'
    answer(artol, async () => ({ data: [photoOf('DR-2')] }))
    const w = mount(BrandView)
    await flushPromises()
    const [first, second] = w.findAll('.reg')
    expect(first.find('img').exists()).toBe(false)
    expect(second.find('.reg-head + figure img').attributes('alt')).toBe('Box of Artol, 50 mg Tablet')
    expect(second.find('figcaption').text()).toBe('Example packaging; it may differ. Photo: MedGuard')
    // The record is folded, and the photo is not part of what folds.
    expect(second.find('.reg-more').attributes('aria-expanded')).toBe('false')
    expect(second.find('dl figure').exists()).toBe(false)
  })

  it('a box the register gives no strength for is still named', async () => {
    route.params.id = '5'
    answer({ ...artol, registrations: [ph('DR-1', { presentation: null })] }, async () => ({ data: [photoOf('DR-1')] }))
    const w = mount(BrandView)
    await flushPromises()
    expect(w.find('.reg img').attributes('alt')).toBe('Box of Artol')
  })

  it('a photo never changes the order of the boxes', async () => {
    route.params.id = '5'
    answer(artol, async () => ({ data: [photoOf('DR-2')] }))
    const w = mount(BrandView)
    await flushPromises()
    expect(w.findAll('.reg')[1].find('figure').exists()).toBe(true)
    expect(w.findAll('.reg .reg-ref .data-token').map((t) => t.text())).toEqual(['DR-1', 'DR-2'])
  })

  it('the page reads as normal when the photo list fails', async () => {
    route.params.id = '5'
    answer(artol, () => Promise.reject(new Error('down')))
    const w = mount(BrandView)
    await flushPromises()
    expect(api.get).toHaveBeenCalledWith('/api/public/photos')
    expect(w.findAll('.reg')).toHaveLength(2)
    expect(w.find('img').exists()).toBe(false)
    expect(w.text()).not.toContain('Try again')
    expect(w.find('h1').text()).toBe('Artol')
  })

  it('the photo list is not waited for', async () => {
    route.params.id = '5'
    answer(artol, () => new Promise(() => {}))
    const w = mount(BrandView)
    await flushPromises()
    expect(api.get).toHaveBeenCalledWith('/api/public/photos')
    expect(w.findAll('.reg')).toHaveLength(2)
    expect(w.find('.loading-line').exists()).toBe(false)
  })

  it('a kept page reads the list again when it comes back, so a change shows', async () => {
    route.params.id = '5'
    answer(artol, async () => ({ data: [] }))
    const Host = {
      components: { BrandView },
      props: ['on'],
      template: '<KeepAlive><BrandView v-if="on" /></KeepAlive>',
    }
    const w = mount(Host, { props: { on: true } })
    await flushPromises()
    const reads = () => api.get.mock.calls.filter(([url]) => url === '/api/public/photos').length
    expect(reads()).toBe(1)
    await w.setProps({ on: false })
    answer(artol, async () => ({ data: [photoOf('DR-2')] }))
    await w.setProps({ on: true })
    await flushPromises()
    expect(reads()).toBe(2)
    expect(w.find('figure img').exists()).toBe(true)
  })
})

describe('BrandView sending a photo', () => {
  afterEach(() => { api.get.mockReset(); hold.auth.canSendPhotos = false })
  const global = { stubs: { 'v-icon': true } }
  const add = (box) => box.findAll('button').filter((b) => b.text() === 'Add a photo of this box')

  it('only someone who can send sees the button, and only on a box with no photo', async () => {
    hold.auth.canSendPhotos = true
    route.params.id = '5'
    answer(artol, async () => ({ data: [photoOf('DR-2')] }))
    const w = mount(BrandView, { global })
    await flushPromises()
    const [first, second] = w.findAll('.reg')
    expect(add(first)).toHaveLength(1)
    expect(add(second)).toHaveLength(0)
    expect(second.find('figure img').exists()).toBe(true)
    // It sits where a photo would, under the box's name and number.
    expect(first.find('.reg-head + .send-photo').exists()).toBe(true)
  })

  it('asks for the number of the box it was pressed on', async () => {
    hold.auth.canSendPhotos = true
    route.params.id = '5'
    answer(artol, async () => ({ data: [] }))
    const w = mount(BrandView, { global })
    await flushPromises()
    await add(w.findAll('.reg')[1])[0].trigger('click')
    expect(w.findAll('.reg')[1].find('.send-hint').text()).toBe('Check the number on the box is DR-2.')
    expect(w.findAll('.reg')[0].find('.send-hint').exists()).toBe(false)
    expect(w.findAll('.reg')[1].find('.send-preview').exists()).toBe(false)
  })

  // A visitor, a patient and a professional the administrator has not approved all read false.
  it('is not shown to anyone who cannot send', async () => {
    hold.auth.canSendPhotos = false
    route.params.id = '5'
    answer(artol, async () => ({ data: [] }))
    const w = mount(BrandView, { global })
    await flushPromises()
    expect(w.text()).not.toContain('Add a photo of this box')
  })

  it('is not shown on a US product, which has no box', async () => {
    hold.auth.canSendPhotos = true
    route.params.id = '5'
    answer({ ...panadol, registrations: panadol.registrations.filter((r) => r.kind === 'rxnorm') }, async () => ({ data: [] }))
    const w = mount(BrandView, { global })
    await flushPromises()
    expect(w.text()).not.toContain('Add a photo of this box')
  })

  // A box that may already have a photo is not offered one: the list says which have.
  it('is not offered until the photo list has been read, or when it cannot be', async () => {
    hold.auth.canSendPhotos = true
    route.params.id = '5'
    answer(artol, () => new Promise(() => {}))
    let w = mount(BrandView, { global })
    await flushPromises()
    expect(w.text()).not.toContain('Add a photo of this box')
    w.unmount()
    answer(artol, () => Promise.reject(new Error('down')))
    w = mount(BrandView, { global })
    await flushPromises()
    expect(w.text()).not.toContain('Add a photo of this box')
    expect(w.findAll('.reg')).toHaveLength(2)
  })

  it('is taken back when the page comes back and the box has a photo by then', async () => {
    hold.auth.canSendPhotos = true
    route.params.id = '5'
    answer(artol, async () => ({ data: [] }))
    const Host = { components: { BrandView }, props: ['on'], template: '<KeepAlive><BrandView v-if="on" /></KeepAlive>' }
    const w = mount(Host, { props: { on: true }, global })
    await flushPromises()
    expect(add(w.findAll('.reg')[1])).toHaveLength(1)
    await w.setProps({ on: false })
    answer(artol, async () => ({ data: [photoOf('DR-2')] }))
    await w.setProps({ on: true })
    await flushPromises()
    expect(add(w.findAll('.reg')[1])).toHaveLength(0)
  })
})

describe('BrandView', () => {
  afterEach(() => api.get.mockReset())

  it('asks for the product by its id and names it', async () => {
    const w = await show(artol)
    expect(api.get).toHaveBeenCalledWith('/api/public/products/5')
    expect(w.find('h1').text()).toBe('Artol')
    expect(w.text()).toContain('Registered in the Philippines')
    expect(w.find('a[href="/medicines/Metoprolol"]').text()).toBe('metoprolol')
    expect(w.text()).toContain('Listed in the Philippine National Drug Formulary')
    expect(document.title).toBe('Artol · MedGuard')
    expect(headTag('description')).toBe('What MedGuard has on record for Artol: its active ingredients, forms and strengths by country.')
  })

  it('writes its ingredient by its Philippine name where it has one, linking the medicine page', async () => {
    const w = await show({ ...panadol, phName: 'Paracetamol' })
    const a = w.find('.ingredient-row a')
    expect([a.text(), a.attributes('href')]).toEqual(['paracetamol', '/medicines/Acetaminophen'])
  })

  it('shows an FDA registration as the register wrote it, its dates in words, and no empty row', async () => {
    const w = await show(artol)
    const first = w.findAll('.reg')[0]
    expect(first.text()).toContain('FDA registration number')
    expect(first.text()).toContain('DR-1')
    expect(first.text()).toContain('Issued21 February 2026')
    expect(first.text()).toContain('Valid until5 June 2030')
    expect(first.text()).toContain('Made inPhilippines')
    expect(first.text()).not.toContain('Importer')
    expect(w.text()).toContain('FDA register as of 22 October 2026')
  })

  it('says which box each registration is, its record folded beneath when there are several', async () => {
    const w = await show(artol)
    const [first, second] = w.findAll('.reg')
    expect(first.find('.reg-head').text()).toBe('100 mg Tablet FDA registration number DR-1')
    expect(second.find('.reg-head').text()).toBe('50 mg Tablet FDA registration number DR-2')
    // Its documents stay in view; the rest of its record opens on request.
    expect(first.findAll('.reg-docs a')).toHaveLength(2)
    const fields = first.find('.reg-fields').element
    expect(fields.style.display).toBe('none')
    const button = first.find('button')
    expect([button.text(), button.attributes('aria-expanded')]).toEqual(['Show details', 'false'])
    await button.trigger('click')
    expect(fields.style.display).toBe('')
    expect([button.text(), button.attributes('aria-expanded')]).toEqual(['Hide details', 'true'])
    expect(second.find('.reg-fields').element.style.display).toBe('none')
  })

  it('shows a lone registration whole, with nothing to unfold', async () => {
    const w = await show({ ...artol, registrations: [artol.registrations[1]] })
    const reg = w.find('.reg')
    expect(reg.find('button').exists()).toBe(false)
    expect(reg.find('.reg-fields').element.style.display).toBe('')
  })

  it('links each registration its own documents, numbered, in a new tab, https only', async () => {
    const w = await show(artol)
    const [first, second] = w.findAll('.reg')
    const links = first.findAll('a')
    expect(links.map((a) => a.text())).toEqual(['Package insert (Philippine FDA)', 'Package insert 2 (Philippine FDA)'])
    for (const a of links) {
      expect(a.attributes('target')).toBe('_blank')
      expect(a.attributes('rel')).toBe('noopener noreferrer')
      expect(a.attributes('href')).toMatch(/^https:\/\//)
    }
    expect(w.find('a[href^="javascript:"]').exists()).toBe(false)
    // None on file: no line at all, never "No package insert".
    expect(second.findAll('a')).toHaveLength(0)
    expect(second.text()).not.toMatch(/package insert|leaflet/i)
  })

  it('shows a licence and a US product by their own labels, leaving out what is not stated', async () => {
    const w = await show(panadol)
    const text = w.text()
    expect(text).toContain('Licence number')
    expect(text).toContain('SIN05919P')
    expect(text).toContain('Approved23 May 1991')
    expect(text).not.toContain('Licence holder')
    expect(text).toContain('RxNorm product')
    expect(text).toContain('1095636, 200977')
    expect(text).not.toMatch(/registration number/i)
  })

  it("shows a US product's own label: its boxed warning, then its storage, each marked as the US label", async () => {
    const usLabel = {
      setId: '19a69a72-ac5d-45d5-a94d-a5aaecbe4730', effective: '2025-07-08',
      boxedWarning: 'WARNING: BLEEDING RISK Warfarin Sodium can cause major or fatal bleeding.',
      storage: 'Store at 20° to 25°C (68° to 77°F). Protect from light and moisture.',
    }
    const w = await show({ ...panadol, brand: 'Jantoven', usLabel })
    const box = w.findComponent({ name: 'UsLabelNote' })
    expect(box.exists()).toBe(true)
    expect(box.text()).toContain(usLabel.boxedWarning)
    const storage = w.find('.us-storage')
    expect(storage.text()).toContain('Storage (US label)')
    expect(storage.text()).toContain(usLabel.storage)
    expect(storage.text()).toContain('From the US prescribing label (FDA). Labels in the Philippines and Singapore may differ.')
    // The warning comes first.
    expect(w.html().indexOf('us-label-box')).toBeLessThan(w.html().indexOf('us-storage'))
  })

  it('shows a US label with storage only as storage, with no box', async () => {
    const usLabel = { setId: 'a60cc18b-0631-4cf0-b021-9f52224ece65', effective: '2024-04-15', boxedWarning: null, storage: 'Store at 20-25°C.' }
    const w = await show({ ...panadol, usLabel })
    expect(w.findComponent({ name: 'UsLabelNote' }).exists()).toBe(false)
    expect(w.find('.us-storage').text()).toContain('Store at 20-25°C.')
    // With no box to carry it, the storage line links the label.
    const a = w.find('.us-storage a')
    expect(a.attributes('href')).toBe(`https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=${usLabel.setId}`)
    expect(a.attributes('rel')).toBe('noopener noreferrer')
  })

  it('folds long storage text after whole sentences, as a long warning folds', async () => {
    const storage = `${'Store the vials in the carton until use to protect from light. '.repeat(15)}Do not freeze.`
    const usLabel = { setId: '23d2d448-a744-4877-9f2d-7e57c198da89', effective: '2024-01-01', boxedWarning: null, storage }
    const w = await show({ ...panadol, usLabel })
    const block = w.find('.us-storage')
    expect(block.find('.fold-rest').element.style.display).toBe('none')
    expect(block.find('button').text()).toBe('Show all of it')
    expect(block.find('.fold-text').text().replace(/\s+/g, ' ')).toBe(storage)
  })

  it('shows a Philippine product no US label at all, and no storage', async () => {
    const w = await show({ ...artol, usLabel: null })
    expect(w.findComponent({ name: 'UsLabelNote' }).exists()).toBe(false)
    expect(w.text()).not.toMatch(/storage|US prescribing label/i)
  })

  it('lists other medicines under the same name, each linking to its own page', async () => {
    const w = await show(artol)
    const other = w.find('a[href="/brands/77"]')
    expect(other.text()).toBe('Vardenafil')
    expect(w.text()).toContain('Also on record under this name')
    expect(w.find('a[href="/compare?a=product:5"]').exists()).toBe(true)
  })

  it('says what another medicine under the same name contains by the Philippine name', async () => {
    setPhNames({ Acetaminophen: 'Paracetamol' })
    const w = await show({ ...artol, sameBrand: [{ productId: 77, countryCodes: ['US'], ingredients: ['Acetaminophen'] }] })
    expect(w.find('a[href="/brands/77"]').text()).toBe('Paracetamol')
    setPhNames({})
  })

  describe('a combination whose strengths are as the register writes them', () => {
    const ingredients = [
      { drugName: 'Acetaminophen', genericName: 'acetaminophen', phName: 'Paracetamol', className: 'Anilides' },
      { drugName: 'Ibuprofen', genericName: 'ibuprofen', className: 'Propionic acid derivatives' },
    ]
    const alaxan = (strengths) => ({
      kind: 'product', brand: 'Alaxan', formularies: [], countryCodes: ['PH'], registerDate: null, registrations: [], sameBrand: [], ingredients,
      presentations: [{ label: '200 mg/325 mg Tablet', dosage_form: 'tablet', route: 'oral', country: 'PH', strengths }],
    })

    it('says their order may not match the ingredients, beside the strengths', async () => {
      const w = await show(alaxan(null))
      expect(w.find('#forms').text()).toContain('200 mg/325 mg Tablet')
      expect(w.find('#forms .forms-note').text()).toBe(STRENGTHS_BY_POSITION)
    })

    it("reads Singapore's joined amounts with a plus, in the forms and on record", async () => {
      const w = await show({
        ...alaxan(null),
        registrations: [{ ...ph('SIN1', { kind: 'hsa' }), presentation: '600 mcg/patch&&6 mg/patch patch' }],
        presentations: [{ label: '600 mcg/patch&&6 mg/patch patch', dosage_form: 'patch', route: 'transdermal', country: 'SG', strengths: null }],
      })
      expect(w.find('#forms').text()).toContain('600 mcg/patch + 6 mg/patch patch')
      expect(w.find('#on-record .reg-what').text()).toBe('600 mcg/patch + 6 mg/patch patch')
      expect(w.text()).not.toContain('&&')
    })

    it('says nothing when each strength names its ingredient', async () => {
      const w = await show(alaxan([{ ingredient: 'ibuprofen', strength: '200 mg' }, { ingredient: 'acetaminophen', strength: '325 mg' }]))
      expect(w.find('#forms').text()).toContain('acetaminophen 325 mg + ibuprofen 200 mg')
      expect(w.find('.forms-note').exists()).toBe(false)
    })
  })

  it('says nothing about order on a single medicine', async () => {
    const w = await show(artol)
    expect(w.find('.forms-note').exists()).toBe(false)
  })

  it('puts the safety note under the heading, before the ingredients', async () => {
    const w = await show(artol)
    const before = (a, b) => Boolean(a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING)
    const note = w.find('.page-note')
    expect(note.text()).toContain(PUBLIC_DISCLAIMER)
    expect(before(w.find('h1'), note) && before(note, w.find('.ingredient-list'))).toBe(true)
  })

  it('sums the product up as facts, with contents beside it', async () => {
    const w = await show(artol)
    expect(w.findAll('.brand-summary .facts dt').map((d) => d.text())).toEqual(['Where on record', 'Active ingredient', 'Formulary'])
    expect(w.find('nav.med-jump').findAll('a').map((a) => a.text())).toEqual(['Summary', 'Forms and strengths', 'On record', 'Also under this name'])
  })

  it('sets only registration numbers in the monospace', async () => {
    const w = await show(artol)
    expect(w.findAll('.data-token').map((c) => c.text())).toEqual(['DR-1', 'DR-2'])
  })

  it('says a failed load failed, and Try again asks again', async () => {
    const w = await show(Object.assign(new Error('down'), { status: 503, kind: 'failed' }))
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    api.get.mockReset()
    api.get.mockResolvedValue({ data: artol })
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(w.find('h1').text()).toBe('Artol')
  })

  it('says identity only, never interactions', async () => {
    const w = await show(artol)
    expect(w.text()).toContain(PUBLIC_DISCLAIMER)
    expect(w.text()).not.toMatch(/interaction/i)
  })

  it('says it could not find a product the API does not have, or an id that is not one', async () => {
    const missing = Object.assign(new Error('Not found'), { status: 404, kind: 'not-found' })
    let w = await show(missing, '999999')
    expect(w.text()).toContain('We could not find that product.')
    expect(headTag('robots')).toBe('noindex')
    expect(w.find('a[href="/medicines"]').exists()).toBe(true)

    api.get.mockReset()
    w = await show(artol, 'abc')
    expect(api.get).not.toHaveBeenCalled()
    expect(w.text()).toContain('We could not find that product.')
    expect(headTag('robots')).toBe('noindex')
  })
})
