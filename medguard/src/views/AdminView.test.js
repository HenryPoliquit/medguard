import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const { auth } = vi.hoisted(() => ({ auth: { isAdmin: true, pendingApplications: 0 } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

import { api } from '@/util/api'
import AdminView from './AdminView.vue'

const at = '2026-10-27T08:00:00.000Z'
const row = (over) => ({
  user_id: 1, email: 'ana@gmail.com', full_name: 'Ana Reyes', licence_no: '0123456', profession: 'nurse',
  institution: 'PGH', status: 'pending', created_at: at, decided_by: null, decided_at: null, decision_reason: null, ...over,
})
const DATA = {
  pending: [row({}), row({ user_id: 2, email: 'ben@gmail.com', full_name: 'Ben Cruz', profession: 'doctor', licence_no: '0654321' })],
  approved: [row({ user_id: 3, email: 'cy@gmail.com', full_name: 'Cy Lim', profession: 'pharmacist', status: 'approved', decided_at: at })],
  rejected: [],
  counts: { pending: 2 },
}
const DOMAINS = [{ domain: 'pgh.gov.ph', institution: 'Philippine General Hospital', note: null, created_at: at }]

async function open(data = DATA) {
  api.get.mockImplementation((path) => Promise.resolve(path === '/api/admin/domains'
    ? { data: DOMAINS } : { data: JSON.parse(JSON.stringify(data)) }))
  const w = mount(AdminView, { global: { stubs: { 'v-icon': true } } })
  await flushPromises()
  return w
}

beforeEach(() => { vi.clearAllMocks(); auth.pendingApplications = 0 })

describe('Admin page', () => {
  it('lists each waiting application with what is needed to check it', async () => {
    const w = await open()
    const first = w.findAll('.app-row.is-pending')[0]
    for (const s of ['Ana Reyes', 'Nurse', '0123456', 'ana@gmail.com', 'PGH']) expect(first.text()).toContain(s)
    expect(w.text()).toContain('2 waiting')
    const prc = first.find('a.prc-link')
    expect(prc.attributes('href')).toBe('https://verification.prc.gov.ph/')
    expect(prc.attributes('target')).toBe('_blank')
    expect(prc.attributes('rel')).toBe('noopener')
  })

  it('approves an application, moving it to the approved list and updating the count', async () => {
    api.post.mockResolvedValue({ data: row({ status: 'approved', decided_at: at }) })
    const w = await open()
    await w.findAll('.app-row.is-pending')[0].find('.approve').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/1/approve', {})
    expect(w.findAll('.app-row.is-pending')).toHaveLength(1)
    expect(w.findAll('.app-row.is-approved').map((r) => r.text()).join(' ')).toContain('Ana Reyes')
    expect(w.text()).toContain('1 waiting')
    expect(auth.pendingApplications).toBe(1)
  })

  it('rejects with the reason typed, which the applicant will see', async () => {
    api.post.mockResolvedValue({ data: row({ status: 'rejected', decision_reason: 'Not on the PRC register' }) })
    const w = await open()
    const first = w.findAll('.app-row.is-pending')[0]
    await first.find('.reject').trigger('click')
    await first.find('.reason-input').setValue('Not on the PRC register')
    await first.find('.confirm-reject').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/1/reject', { reason: 'Not on the PRC register' })
    expect(w.findAll('.app-row.is-pending')).toHaveLength(1)
  })

  it('revokes an approved professional', async () => {
    api.post.mockResolvedValue({ data: row({ user_id: 3, status: 'rejected' }) })
    const w = await open()
    const approved = w.find('.app-row.is-approved')
    await approved.find('.revoke').trigger('click')
    await approved.find('.confirm-revoke').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/3/revoke', { reason: undefined })
    expect(w.findAll('.app-row.is-approved')).toHaveLength(0)
  })

  // Final review, 2026-10-27: someone refused or revoked who applies again must not look new.
  it('shows a waiting application that was decided before, with the earlier reason', async () => {
    const again = row({ user_id: 7, decided_at: at, decided_by: 'uid', decision_reason: 'Licence suspended by PRC' })
    const w = await open({ ...DATA, pending: [again] })
    const text = w.find('.app-row.is-pending').text()
    expect(text).toContain('Applied again after not being approved on')
    expect(text).toContain('Licence suspended by PRC')
  })

  it('says nothing of an earlier decision for a first application', async () => {
    const w = await open()
    expect(w.find('.app-row.is-pending').text()).not.toContain('Applied again')
  })

  // A mistaken rejection is undone here, without the person having to apply again.
  it('approves someone on the not-approved list', async () => {
    api.post.mockResolvedValue({ data: row({ user_id: 9, full_name: 'Di Tan', status: 'approved', decided_at: at }) })
    const w = await open({ ...DATA, rejected: [row({ user_id: 9, full_name: 'Di Tan', status: 'rejected', decision_reason: 'Typo' })] })
    await w.find('.app-row.is-rejected .approve').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/9/approve', {})
    expect(w.findAll('.app-row.is-rejected')).toHaveLength(0)
    expect(w.findAll('.app-row.is-approved').map((r) => r.text()).join(' ')).toContain('Di Tan')
  })

  it('shows a reason with markup as text', async () => {
    const w = await open({ ...DATA, rejected: [row({ user_id: 9, status: 'rejected', decision_reason: '<b>x</b>' })] })
    expect(w.find('.app-row.is-rejected').text()).toContain('<b>x</b>')
    expect(w.find('.app-row.is-rejected b').exists()).toBe(false)
  })

  it('shows the work-email domains, with no way to change them here', async () => {
    const w = await open()
    expect(w.find('.domain-list').text()).toContain('pgh.gov.ph')
    expect(w.find('.domain-list').text()).toContain('Philippine General Hospital')
    expect(w.find('.domain-list button').exists()).toBe(false)
    expect(w.find('.domain-list input').exists()).toBe(false)
  })

  // "Nothing waiting" would be false when the applications could not be read.
  it('says a failed load failed, shows no empty lists, and Try again asks again', async () => {
    api.get.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 503, kind: 'failed' }))
    const w = mount(AdminView, { global: { stubs: { 'v-icon': true } } })
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.text()).not.toContain('Nothing waiting')
    api.get.mockReset()
    api.get.mockImplementation(async (path) => ({ data: path.endsWith('applications') ? { pending: [], approved: [], rejected: [] } : [] }))
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(w.text()).toContain('Nothing waiting')
  })

  it('says a decision failed in the words every page uses', async () => {
    const w = await open()
    api.post.mockRejectedValueOnce(Object.assign(new Error('Internal Server Error'), { status: 500, kind: 'failed' }))
    await w.findAll('.app-row.is-pending')[0].find('.approve').trigger('click')
    await flushPromises()
    expect(w.find('.error-strip').text()).toBe('MedGuard could not reach its data.')
    expect(w.findAll('.app-row.is-pending')).toHaveLength(2)
  })

  it('says so when nothing is waiting', async () => {
    const w = await open({ ...DATA, pending: [], counts: { pending: 0 } })
    expect(w.text()).toContain('Nothing waiting.')
  })

  it('speaks of professionals, not of pharmacists only', async () => {
    const w = await open()
    expect(w.find('h1').text()).not.toMatch(/pharmacist/i)
  })
})
