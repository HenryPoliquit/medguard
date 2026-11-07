import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() } }))

import { api } from '@/util/api'
import AdminDomainsView from './AdminDomainsView.vue'

enableAutoUnmount(afterEach)

// docs/audit/2026-11-06-email-domains-spec.md: a draft first, Publish and Unpublish behind a dialog,
// Delete separate, grouped Published, Drafts, Unpublished (the owner's layout A).
const global = {
  stubs: {
    'v-icon': true,
    'v-dialog': { props: ['modelValue'], template: '<div v-if="modelValue" class="dialog"><slot /></div>' },
  },
}
const at = '2026-11-04T08:00:00.000Z'
const row = (over) => ({
  id: 7, domain: 'pgh.gov.ph', institution: 'Philippine General Hospital', note: null, status: 'published',
  changed_by: 'uid', changed_at: at, created_at: at, accounts: 5, through_domain: 3, ...over,
})
const ALL = [
  row({}),
  row({ id: 8, domain: 'northgen.ph', institution: 'Northern General', status: 'draft', accounts: 2, through_domain: 0, changed_at: null }),
  row({ id: 9, domain: 'eastclinic.ph', institution: 'East Clinic', status: 'unpublished', accounts: 0, through_domain: 0 }),
]
const down = () => Object.assign(new Error('down'), { status: 503, kind: 'failed' })
const refusedWith = (message, status = 409, fields) => Object.assign(new Error(message), { status, kind: status === 409 ? 'ambiguous' : 'invalid', fields })

function serve(list = ALL) {
  api.get.mockImplementation(async () => ({ data: JSON.parse(JSON.stringify(list)) }))
}
async function open(list = ALL) {
  serve(list)
  const w = mount(AdminDomainsView, { global })
  await flushPromises()
  return w
}
const rowOf = (w, domain) => w.findAll('.domain-row').find((r) => r.find('.data-token').text() === domain)
const buttons = (r) => r.findAll('button').map((b) => b.text())
const press = async (r, label) => { await r.findAll('button').find((b) => b.text() === label).trigger('click'); await flushPromises() }

beforeEach(() => { vi.clearAllMocks() })

describe('Work-email domains page', () => {
  it('is headed as the page it is', async () => {
    const w = await open()
    expect(w.find('h1').text()).toBe('Work-email domains')
    expect(w.text()).toContain('A verified email on a published domain gets professional access without a licence check.')
    expect(w.findAll('.btn-primary').map((b) => b.text())).toEqual(['Add a domain'])
  })

  it('groups the domains: Published, then Drafts, then Unpublished, an empty group left out', async () => {
    const w = await open()
    expect(w.findAll('section.domain-group h2').map((h) => h.text())).toEqual(['Published 1', 'Drafts 1', 'Unpublished 1'])
    const draftsOnly = await open([ALL[1]])
    expect(draftsOnly.text()).toContain('Nothing is published.')
    expect(draftsOnly.findAll('section.domain-group h2').map((h) => h.text())).toEqual(['Published 0', 'Drafts 1'])
  })

  it('gives each state only its own buttons', async () => {
    const w = await open()
    expect(buttons(rowOf(w, 'pgh.gov.ph'))).toEqual(['Unpublish'])
    expect(buttons(rowOf(w, 'northgen.ph'))).toEqual(['Edit', 'Delete', 'Publish'])
    expect(buttons(rowOf(w, 'eastclinic.ph'))).toEqual(['Edit', 'Delete', 'Publish'])
  })

  it('says what each row means, in words', async () => {
    const w = await open([...ALL, row({ id: 10, domain: 'one.ph', accounts: 1, through_domain: 1 }), row({ id: 11, domain: 'solo.ph', status: 'draft', accounts: 1 })])
    expect(rowOf(w, 'pgh.gov.ph').text()).toContain('3 people have access through it')
    expect(rowOf(w, 'one.ph').text()).toContain('1 person has access through it')
    expect(rowOf(w, 'northgen.ph').text()).toContain('2 accounts have an email on it')
    expect(rowOf(w, 'solo.ph').text()).toContain('1 account has an email on it')
    expect(rowOf(w, 'eastclinic.ph').text()).toContain('Unpublished 4 Nov 2026')
  })

  it('adds a domain as a draft', async () => {
    const w = await open()
    api.post.mockResolvedValue({ data: row({ id: 12, domain: 'new.ph', status: 'draft' }) })
    await w.find('.add-domain').trigger('click')
    await w.find('#domain-name').setValue('new.ph')
    await w.find('#domain-institution').setValue('New Hospital')
    await w.find('#domain-note').setValue('Asked 6 Nov')
    await w.find('form.domain-form').trigger('submit')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/domains', { domain: 'new.ph', institution: 'New Hospital', note: 'Asked 6 Nov' })
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(w.find('form.domain-form').exists()).toBe(false)
  })

  // The server has the last word (owner, 2026-11-03): its reason reads beneath the field it names.
  it("shows the server's reason beneath the field, and keeps what was typed", async () => {
    const w = await open()
    const words = 'This is a public mail domain, so it can never give access.'
    api.post.mockRejectedValue(refusedWith(words, 400, { domain: words }))
    await w.find('.add-domain').trigger('click')
    await w.find('#domain-name').setValue('gmail.com')
    await w.find('form.domain-form').trigger('submit')
    await flushPromises()
    expect(w.find('.field-error').text()).toBe(words)
    expect(w.find('#domain-name').element.value).toBe('gmail.com')
    expect(w.find('#domain-name').attributes('aria-invalid')).toBe('true')
  })

  it('edits a draft', async () => {
    const w = await open()
    api.put.mockResolvedValue({ data: ALL[1] })
    await press(rowOf(w, 'northgen.ph'), 'Edit')
    expect(w.find('#domain-name').element.value).toBe('northgen.ph')
    expect(w.find('#domain-institution').element.value).toBe('Northern General')
    await w.find('#domain-institution').setValue('Northern General Hospital')
    await w.find('form.domain-form').trigger('submit')
    await flushPromises()
    expect(api.put).toHaveBeenCalledWith('/api/admin/domains/8', { domain: 'northgen.ph', institution: 'Northern General Hospital', note: null })
  })

  it('opens a dialog before publishing, and Cancel changes nothing', async () => {
    const w = await open()
    api.post.mockResolvedValue({ data: row({ id: 8, domain: 'northgen.ph' }) })
    await press(rowOf(w, 'northgen.ph'), 'Publish')
    expect(api.post).not.toHaveBeenCalled()
    expect(w.find('.dialog .confirm-title').text()).toBe('Publish northgen.ph?')
    expect(w.find('.dialog').text()).toContain('becomes a professional on their next visit')
    expect(w.find('.dialog').text()).toContain('2 accounts have an email on it now.')
    await w.findAll('.dialog button').find((b) => b.text() === 'Cancel').trigger('click')
    expect(w.find('.dialog').exists()).toBe(false)
    expect(api.post).not.toHaveBeenCalled()

    await press(rowOf(w, 'northgen.ph'), 'Publish')
    const reads = api.get.mock.calls.length
    await w.find('.dialog .confirm-action').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/domains/8/publish', {})
    expect(api.get.mock.calls.length).toBe(reads + 1)
    expect(w.find('.dialog').exists()).toBe(false)
  })

  it('the unpublish dialog says how many people lose access, read when it opens', async () => {
    const w = await open()
    const reads = api.get.mock.calls.length
    await press(rowOf(w, 'pgh.gov.ph'), 'Unpublish')
    expect(api.get.mock.calls.length).toBe(reads + 1)
    expect(w.find('.dialog .confirm-title').text()).toBe('Unpublish pgh.gov.ph?')
    expect(w.find('.dialog').text()).toContain('3 people got access only through pgh.gov.ph and lose it on their next visit.')
    expect(w.find('.dialog').text()).toContain('Anyone you approved through an application keeps their access.')
    api.post.mockResolvedValue({ data: row({ status: 'unpublished' }) })
    await w.find('.dialog .confirm-action').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/domains/7/unpublish', {})
  })

  it('the delete dialog deletes', async () => {
    const w = await open()
    api.del.mockResolvedValue({ success: true })
    await press(rowOf(w, 'eastclinic.ph'), 'Delete')
    expect(w.find('.dialog .confirm-title').text()).toBe('Delete eastclinic.ph?')
    expect(w.find('.dialog').text()).toContain('It goes for good. It is not live, so no account changes.')
    expect(w.find('.dialog .confirm-action').classes()).toContain('btn-danger')
    await w.find('.dialog .confirm-action').trigger('click')
    await flushPromises()
    expect(api.del).toHaveBeenCalledWith('/api/admin/domains/9')
  })

  it('a count that could not be read is said so, and the action still works', async () => {
    const w = await open()
    api.get.mockRejectedValue(down())
    await press(rowOf(w, 'pgh.gov.ph'), 'Unpublish')
    expect(w.find('.dialog').text()).toContain('MedGuard could not count the accounts just now.')
    expect(w.find('.dialog').text()).not.toContain('3 people')
    expect(w.find('.dialog .confirm-action').attributes('disabled')).toBeUndefined()
  })

  it('a refused action shows its words in the dialog and reads the list again', async () => {
    const w = await open()
    api.post.mockRejectedValue(refusedWith('It is already published.'))
    await press(rowOf(w, 'northgen.ph'), 'Publish')
    const reads = api.get.mock.calls.length
    await w.find('.dialog .confirm-action').trigger('click')
    await flushPromises()
    expect(w.find('.dialog .error-strip').text()).toBe('It is already published.')
    expect(api.get.mock.calls.length).toBe(reads + 1)
  })

  // "Nothing is published." would be false when the domains could not be read.
  it('a list that could not be read is a failure, never Nothing is published', async () => {
    api.get.mockRejectedValueOnce(down())
    const w = mount(AdminDomainsView, { global })
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.text()).not.toContain('Nothing is published.')
    serve()
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(w.findAll('.domain-row')).toHaveLength(3)
  })
})
