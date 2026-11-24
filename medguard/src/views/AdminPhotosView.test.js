import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h, KeepAlive, nextTick, ref } from 'vue'

const { auth } = vi.hoisted(() => ({ auth: { pendingPhotos: 0 } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn(), del: vi.fn() } }))
vi.mock('@/util/photoFile', () => ({ prepareBoxPhoto: vi.fn() }))

import { api } from '@/util/api'
import { prepareBoxPhoto } from '@/util/photoFile'
import AdminPhotosView from './AdminPhotosView.vue'

enableAutoUnmount(afterEach)

const ODD_REF = 'DR-XY24987 (For Export Only)'
const urlOf = (name) => `https://firebasestorage.googleapis.com/v0/b/b/o/medicine-photos%2F${name}.jpg?alt=media`
const photo = (over = {}) => ({
  ref: 'DR-1',
  url: urlOf('one'),
  credit: 'Photo: MedGuard',
  uploadedAt: '2026-11-05T08:00:00.000Z',
  brand: 'Biogesic',
  productId: 5,
  presentation: '500 mg Tablet',
  ...over,
})
const biogesic = {
  kind: 'drug',
  brand: 'Biogesic',
  drugName: 'Acetaminophen',
  registrations: [
    { ref: 'DR-1', kind: 'fda-ph', presentation: '500 mg Tablet' },
    { ref: ODD_REF, kind: 'fda-ph', presentation: '250 mg Syrup' },
    { ref: 'SIN1', kind: 'hsa', presentation: null },
    { ref: '200977', kind: 'rxnorm', presentation: null },
  ],
}

const Search = {
  name: 'DrugSearchField',
  props: ['modelValue', 'items', 'loading'],
  emits: ['update:modelValue', 'search', 'focus'],
  template: '<input class="search-stub">',
}

function answers({ photos = [], product = biogesic, waiting = [], image = 'QUJD' } = {}) {
  api.get.mockImplementation(async (path) => {
    if (path === '/api/admin/photos') return { data: photos }
    if (path === '/api/admin/photo-submissions') return { data: waiting }
    if (/^\/api\/admin\/photo-submissions\/\d+\/image$/.test(path)) {
      if (image === null) throw Object.assign(new Error('This image is no longer stored.'), { status: 404, kind: 'not-found' })
      return { data: { image } }
    }
    if (path.startsWith('/api/public/products/')) return { data: product }
    return { data: [] }
  })
}

// onActivated runs only inside KeepAlive, as the admin area mounts the page.
const shown = ref(true)
const Host = { setup: () => () => h(KeepAlive, null, [shown.value ? h(AdminPhotosView) : null]) }
const global = {
  stubs: {
    DrugSearchField: Search,
    RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' },
    'v-icon': true,
  },
}

async function open(options) {
  answers(options)
  const w = mount(Host, { global })
  await flushPromises()
  return w
}

async function pick(w, value = 'product:5') {
  w.findComponent(Search).vm.$emit('update:modelValue', value)
  await flushPromises()
}

const boxOf = (w, ref) => w.findAll('.box-row').find((b) => b.text().includes(ref))

async function chooseFile(box, name = 'box.jpg') {
  const input = box.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['photo'], name)], configurable: true })
  await input.trigger('change')
}

beforeEach(() => {
  vi.clearAllMocks()
  shown.value = true
  auth.pendingPhotos = 0
  prepareBoxPhoto.mockResolvedValue('YWJj')
  // jsdom has neither; a real browser's preview is checked in a browser.
  URL.createObjectURL = vi.fn(() => 'blob:chosen')
  URL.revokeObjectURL = vi.fn()
})

describe('Box photos page', () => {
  it('it lists the photos so far, with their brand and a count', async () => {
    const w = await open({
      photos: [
        photo(),
        photo({ ref: 'DR-GONE', url: urlOf('two'), brand: null, productId: null, presentation: null }),
      ],
    })
    expect(api.get).toHaveBeenCalledWith('/api/admin/photos')
    expect(w.find('h1').text()).toBe('Box photos')
    expect(w.find('.photos-count').text()).toBe('2')
    const [first, gone] = w.findAll('.photo-row')
    expect(first.text()).toContain('Biogesic')
    expect(first.text()).toContain('500 mg Tablet')
    expect(first.text()).toContain('DR-1')
    expect(first.find('a[href="/brands/5"]').exists()).toBe(true)
    // A registration that has left the register: the photo still shows, and can be removed.
    expect(gone.text()).toContain('DR-GONE')
    expect(gone.text()).toContain('No longer on the register')
    expect(gone.find('.remove').exists()).toBe(true)
  })

  it('a list that could not be read is not an empty one', async () => {
    const w = await open()
    api.get.mockRejectedValueOnce(Object.assign(new Error('down'), { kind: 'failed' }))
    const again = mount(Host, { global })
    await flushPromises()
    expect(again.text()).toContain('MedGuard could not reach its data.')
    expect(again.text()).not.toContain('No photos yet')
    expect(w.text()).toContain('No photos yet')
  })

  it('picking a generic says to pick a brand', async () => {
    const w = await open()
    await pick(w, 'Acetaminophen')
    expect(w.text()).toContain('Pick a brand: a photo belongs to one box.')
    expect(api.get).not.toHaveBeenCalledWith(expect.stringContaining('/api/public/products/'))
    expect(w.findAll('.box-row')).toHaveLength(0)
  })

  it('picking a brand lists every box with its registration number', async () => {
    const w = await open()
    await pick(w)
    expect(api.get).toHaveBeenCalledWith('/api/public/products/5')
    const boxes = w.findAll('.box-row')
    expect(boxes).toHaveLength(3)
    expect(boxes[0].text()).toContain('500 mg Tablet')
    expect(boxes[0].find('.data-token').text()).toBe('DR-1')
    expect(boxes[1].find('.data-token').text()).toBe(ODD_REF)
    expect(boxes[2].find('.data-token').text()).toBe('SIN1')
  })

  it('a US product has no box, and the page says so', async () => {
    const w = await open({ product: { ...biogesic, registrations: [{ ref: '200977', kind: 'rxnorm', presentation: null }] } })
    await pick(w)
    expect(w.findAll('.box-row')).toHaveLength(0)
    expect(w.text()).toContain('no Philippine or Singapore registration')
  })

  it('Save stays off until there is a file and a credit, and says why', async () => {
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    const save = () => box.find('.save')
    expect(box.find('input[type="file"]').attributes('accept')).toBe('image/*')
    expect(box.find('input.credit').element.value).toBe('Photo: MedGuard')
    expect(save().attributes('disabled')).toBeDefined()
    expect(box.text()).toContain('Choose a photo to save it.')

    await chooseFile(box)
    expect(save().attributes('disabled')).toBeUndefined()
    expect(box.text()).not.toContain('Choose a photo to save it.')

    await box.find('input.credit').setValue('Ph')
    expect(save().attributes('disabled')).toBeDefined()
    expect(box.find('.field-error').text()).toBe('Say who took it, or where it is from, in 3 characters or more.')

    await box.find('input.credit').setValue('     ')
    expect(save().attributes('disabled')).toBeDefined()
    expect(box.find('.field-error').exists()).toBe(true)

    await box.find('input.credit').setValue('Pho')
    expect(save().attributes('disabled')).toBeUndefined()
    expect(box.find('.field-error').exists()).toBe(false)
  })

  it('saving posts ref, credit and image, then shows the photo without a reload', async () => {
    api.post.mockResolvedValue({ data: { ref: ODD_REF, url: urlOf('new'), credit: 'Photo: Ana', uploadedAt: '2026-11-05T09:00:00.000Z' } })
    const w = await open()
    await pick(w)
    const box = boxOf(w, ODD_REF)
    await chooseFile(box)
    await box.find('input.credit').setValue('  Photo: Ana ')
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/photos', { ref: ODD_REF, credit: 'Photo: Ana', image: 'YWJj' })
    expect(prepareBoxPhoto).toHaveBeenCalledOnce()

    const img = boxOf(w, ODD_REF).find('figure img')
    expect(img.attributes('src')).toBe(urlOf('new'))
    expect(img.attributes('alt')).toBe('Box of Biogesic, 250 mg Syrup')
    // And in the list below, with its brand, the file cleared for the next one.
    expect(w.find('.photos-count').text()).toBe('1')
    expect(w.find('.photo-row').text()).toContain('Biogesic')
    expect(w.find('.photo-row a[href="/brands/5"]').exists()).toBe(true)
    expect(boxOf(w, ODD_REF).find('.save').attributes('disabled')).toBeDefined()
  })

  it('a replacement takes the old photo\'s place in the list', async () => {
    api.post.mockResolvedValue({ data: { ref: 'DR-1', url: urlOf('new'), credit: 'Photo: MedGuard', uploadedAt: '2026-11-05T09:00:00.000Z' } })
    const w = await open({ photos: [photo()] })
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(w.find('.photos-count').text()).toBe('1')
    expect(boxOf(w, 'DR-1').find('figure img').attributes('src')).toBe(urlOf('new'))
  })

  it('an unreadable file says so and sends nothing', async () => {
    prepareBoxPhoto.mockRejectedValue(Object.assign(new Error('cannot decode'), { code: 'unreadable' }))
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box, 'box.heic')
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(boxOf(w, 'DR-1').find('.error-strip').text()).toBe('This image could not be read. Use a JPEG or PNG.')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('removing asks first, then deletes by the encoded number', async () => {
    api.del.mockResolvedValue({ success: true })
    const w = await open({ photos: [photo({ ref: ODD_REF })] })
    await pick(w)
    const box = boxOf(w, ODD_REF)
    expect(boxOf(w, 'DR-1').find('.remove').exists()).toBe(false)
    await box.find('.remove').trigger('click')
    expect(api.del).not.toHaveBeenCalled()
    await box.find('.confirm-remove').trigger('click')
    await flushPromises()
    expect(api.del).toHaveBeenCalledWith('/api/admin/photos?ref=DR-XY24987%20(For%20Export%20Only)')
    expect(boxOf(w, ODD_REF).find('figure').exists()).toBe(false)
    expect(w.find('.photos-count').text()).toBe('0')
  })

  it('a photo in the list is removed from the list', async () => {
    api.del.mockResolvedValue({ success: true })
    const w = await open({ photos: [photo({ ref: 'DR-GONE', brand: null, productId: null, presentation: null })] })
    const row = w.find('.photo-row')
    await row.find('.remove').trigger('click')
    await row.find('.confirm-remove').trigger('click')
    await flushPromises()
    expect(api.del).toHaveBeenCalledWith('/api/admin/photos?ref=DR-GONE')
    expect(w.findAll('.photo-row')).toHaveLength(0)
  })

  it("a failed removal says why and keeps the photo", async () => {
    api.del.mockRejectedValue(Object.assign(new Error('This box has no photo.'), { status: 404, kind: 'not-found' }))
    const w = await open({ photos: [photo()] })
    const row = w.find('.photo-row')
    await row.find('.remove').trigger('click')
    await row.find('.confirm-remove').trigger('click')
    await flushPromises()
    expect(w.find('.photo-row .error-strip').text()).toBe('This box has no photo.')
    expect(w.findAll('.photo-row')).toHaveLength(1)
  })

  it("a failed save shows the API's words and keeps the old photo", async () => {
    api.post.mockRejectedValue(Object.assign(new Error('That number is not a Philippine or Singapore registration.'), { status: 404, kind: 'not-found' }))
    const w = await open({ photos: [photo()] })
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(boxOf(w, 'DR-1').find('.error-strip').text()).toBe('That number is not a Philippine or Singapore registration.')
    expect(w.find('.photo-row figure img').attributes('src')).toBe(urlOf('one'))
    expect(api.post).toHaveBeenCalledOnce()
  })

  it("the bucket's refusal reads in the API's words", async () => {
    api.post.mockRejectedValue(Object.assign(new Error('The photo could not be stored. Try again.'), { status: 502, kind: 'failed' }))
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(boxOf(w, 'DR-1').find('.error-strip').text()).toBe('The photo could not be stored. Try again.')
  })

  it('says a saved photo goes on the site at once', async () => {
    const w = await open()
    expect(w.text()).toContain('A saved photo shows on the site straight away.')
  })

  it('a chosen photo shows before it is saved, and says it is not saved', async () => {
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    expect(box.find('.box-preview').exists()).toBe(false)
    await chooseFile(box)
    expect(box.find('.box-preview').attributes('src')).toBe('blob:chosen')
    expect(box.find('.box-preview').attributes('alt')).toBe('Chosen photo of Biogesic, 500 mg Tablet, not saved yet')
    expect(box.text()).toContain('Not saved yet')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('a chosen photo stands in for the current one, which comes back if the save fails', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('The photo could not be stored. Try again.'), { status: 502, kind: 'failed' }))
    const w = await open({ photos: [photo()] })
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    expect(box.find('figure').exists()).toBe(false)
    await box.find('.save').trigger('click')
    await flushPromises()
    // The choice stays, to try again, and nothing live has changed.
    expect(boxOf(w, 'DR-1').find('.box-preview').exists()).toBe(true)
    expect(w.find('.photo-row figure img').attributes('src')).toBe(urlOf('one'))
  })

  it('a saved photo replaces its preview, and the preview is let go', async () => {
    api.post.mockResolvedValue({ data: { ref: 'DR-1', url: urlOf('new'), credit: 'Photo: MedGuard', uploadedAt: '2026-11-05T09:00:00.000Z' } })
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(box.find('.box-preview').exists()).toBe(false)
    expect(box.text()).not.toContain('Not saved yet')
    expect(box.find('figure img').attributes('src')).toBe(urlOf('new'))
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:chosen')
  })

  it('a file the browser cannot show is refused as soon as it is chosen', async () => {
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box, 'box.heic')
    await box.find('.box-preview').trigger('error')
    expect(box.find('.error-strip').text()).toBe('This image could not be read. Use a JPEG or PNG.')
    expect(box.find('.box-preview').exists()).toBe(false)
    expect(box.find('.save').attributes('disabled')).toBeDefined()
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:chosen')
  })

  it('Save says it is saving, and the file cannot change meanwhile', async () => {
    let answer
    api.post.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    expect(box.find('.save').text()).toBe('Save')
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(box.find('.save').text()).toBe('Saving…')
    expect(box.find('.save').attributes('disabled')).toBeDefined()
    expect(box.find('input[type="file"]').attributes('disabled')).toBeDefined()
    answer({ data: { ref: 'DR-1', url: urlOf('new'), credit: 'Photo: MedGuard', uploadedAt: '2026-11-05T09:00:00.000Z' } })
    await flushPromises()
    expect(box.find('.save').text()).toBe('Save')
  })

  describe('another brand picked while a save is on its way', () => {
    const saved = { data: { ref: 'DR-1', url: urlOf('new'), credit: 'Photo: MedGuard', uploadedAt: '2026-11-05T09:00:00.000Z' } }

    async function saveStillRunning(w) {
      let answer
      api.post.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
      await pick(w)
      const box = boxOf(w, 'DR-1')
      await chooseFile(box)
      await box.find('.save').trigger('click')
      await flushPromises()
      return answer
    }

    it('one still loading: the save is not called a failure', async () => {
      const w = await open()
      const answer = await saveStillRunning(w)
      api.get.mockImplementation((path) => (path === '/api/public/products/6' ? new Promise(() => {}) : Promise.resolve({ data: biogesic })))
      await pick(w, 'product:6')
      answer(saved)
      await flushPromises()
      const row = w.find('.photo-row')
      expect(row.text()).toContain('Biogesic')
      expect(row.find('a[href="/brands/5"]').exists()).toBe(true)
      await pick(w)
      const box = boxOf(w, 'DR-1')
      expect(box.find('.error-strip').exists()).toBe(false)
      expect(box.find('.box-saved').exists()).toBe(true)
      expect(box.find('.box-preview').exists()).toBe(false)
    })

    it('one already loaded: the photo stays under the brand it was saved for', async () => {
      const w = await open()
      const answer = await saveStillRunning(w)
      api.get.mockImplementation(async (path) => (
        path === '/api/public/products/6'
          ? { data: { ...biogesic, brand: 'Panadol', registrations: [{ ref: 'DR-9', kind: 'fda-ph', presentation: '500 mg Tablet' }] } }
          : { data: biogesic }
      ))
      await pick(w, 'product:6')
      answer(saved)
      await flushPromises()
      const row = w.find('.photo-row')
      expect(row.text()).toContain('Biogesic')
      expect(row.text()).not.toContain('Panadol')
      expect(row.find('a[href="/brands/5"]').exists()).toBe(true)
      expect(row.find('a[href="/brands/6"]').exists()).toBe(false)
    })
  })

  it('a saved photo says so and links to its Brand page, until the next choice', async () => {
    api.post.mockResolvedValue({ data: { ref: 'DR-1', url: urlOf('new'), credit: 'Photo: MedGuard', uploadedAt: '2026-11-05T09:00:00.000Z' } })
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    expect(box.find('.box-saved').exists()).toBe(false)
    await chooseFile(box)
    await box.find('.save').trigger('click')
    await flushPromises()
    expect(box.find('.box-saved').text()).toContain('Saved.')
    expect(box.find('.box-saved a[href="/brands/5"]').text()).toBe('See it on the Brand page')
    expect(box.text()).not.toContain('Choose a photo to save it.')
    await chooseFile(box)
    expect(box.find('.box-saved').exists()).toBe(false)
  })

  it('removing a photo takes back its Saved note', async () => {
    api.post.mockResolvedValue({ data: { ref: 'DR-1', url: urlOf('new'), credit: 'Photo: MedGuard', uploadedAt: '2026-11-05T09:00:00.000Z' } })
    api.del.mockResolvedValue({ success: true })
    const w = await open()
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await chooseFile(box)
    await box.find('.save').trigger('click')
    await flushPromises()
    await box.find('.remove').trigger('click')
    await box.find('.confirm-remove').trigger('click')
    await flushPromises()
    expect(box.find('.box-saved').exists()).toBe(false)
  })

  it('a box with no photo says so, and one with a photo does not', async () => {
    const w = await open({ photos: [photo()] })
    await pick(w)
    expect(boxOf(w, ODD_REF).find('.box-empty').text()).toBe('No photo yet')
    expect(boxOf(w, 'DR-1').find('.box-empty').exists()).toBe(false)
  })

  it('counts how many of the brand\'s boxes have a photo', async () => {
    const w = await open({ photos: [photo(), photo({ ref: 'ELSEWHERE' })] })
    await pick(w)
    expect(w.find('.boxes-count').text()).toBe('1 of 3 with a photo')
  })

  // Unread is not none: "No photo yet" on every box would invite a photo that is already live.
  it('a box does not say it has no photo when the list could not be read', async () => {
    answers()
    const plain = api.get.getMockImplementation()
    api.get.mockImplementation(async (path) => {
      if (path === '/api/admin/photos') throw Object.assign(new Error('down'), { kind: 'failed' })
      return plain(path)
    })
    const w = mount(Host, { global })
    await flushPromises()
    await pick(w)
    expect(boxOf(w, ODD_REF).find('.box-empty').text()).toBe('Not known: the photo list could not be read')
    expect(w.text()).not.toContain('No photo yet')
  })

  it('a brand with no box has no count', async () => {
    const w = await open({ product: { ...biogesic, registrations: [{ ref: '200977', kind: 'rxnorm', presentation: null }] } })
    await pick(w)
    expect(w.find('.boxes-count').exists()).toBe(false)
  })

  it('pressing Remove again takes the question back', async () => {
    const w = await open({ photos: [photo()] })
    await pick(w)
    const box = boxOf(w, 'DR-1')
    await box.find('.remove').trigger('click')
    expect(box.find('.confirm-remove').exists()).toBe(true)
    await box.find('.remove').trigger('click')
    expect(box.find('.confirm-remove').exists()).toBe(false)
    expect(api.del).not.toHaveBeenCalled()
  })

  it('the newest pick wins', async () => {
    let answerFirst
    api.get.mockImplementation((path) => {
      if (path === '/api/public/products/1') return new Promise((resolve) => { answerFirst = resolve })
      if (path === '/api/public/products/2') return Promise.resolve({ data: { ...biogesic, brand: 'Tempra' } })
      return Promise.resolve({ data: [] })
    })
    const w = mount(Host, { global })
    await flushPromises()
    await pick(w, 'product:1')
    await pick(w, 'product:2')
    answerFirst({ data: { ...biogesic, brand: 'Old' } })
    await flushPromises()
    expect(w.find('.picked-brand').text()).toBe('Tempra')
  })
})

// Sent by a professional with a checked licence, and waiting for the administrator.
const sent = (over = {}) => ({
  submissionId: 7, ref: 'DR-1', brand: 'Biogesic', productId: 5, presentation: '500 mg Tablet',
  submittedAt: '2026-11-12T08:00:00.000Z', fullName: 'Ana Reyes', profession: 'nurse', licenceNo: '0123456', ...over,
})
const waitingRow = (w, ref = 'DR-1') => w.findAll('.waiting-row').find((r) => r.find('.box-head .data-token').text() === ref)
const refusal = (status, message, kind = 'ambiguous') => Object.assign(new Error(message), { status, kind })
const approved = { data: { ref: 'DR-1', url: urlOf('contributed'), credit: 'Photo: MedGuard contributor', uploadedAt: '2026-11-14T09:00:00.000Z' } }
const reads = (path) => api.get.mock.calls.filter(([p]) => p === path).length

describe('Waiting for review', () => {
  it('each waiting photo shows its box, its number and who sent it', async () => {
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1', brand: null, productId: null, presentation: null, fullName: null, profession: null, licenceNo: null })] })
    expect(w.find('.waiting-section h2').text()).toContain('Waiting for review')
    expect(w.find('.waiting-count').text()).toBe('2')
    const first = waitingRow(w)
    expect(first.find('.box-head').text()).toBe('Biogesic 500 mg Tablet DR-1')
    expect(first.find('.box-head a[href="/brands/5"]').exists()).toBe(true)
    expect(first.find('.box-head .data-token').text()).toBe('DR-1')
    expect(first.text()).toContain('Ana Reyes, nurse')
    expect(first.text()).toContain('0123456')
    expect(first.text()).toContain('12 Nov 2026')
    // A registration that has left the register, from a sender whose details are not on file.
    const second = waitingRow(w, 'SIN1')
    expect(second.text()).toContain('No longer on the register')
    expect(second.text()).toContain('SIN1')
    expect(second.text()).toContain('No name given')
    expect(second.text()).toContain('Not given')
  })

  it('says what to check, under the heading', async () => {
    const w = await open({ waiting: [sent()] })
    expect(w.find('.waiting-note').text()).toBe("Check the number on the box matches, and that no patient's details, prices or faces show.")
  })

  it('says so when nothing waits, and keeps the rest of the page', async () => {
    const w = await open()
    expect(w.find('.waiting-section').text()).toContain('Nothing waiting.')
    expect(w.find('.waiting-note').exists()).toBe(false)
    expect(w.find('.waiting-count').text()).toBe('0')
    expect(w.text()).toContain('Photos so far')
  })

  it("loads each photo from the administrator's route, as a JPEG data URL, one request each", async () => {
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })], image: 'QUJD' })
    expect(api.get).toHaveBeenCalledWith('/api/admin/photo-submissions/7/image')
    expect(api.get).toHaveBeenCalledWith('/api/admin/photo-submissions/8/image')
    expect(api.get.mock.calls.filter(([path]) => path.endsWith('/image'))).toHaveLength(2)
    const img = waitingRow(w).find('img')
    expect(img.attributes('src')).toBe('data:image/jpeg;base64,QUJD')
    expect(img.attributes('alt')).toBe('Photo of Biogesic, 500 mg Tablet, waiting for review')
  })

  // At 160px a number or a label on the box cannot be read, and reading them is the review.
  // The button's name replaces the image's alt text, so it says which box the photo is of.
  it('a waiting photo can be shown larger, and smaller again', async () => {
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1', brand: null, productId: null, presentation: null })] })
    const zoom = (ref) => waitingRow(w, ref).find('button.waiting-zoom')
    const larger = (ref) => waitingRow(w, ref).classes().includes('is-large')
    expect(zoom('DR-1').attributes('type')).toBe('button')
    expect(zoom('DR-1').find('img').exists()).toBe(true)
    expect([zoom('DR-1').attributes('aria-label'), zoom('DR-1').attributes('aria-expanded')]).toEqual(['Show the photo of Biogesic, 500 mg Tablet larger', 'false'])
    await zoom('DR-1').trigger('click')
    expect([zoom('DR-1').attributes('aria-label'), zoom('DR-1').attributes('aria-expanded'), larger('DR-1')]).toEqual(['Show the photo of Biogesic, 500 mg Tablet smaller', 'true', true])
    // The other photo is its own row's business, so the two can be compared; a box that has left the register is named by its number, as its alt text is.
    expect([zoom('SIN1').attributes('aria-label'), zoom('SIN1').attributes('aria-expanded'), larger('SIN1')]).toEqual(['Show the photo of SIN1 larger', 'false', false])
    expect(zoom('SIN1').find('img').attributes('alt')).toBe('Photo of SIN1, waiting for review')
    await zoom('SIN1').trigger('click')
    expect([larger('DR-1'), larger('SIN1')]).toEqual([true, true])
    await zoom('DR-1').trigger('click')
    expect([zoom('DR-1').attributes('aria-label'), zoom('DR-1').attributes('aria-expanded'), larger('DR-1'), larger('SIN1')]).toEqual(['Show the photo of Biogesic, 500 mg Tablet larger', 'false', false, true])
    // Looking does not decide anything.
    expect(api.post).not.toHaveBeenCalled()
  })

  it('a row that leaves the list takes its enlargement with it, and one that stays keeps it', async () => {
    const w = await open({ waiting: [sent()] })
    const readAgain = async () => {
      shown.value = false
      await nextTick()
      shown.value = true
      await flushPromises()
    }
    await waitingRow(w).find('.waiting-zoom').trigger('click')
    await readAgain()
    expect(waitingRow(w).classes()).toContain('is-large')
    answers({ waiting: [] })
    await readAgain()
    expect(w.findAll('.waiting-row')).toHaveLength(0)
    answers({ waiting: [sent()] })
    await readAgain()
    expect(waitingRow(w).classes()).not.toContain('is-large')
    expect(waitingRow(w).find('.waiting-zoom').attributes('aria-expanded')).toBe('false')
  })

  // A photo still on its way can be rejected unseen; its answer then arrives for a row that is gone.
  it('a photo that fails to arrive after its row has gone is dropped without a fuss', async () => {
    let arrive
    api.post.mockResolvedValue({ success: true })
    answers({ waiting: [sent()] })
    const normal = api.get.getMockImplementation()
    api.get.mockImplementation((path) => (path.endsWith('/image') ? new Promise((_, reject) => { arrive = reject }) : normal(path)))
    const w = mount(Host, { global })
    await flushPromises()
    await waitingRow(w).find('.reject').trigger('click')
    await waitingRow(w).find('.confirm-reject').trigger('click')
    await flushPromises()
    expect(w.findAll('.waiting-row')).toHaveLength(0)
    arrive(Object.assign(new Error('down'), { kind: 'failed' }))
    await flushPromises()
    expect(w.findAll('.waiting-row')).toHaveLength(0)
  })

  it('a photo that cannot be read says so beside its row, cannot be approved blind, and can still be rejected', async () => {
    const w = await open({ waiting: [sent()], image: null })
    const row = waitingRow(w)
    expect(row.find('.waiting-zoom').exists()).toBe(false)
    expect(row.find('img').exists()).toBe(false)
    expect(row.find('.box-empty').text()).toBe('This photo could not be read.')
    expect(row.find('.approve').attributes('disabled')).toBeDefined()
    expect(row.find('.reject').attributes('disabled')).toBeUndefined()
  })

  // Bytes that download but do not decode leave an image the browser cannot show: Approve stays off
  // until the image has loaded, so it is off here too.
  it('a photo that arrives but cannot be shown is treated as unread: no enlarging, no approving, still rejectable', async () => {
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })] })
    await waitingRow(w).find('.waiting-zoom').trigger('click')
    expect(waitingRow(w).classes()).toContain('is-large')
    await waitingRow(w).find('img').trigger('error')
    const row = waitingRow(w)
    expect(row.find('.waiting-zoom').exists()).toBe(false)
    expect(row.find('img').exists()).toBe(false)
    expect(row.find('.box-empty').text()).toBe('This photo could not be read.')
    expect(row.find('.approve').attributes('disabled')).toBeDefined()
    expect(row.find('.reject').attributes('disabled')).toBeUndefined()
    expect(row.classes()).not.toContain('is-large')
    // Only that row: the other photo still shows and can be approved.
    expect(waitingRow(w, 'SIN1').find('img').exists()).toBe(true)
    expect(waitingRow(w, 'SIN1').find('.approve').attributes('disabled')).toBeUndefined()
    expect(api.post).not.toHaveBeenCalled()
  })

  it('counts them for the admin panel', async () => {
    api.post.mockResolvedValue(approved)
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })] })
    expect(auth.pendingPhotos).toBe(2)
    await waitingRow(w).find('.approve').trigger('click')
    await flushPromises()
    expect(auth.pendingPhotos).toBe(1)
  })

  it('approving moves it to the photos so far, in one press', async () => {
    api.post.mockResolvedValue(approved)
    const w = await open({ waiting: [sent()], photos: [photo({ ref: 'DR-1', url: urlOf('old') }), photo({ ref: 'DR-2', url: urlOf('two') })] })
    await waitingRow(w).find('.approve').trigger('click')
    await flushPromises()
    // Nothing to send but the decision: an empty object, since the API refuses a JSON post with no body.
    expect(api.post).toHaveBeenCalledWith('/api/admin/photo-submissions/7/approve', {})
    expect(api.post).toHaveBeenCalledOnce()
    expect(w.findAll('.waiting-row')).toHaveLength(0)
    expect(w.find('.waiting-section').text()).toContain('Nothing waiting.')
    // It took the old photo's place, with its brand, and is credited as the API credited it.
    expect(w.find('.photos-count').text()).toBe('2')
    const row = w.find('.photo-row')
    expect(row.find('img').attributes('src')).toBe(urlOf('contributed'))
    expect(row.text()).toContain('Biogesic')
    expect(row.text()).toContain('Photo: MedGuard contributor')
    expect(row.find('a[href="/brands/5"]').exists()).toBe(true)
  })

  it('rejecting asks for an optional reason, then removes it', async () => {
    api.post.mockResolvedValue({ success: true })
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })], photos: [photo({ ref: 'DR-9' })] })
    const row = waitingRow(w)
    expect(row.find('.confirm-reject').exists()).toBe(false)
    await row.find('.reject').trigger('click')
    expect(api.post).not.toHaveBeenCalled()
    expect(row.find('.confirm-reject').exists()).toBe(true)
    expect(row.find('.reject-reason').attributes('maxlength')).toBe('200')
    await row.find('.reject-reason').setValue('  A label shows  ')
    await row.find('.confirm-reject').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/photo-submissions/7/reject', { reason: 'A label shows' })
    expect(w.findAll('.waiting-row')).toHaveLength(1)
    expect(waitingRow(w, 'DR-1')).toBeUndefined()
    // A rejected photo is deleted, never published: the photos so far are as they were.
    expect(w.find('.photos-count').text()).toBe('1')
    expect(w.find('.waiting-count').text()).toBe('1')
  })

  it('a rejection with no reason sends an empty object', async () => {
    api.post.mockResolvedValue({ success: true })
    const w = await open({ waiting: [sent()] })
    await waitingRow(w).find('.reject').trigger('click')
    await waitingRow(w).find('.reject-reason').setValue('   ')
    await waitingRow(w).find('.confirm-reject').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/photo-submissions/7/reject', {})
    expect(w.findAll('.waiting-row')).toHaveLength(0)
  })

  it('pressing Reject on another photo moves the question to it, with a clean box', async () => {
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })] })
    await waitingRow(w).find('.reject').trigger('click')
    await waitingRow(w).find('.reject-reason').setValue('Blurred')
    await waitingRow(w, 'SIN1').find('.reject').trigger('click')
    expect(waitingRow(w).find('.confirm-reject').exists()).toBe(false)
    expect(waitingRow(w, 'SIN1').find('.reject-reason').element.value).toBe('')
  })

  it("a refused decision reads the list again and shows the API's words", async () => {
    api.post.mockRejectedValue(refusal(409, 'This photo has already been reviewed.'))
    const w = await open({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })] })
    expect(reads('/api/admin/photo-submissions')).toBe(1)
    // Another tab decided it first, so the list now holds only the other one.
    answers({ waiting: [sent({ submissionId: 8, ref: 'SIN1' })] })
    await waitingRow(w).find('.approve').trigger('click')
    await flushPromises()
    expect(w.find('.waiting-error').text()).toBe('This photo has already been reviewed.')
    expect(reads('/api/admin/photo-submissions')).toBe(2)
    expect(w.findAll('.waiting-row')).toHaveLength(1)
    expect(waitingRow(w, 'DR-1')).toBeUndefined()
    expect(auth.pendingPhotos).toBe(1)
    expect(w.find('.photos-count').text()).toBe('0')
  })

  it("a photo that could not be deleted is still waiting, and the API's words say why", async () => {
    api.post.mockRejectedValue(refusal(502, 'The photo could not be deleted. Try again.', 'failed'))
    const w = await open({ waiting: [sent()] })
    await waitingRow(w).find('.reject').trigger('click')
    await waitingRow(w).find('.confirm-reject').trigger('click')
    await flushPromises()
    expect(w.find('.waiting-error').text()).toBe('The photo could not be deleted. Try again.')
    expect(waitingRow(w)).toBeDefined()
    expect(reads('/api/admin/photo-submissions')).toBe(2)
  })

  it('a waiting list that could not be read says so, and is never an empty one', async () => {
    api.get.mockImplementation(async (path) => {
      if (path === '/api/admin/photo-submissions') throw Object.assign(new Error('down'), { kind: 'failed' })
      return { data: [] }
    })
    const w = mount(Host, { global })
    await flushPromises()
    const section = w.find('.waiting-section')
    expect(section.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(section.text()).not.toContain('Nothing waiting')
    expect(section.find('.waiting-count').exists()).toBe(false)
    // The rest of the page does not wait for it.
    expect(w.text()).toContain('No photos yet.')
    answers({ waiting: [sent()] })
    await section.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(waitingRow(w)).toBeDefined()
  })

  it('says what is loading while the first read is out', async () => {
    api.get.mockReturnValue(new Promise(() => {}))
    const w = mount(Host, { global })
    await flushPromises()
    expect(w.find('.waiting-section').text()).toContain('Loading the waiting photos…')
    expect(w.find('.waiting-section').text()).not.toContain('Nothing waiting')
  })

  // The admin pages are kept alive, so a photo sent since, or decided in another tab, shows on the way back.
  it('the lists are read again when the page comes back', async () => {
    const w = await open({ waiting: [sent()], photos: [photo()] })
    expect([reads('/api/admin/photos'), reads('/api/admin/photo-submissions')]).toEqual([1, 1])
    answers({ waiting: [sent(), sent({ submissionId: 8, ref: 'SIN1' })], photos: [photo(), photo({ ref: 'DR-2' })] })
    shown.value = false
    await nextTick()
    shown.value = true
    await flushPromises()
    expect([reads('/api/admin/photos'), reads('/api/admin/photo-submissions')]).toEqual([2, 2])
    expect(w.findAll('.waiting-row')).toHaveLength(2)
    expect(w.find('.photos-count').text()).toBe('2')
  })

  // A re-read must not blank the page: the sheet of photos stays while the new list is on its way.
  it('a re-read keeps what is on screen until the new lists land', async () => {
    const w = await open({ waiting: [sent()], photos: [photo()] })
    api.get.mockImplementation(() => new Promise(() => {}))
    shown.value = false
    await nextTick()
    shown.value = true
    await flushPromises()
    expect(w.findAll('.waiting-row')).toHaveLength(1)
    expect(w.findAll('.photo-row')).toHaveLength(1)
    expect(w.text()).not.toContain('Loading')
  })
})
