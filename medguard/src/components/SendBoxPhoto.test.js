import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { post: vi.fn() } }))
vi.mock('@/util/photoFile', () => ({ prepareBoxPhoto: vi.fn() }))

import { api } from '@/util/api'
import { prepareBoxPhoto } from '@/util/photoFile'
import SendBoxPhoto from './SendBoxPhoto.vue'

enableAutoUnmount(afterEach)

const REF = 'DR-XY24987'
const box = (options) => mount(SendBoxPhoto, { props: { reference: REF, name: 'Biogesic, 500 mg Tablet' }, ...options })
const openForm = async (options) => {
  const w = box(options)
  await w.find('.send-open').trigger('click')
  return w
}
const chooseFile = async (w, name = 'box.jpg') => {
  const input = w.find('input[type="file"]')
  Object.defineProperty(input.element, 'files', { value: [new File(['photo'], name)], configurable: true })
  await input.trigger('change')
}
const send = async (w) => {
  await w.find('.send').trigger('click')
  await flushPromises()
}
const ready = async (options) => {
  const w = await openForm(options)
  await chooseFile(w)
  await w.find('input[type="checkbox"]').setValue(true)
  return w
}
const refused = (status, message, kind) => Object.assign(new Error(message), { status, kind })

beforeEach(() => {
  vi.clearAllMocks()
  prepareBoxPhoto.mockResolvedValue('YWJj')
  // jsdom has neither; a real browser's preview is checked in a browser.
  URL.createObjectURL = vi.fn(() => 'blob:chosen')
  URL.revokeObjectURL = vi.fn()
})

describe('SendBoxPhoto', () => {
  it('is closed until it is asked for, then shows the file, the hint, the tick box and Send', async () => {
    const w = box()
    expect(w.find('.send-open').text()).toBe('Add a photo of this box')
    expect(w.find('input').exists()).toBe(false)
    await w.find('.send-open').trigger('click')
    expect(w.find('.send-open').exists()).toBe(false)
    expect(w.find('input[type="file"]').attributes('accept')).toBe('image/*')
    expect(w.find('input[type="checkbox"]').exists()).toBe(true)
    expect(w.find('.send').text()).toBe('Send')
  })

  it('Send stays off until there is a file and the box is ticked', async () => {
    const w = await openForm()
    const off = () => w.find('.send').attributes('disabled') !== undefined
    expect(off()).toBe(true)
    await w.find('input[type="checkbox"]').setValue(true)
    expect(off()).toBe(true)
    await chooseFile(w)
    expect(off()).toBe(false)
    await w.find('input[type="checkbox"]').setValue(false)
    expect(off()).toBe(true)
  })

  it("asks for the sender's word, and says which number to check", async () => {
    const w = await openForm()
    expect(w.find('label.send-confirm').text()).toBe("I took this photo, it shows no patient's details, and MedGuard may show it on this site.")
    expect(w.find('.send-hint').text()).toBe('Check the number on the box is DR-XY24987.')
  })

  it('a chosen photo shows before it is sent, and the preview is let go when it changes', async () => {
    const w = await openForm()
    expect(w.find('.send-preview').exists()).toBe(false)
    await chooseFile(w)
    expect(w.find('.send-preview').attributes('src')).toBe('blob:chosen')
    expect(w.find('.send-preview').attributes('alt')).toBe('Chosen photo of Biogesic, 500 mg Tablet, not sent yet')
    await chooseFile(w, 'again.jpg')
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:chosen')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('sending posts ref, image and confirmed, then thanks the sender', async () => {
    api.post.mockResolvedValue({ success: true, data: { submissionId: 9, status: 'pending' } })
    const w = await ready()
    await send(w)
    expect(prepareBoxPhoto).toHaveBeenCalledOnce()
    expect(api.post).toHaveBeenCalledWith('/api/me/photo-submissions', { ref: REF, image: 'YWJj', confirmed: true })
    expect(w.find('.send-thanks').text()).toBe('Thanks. It will appear here once it has been reviewed.')
    // Nothing is left to send twice.
    expect(w.find('input').exists()).toBe(false)
    expect(w.find('.send-open').exists()).toBe(false)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:chosen')
  })

  it.each([
    [409, 'A photo of this box is already waiting for review.', 'ambiguous'],
    [409, 'This box already has a photo.', 'ambiguous'],
    [429, "You have sent today's limit of photos. Try again tomorrow.", 'rate-limited'],
    [502, 'The photo could not be stored. Try again.', 'failed'],
    [403, 'Sending photos needs an approved account with a PRC licence number.', 'denied'],
  ])("the API's refusal is shown in its own words: %i, %s", async (status, words, kind) => {
    api.post.mockRejectedValue(refused(status, words, kind))
    const w = await ready()
    await send(w)
    expect(w.find('.error-strip').text()).toBe(words)
    expect(w.find('.send-thanks').exists()).toBe(false)
    // The choice stays, so it can be sent again.
    expect(w.find('.send-preview').exists()).toBe(true)
    expect(w.find('.send').attributes('disabled')).toBeUndefined()
  })

  // The limiter answers the sixth send in a minute in its own raw words, which no page shows.
  it("the burst limit reads in MedGuard's words, never the limiter's", async () => {
    api.post.mockRejectedValue(refused(429, 'Rate limit exceeded, retry in 1 minute', 'rate-limited'))
    const w = await ready()
    await send(w)
    expect(w.find('.error-strip').text()).toBe('You are sending photos too quickly. Wait a minute and try again.')
    expect(w.text()).not.toContain('Rate limit')
    expect(w.find('.send-preview').exists()).toBe(true)
  })

  it('a request that never arrived says so in the words every page uses', async () => {
    api.post.mockRejectedValue(refused(undefined, 'Failed to fetch', 'offline'))
    const w = await ready()
    await send(w)
    expect(w.find('.error-strip').text()).toContain("You're offline")
  })

  it('an unreadable file says so and sends nothing', async () => {
    prepareBoxPhoto.mockRejectedValue(Object.assign(new Error('cannot decode'), { code: 'unreadable' }))
    const w = await ready()
    await send(w)
    expect(w.find('.error-strip').text()).toBe('This image could not be read. Use a JPEG or PNG.')
    expect(api.post).not.toHaveBeenCalled()
  })

  it('a file the browser cannot show is refused as soon as it is chosen', async () => {
    const w = await openForm()
    await chooseFile(w, 'box.heic')
    await w.find('.send-preview').trigger('error')
    expect(w.find('.error-strip').text()).toBe('This image could not be read. Use a JPEG or PNG.')
    expect(w.find('.send-preview').exists()).toBe(false)
    expect(w.find('.send').attributes('disabled')).toBeDefined()
  })

  it('Send is off while a photo is being sent, and says so', async () => {
    let answer
    api.post.mockImplementation(() => new Promise((resolve) => { answer = resolve }))
    const w = await ready()
    await w.find('.send').trigger('click')
    await flushPromises()
    expect(w.find('.send').text()).toBe('Sending…')
    expect(w.find('.send').attributes('disabled')).toBeDefined()
    expect(w.find('input[type="file"]').attributes('disabled')).toBeDefined()
    answer({ success: true, data: { submissionId: 9, status: 'pending' } })
    await flushPromises()
    expect(w.find('.send-thanks').exists()).toBe(true)
  })

  // Pressing the button removes it, and a form that replaces itself loses focus too: without this
  // a keyboard or screen reader user lands on the page, and the thanks, inserted full, may be unheard.
  it('opening the form puts focus on the file input', async () => {
    const w = await openForm({ attachTo: document.body })
    await flushPromises()
    expect(document.activeElement).toBe(w.find('input[type="file"]').element)
  })

  it('a sent photo puts focus on the thanks line', async () => {
    api.post.mockResolvedValue({ success: true, data: { submissionId: 9, status: 'pending' } })
    const w = await ready({ attachTo: document.body })
    await send(w)
    await flushPromises()
    const thanks = w.find('.send-thanks')
    expect(thanks.attributes('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(thanks.element)
  })

  // A brand has several boxes, and a registration number can hold spaces: an id made from it would break.
  it('two boxes on one page keep each label with its own field', async () => {
    const Two = {
      components: { SendBoxPhoto },
      template: '<div><SendBoxPhoto reference="DR-1" name="a" /><SendBoxPhoto reference="DR-XY24987 (For Export Only)" name="b" /></div>',
    }
    const w = mount(Two)
    for (const open of w.findAll('.send-open')) await open.trigger('click')
    const files = w.findAll('input[type="file"]')
    const labelled = w.findAll('label.field-label').map((l) => l.attributes('for'))
    expect(files.map((f) => f.attributes('id'))).toEqual(labelled)
    expect(new Set(labelled).size).toBe(2)
    expect(labelled.every((id) => id && !/\s/.test(id))).toBe(true)
  })
})
