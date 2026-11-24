import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h, KeepAlive, nextTick, ref } from 'vue'

const { auth } = vi.hoisted(() => ({ auth: { isAdmin: true, pendingApplications: 0 } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }))

import { api } from '@/util/api'
import AdminView from './AdminView.vue'

enableAutoUnmount(afterEach)

const global = { stubs: { 'v-icon': true, RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } }
// The admin area keeps its pages alive, so the page is mounted as it is there.
const shown = ref(true)
const Host = { setup: () => () => h(KeepAlive, null, [shown.value ? h(AdminView) : null]) }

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

async function open(data = DATA) {
  api.get.mockImplementation(() => Promise.resolve({ data: JSON.parse(JSON.stringify(data)) }))
  const w = mount(Host, { global })
  await flushPromises()
  return w
}

beforeEach(() => { vi.clearAllMocks(); auth.pendingApplications = 0; shown.value = true })

describe('Admin page', () => {
  // The domains have a page of their own, and the admin area's panel links the box photos.
  it('holds the applications only: no domains, no box photos link', async () => {
    const w = await open()
    expect(api.get.mock.calls.map((c) => c[0])).toEqual(['/api/admin/applications'])
    expect(w.find('.domain-list').exists()).toBe(false)
    expect(w.find('a[href="/admin/photos"]').exists()).toBe(false)
  })

  it('lists each waiting application with what is needed to check it', async () => {
    const w = await open()
    const first = w.findAll('.app-row.is-pending')[0]
    for (const s of ['Ana Reyes', 'Nurse', '0123456', 'ana@gmail.com', 'PGH']) expect(first.text()).toContain(s)
    expect(w.find('.count').text()).toBe('2')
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
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/1/approve', { seen: { status: 'pending', licenceNo: '0123456', fullName: 'Ana Reyes', profession: 'nurse' } })
    expect(w.findAll('.app-row.is-pending')).toHaveLength(1)
    expect(w.findAll('.app-row.is-approved').map((r) => r.text()).join(' ')).toContain('Ana Reyes')
    expect(w.find('.count').text()).toBe('1')
    expect(auth.pendingApplications).toBe(1)
  })

  // Audit, 2026-11-24: a refused decision left the list as it was read; it is read again.
  it('reads the list again when a decision is refused because the application changed', async () => {
    api.post.mockRejectedValue(Object.assign(new Error('This application changed after the page was read.'), { status: 409, kind: 'ambiguous' }))
    const w = await open()
    const changed = { ...DATA, pending: [row({ licence_no: '9999999' }), DATA.pending[1]] }
    api.get.mockResolvedValue({ data: JSON.parse(JSON.stringify(changed)) })
    await w.findAll('.app-row.is-pending')[0].find('.approve').trigger('click')
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(w.findAll('.app-row.is-pending')[0].text()).toContain('9999999')
  })

  it('rejects with the reason typed, which the applicant will see', async () => {
    api.post.mockResolvedValue({ data: row({ status: 'rejected', decision_reason: 'Not on the PRC register' }) })
    const w = await open()
    const first = w.findAll('.app-row.is-pending')[0]
    await first.find('.reject').trigger('click')
    await first.find('.reason-input').setValue('Not on the PRC register')
    await first.find('.confirm-reject').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/1/reject', {
      reason: 'Not on the PRC register', seen: { status: 'pending', licenceNo: '0123456', fullName: 'Ana Reyes', profession: 'nurse' },
    })
    expect(w.findAll('.app-row.is-pending')).toHaveLength(1)
  })

  it('revokes an approved professional', async () => {
    api.post.mockResolvedValue({ data: row({ user_id: 3, status: 'rejected' }) })
    const w = await open()
    const approved = w.find('.app-row.is-approved')
    await approved.find('.revoke').trigger('click')
    await approved.find('.confirm-revoke').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/3/revoke', {
      reason: undefined, seen: { status: 'approved', licenceNo: '0123456', fullName: 'Cy Lim', profession: 'pharmacist' },
    })
    expect(w.findAll('.app-row.is-approved')).toHaveLength(0)
  })

  // Owner, 2026-11-14: a waiting photo stands on a checked licence, so a revoke takes them too.
  it('says in the revoke question that photos still waiting are rejected and deleted', async () => {
    const w = await open()
    const approved = w.find('.app-row.is-approved')
    expect(approved.find('.app-reason').exists()).toBe(false)
    await approved.find('.revoke').trigger('click')
    expect(approved.find('.app-reason').text()).toContain('Photos they sent that are still waiting are rejected and deleted.')
    await w.find('.app-row.is-pending .reject').trigger('click')
    expect(w.find('.app-row.is-pending .app-reason').text()).not.toContain('photo')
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
    expect(api.post).toHaveBeenCalledWith('/api/admin/applications/9/approve', { seen: { status: 'rejected', licenceNo: '0123456', fullName: 'Di Tan', profession: 'nurse' } })
    expect(w.findAll('.app-row.is-rejected')).toHaveLength(0)
    expect(w.findAll('.app-row.is-approved').map((r) => r.text()).join(' ')).toContain('Di Tan')
  })

  it('shows a reason with markup as text', async () => {
    const w = await open({ ...DATA, rejected: [row({ user_id: 9, status: 'rejected', decision_reason: '<b>x</b>' })] })
    expect(w.find('.app-row.is-rejected').text()).toContain('<b>x</b>')
    expect(w.find('.app-row.is-rejected b').exists()).toBe(false)
  })

  // Owner, 2026-11-02: each approved person was a stack of ruled rows with a button floating
  // beneath it. One table, one header, one row a person.
  it('lists the approved in one table, with its columns named once', async () => {
    const w = await open()
    const table = w.find('.is-approved').element.closest('table')
    expect([...table.querySelectorAll('th')].map((th) => th.textContent.trim()))
      .toEqual(['Name', 'PRC licence', 'Email', 'Approved', 'Action'])
    const cells = w.find('.app-row.is-approved').findAll('td').map((td) => td.text())
    expect(cells[0]).toContain('Cy Lim')
    expect(cells[0]).toContain('Pharmacist')
    expect(cells[1]).toBe('0123456')
    expect(cells[2]).toBe('cy@gmail.com')
    expect(cells[3]).toBe('27 Oct 2026')
  })

  it('says how someone approved by their work email was approved, once', async () => {
    const byDomain = row({ user_id: 5, email: 'a@pgh.gov.ph', full_name: null, licence_no: null, profession: null, status: 'approved' })
    const w = await open({ ...DATA, approved: [byDomain] })
    const cells = w.find('.app-row.is-approved').findAll('td').map((td) => td.text())
    expect(cells[0]).toBe('(no name given)')
    expect(cells[3]).toBe('By work-email domain')
    expect(w.find('.app-row.is-approved').text().match(/work-email domain/gi)).toHaveLength(1)
  })

  it('gives each row action a real button, in the size for a row', async () => {
    const w = await open()
    expect(w.find('.revoke').classes()).toEqual(expect.arrayContaining(['btn-danger-ghost', 'btn-small']))
    expect(w.find('.reject').classes()).toContain('btn-danger-ghost')
    expect(w.find('.reject').classes()).not.toContain('btn-small')
  })

  // "Nothing waiting" would be false when the applications could not be read.
  it('says a failed load failed, shows no empty lists, and Try again asks again', async () => {
    api.get.mockRejectedValueOnce(Object.assign(new Error('down'), { status: 503, kind: 'failed' }))
    const w = mount(Host, { global })
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.text()).not.toContain('Nothing waiting')
    api.get.mockReset()
    api.get.mockResolvedValue({ data: { pending: [], approved: [], rejected: [] } })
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

  // Final review, 2026-11-06: the Overview reads the list each time it is shown, so this page must
  // too, or a decision here would set the waiting count from a list that has gone stale.
  it('reads the applications again each time it is shown', async () => {
    const w = await open({ ...DATA, pending: [DATA.pending[0]] })
    expect(w.findAll('.app-row.is-pending')).toHaveLength(1)
    api.get.mockImplementation(() => Promise.resolve({ data: JSON.parse(JSON.stringify(DATA)) }))
    shown.value = false
    await nextTick()
    shown.value = true
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(w.findAll('.app-row.is-pending')).toHaveLength(2)
    expect(auth.pendingApplications).toBe(2)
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
