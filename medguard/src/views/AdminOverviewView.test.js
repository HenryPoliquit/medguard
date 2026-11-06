import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { h, KeepAlive, nextTick, ref } from 'vue'

const { auth } = vi.hoisted(() => ({ auth: { isAdmin: true, pendingApplications: 0 } }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth }))
vi.mock('@/util/api', () => ({ api: { get: vi.fn() } }))

import { api } from '@/util/api'
import AdminOverviewView from './AdminOverviewView.vue'

enableAutoUnmount(afterEach)

const global = { stubs: { 'v-icon': true, RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } }
const down = () => Object.assign(new Error('down'), { status: 503, kind: 'failed' })

function serve({ waiting = 2, photos = 12, appsFail = false, photosFail = false } = {}) {
  api.get.mockImplementation(async (path) => {
    if (path === '/api/admin/applications') {
      if (appsFail) throw down()
      return { data: { pending: Array.from({ length: waiting }, (_, i) => ({ user_id: i + 1, created_at: '2026-10-01T08:00:00.000Z' })), approved: [], rejected: [] } }
    }
    if (photosFail) throw down()
    return { data: Array.from({ length: photos }, (_, i) => ({ ref: `DR-${i}` })) }
  })
}

// onActivated runs only inside KeepAlive, as the admin area mounts the page.
const shown = ref(true)
const Host = { setup: () => () => h(KeepAlive, null, [shown.value ? h(AdminOverviewView) : null]) }
async function show(opts) {
  serve(opts)
  const w = mount(Host, { global })
  await flushPromises()
  return w
}

beforeEach(() => {
  vi.clearAllMocks()
  shown.value = true
  auth.pendingApplications = 0
})

describe('admin Overview', () => {
  it('leads with the applications waiting, the count alone, and Review goes to them', async () => {
    const w = await show()
    expect(w.find('h1').text()).toBe('Admin')
    expect(w.text()).toContain('What needs you now.')
    expect(w.find('.apps-row .todo-n').text()).toBe('2')
    expect(w.find('.apps-row .todo-what').text()).toBe('applications waiting')
    // created_at is a person's first application, kept on a re-application, so no age is shown.
    expect(w.find('.apps-row').text()).not.toMatch(/ago|day|sent|applied|oldest/i)
    const primary = w.findAll('.btn-primary')
    expect(primary).toHaveLength(1)
    expect(primary[0].attributes('href')).toBe('/admin/applications')
    expect(primary[0].text()).toBe('Review')
    expect(auth.pendingApplications).toBe(2)
  })

  it('says one application in the singular', async () => {
    const w = await show({ waiting: 1 })
    expect(w.find('.apps-row .todo-what').text()).toBe('application waiting')
  })

  it('says nothing needs you when none waits, and keeps the photo row', async () => {
    const w = await show({ waiting: 0 })
    expect(w.find('.apps-row').text()).toBe('Nothing needs you right now.')
    expect(w.find('.btn-primary').exists()).toBe(false)
    expect(w.find('.photos-row .todo-n').text()).toBe('12')
  })

  // "Nothing needs you" would be false when the applications could not be read.
  it('shows unread applications as a failure, never 0, and the photo row still works', async () => {
    const w = await show({ appsFail: true })
    expect(w.find('.apps-row .error-strip').text()).toContain('MedGuard could not reach its data.')
    expect(w.find('.apps-row .todo-n').exists()).toBe(false)
    expect(w.text()).not.toContain('Nothing needs you')
    expect(w.find('.photos-row .todo-n').text()).toBe('12')
    serve()
    await w.find('.apps-row .error-strip button').trigger('click')
    await flushPromises()
    expect(w.find('.apps-row .todo-n').text()).toBe('2')
  })

  it('shows an unread photo list as a failure, and the applications row still works', async () => {
    const w = await show({ photosFail: true })
    expect(w.find('.photos-row .error-strip').exists()).toBe(true)
    expect(w.find('.photos-row .todo-n').exists()).toBe(false)
    expect(w.find('.apps-row .todo-n').text()).toBe('2')
  })

  it.each([
    [0, '0%', 'Aim: at least 20, up to 50', 'boxes with a photo'],
    [1, '2%', 'Aim: at least 20, up to 50', 'box with a photo'],
    [12, '24%', 'Aim: at least 20, up to 50', 'boxes with a photo'],
    [50, '100%', 'Aim met: 50 or more', 'boxes with a photo'],
    [60, '100%', 'Aim met: 50 or more', 'boxes with a photo'],
  ])('counts %i boxes with a photo toward the aim', async (n, width, aim, what) => {
    const w = await show({ photos: n })
    const row = w.find('.photos-row')
    expect(row.find('.todo-n').text()).toBe(String(n))
    expect(row.find('.todo-what').text()).toBe(what)
    expect(row.text()).toContain(aim)
    // The bar never says it alone: the number is in words beside it.
    expect(row.find('.todo-bar').attributes('aria-hidden')).toBe('true')
    expect(row.find('.todo-bar i').element.style.width).toBe(width)
    const add = row.find('a.btn-secondary')
    expect(add.attributes('href')).toBe('/admin/photos')
    expect(add.text()).toBe('Add photos')
  })

  // A decision on Applications, or a photo saved, shows here on the way back.
  it('reads both lists again each time it is shown', async () => {
    const w = await show()
    serve({ waiting: 1 })
    shown.value = false
    await nextTick()
    shown.value = true
    await flushPromises()
    expect(api.get).toHaveBeenCalledTimes(4)
    expect(w.find('.apps-row .todo-n').text()).toBe('1')
  })

  it('says what is loading while the first read is out', async () => {
    api.get.mockReturnValue(new Promise(() => {}))
    const w = mount(Host, { global })
    await flushPromises()
    expect(w.text()).toContain('Loading the applications…')
    expect(w.text()).toContain('Loading the photos…')
    expect(w.find('.todo-n').exists()).toBe(false)
  })
})
