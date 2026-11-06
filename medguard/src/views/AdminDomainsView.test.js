import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import AdminDomainsView from './AdminDomainsView.vue'

const global = { stubs: { 'v-icon': true } }
const at = '2026-10-27T08:00:00.000Z'
const DOMAINS = [{ domain: 'pgh.gov.ph', institution: 'Philippine General Hospital', note: null, created_at: at }]
const down = () => Object.assign(new Error('down'), { status: 503, kind: 'failed' })

async function open(data = DOMAINS) {
  api.get.mockResolvedValue({ data: JSON.parse(JSON.stringify(data)) })
  const w = mount(AdminDomainsView, { global })
  await flushPromises()
  return w
}

beforeEach(() => { vi.clearAllMocks() })

describe('Work-email domains page', () => {
  it('lists the work-email domains, with no way to change them here', async () => {
    const w = await open()
    expect(api.get).toHaveBeenCalledWith('/api/admin/domains')
    expect(w.find('.domain-list').text()).toContain('pgh.gov.ph')
    expect(w.find('.domain-list').text()).toContain('Philippine General Hospital')
    expect(w.find('.domain-list button').exists()).toBe(false)
    expect(w.find('.domain-list input').exists()).toBe(false)
  })

  it('says so when there are none', async () => {
    const w = await open([])
    expect(w.find('.domain-list').text()).toBe('None.')
  })

  // "None." would be false when the domains could not be read.
  it('says a failed load failed, never None, and Try again asks again', async () => {
    api.get.mockRejectedValueOnce(down())
    const w = mount(AdminDomainsView, { global })
    await flushPromises()
    expect(w.find('.error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.text()).not.toContain('None.')
    api.get.mockResolvedValue({ data: DOMAINS })
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(w.find('.error-strip').exists()).toBe(false)
    expect(w.find('.domain-list').text()).toContain('pgh.gov.ph')
  })

  it('is headed as the page it is', async () => {
    const w = await open()
    expect(w.find('h1').text()).toBe('Work-email domains')
    expect(w.text()).toContain('They are changed from the command line, not here.')
  })
})
