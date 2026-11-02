import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, mount } from '@vue/test-utils'

vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/medicnes' }) }))
// NotFoundView imports MedicineFinder, whose API client starts Firebase, and CI has no key for it.
vi.mock('@/util/firebase', () => ({ auth: {} }))

import FailedState from './FailedState.vue'
import LoadingLine from './LoadingLine.vue'
import EmptyState from './EmptyState.vue'
import OfflineBanner from './OfflineBanner.vue'
import NotFoundView from '@/views/NotFoundView.vue'

enableAutoUnmount(afterEach)

// The shared states (docs/audit/2026-11-02-ui-redesign-spec.md, States).
describe('FailedState', () => {
  it('words the failure from its kind, says what was kept, and offers to try again', async () => {
    const w = mount(FailedState, { props: { error: { kind: 'rate-limited' }, kept: 'Your medicines are still here.' } })
    expect(w.classes()).toContain('error-strip')
    expect(w.attributes('role')).toBe('alert')
    expect(w.text()).toContain('Too many lookups from this network in the last minute.')
    expect(w.text()).toContain('Your medicines are still here.')
    const button = w.find('button')
    expect(button.text()).toBe('Try again')
    await button.trigger('click')
    expect(w.emitted('retry')).toHaveLength(1)
  })
})

describe("FailedState, with a page's own words", () => {
  it('says them instead of the shared message', () => {
    const w = mount(FailedState, { props: { error: { kind: 'failed' }, message: 'No lookup was performed.' } })
    expect(w.text()).toContain('No lookup was performed.')
    expect(w.text()).not.toContain('could not reach')
  })
})

describe('LoadingLine', () => {
  it('names what is loading, as a status', () => {
    const w = mount(LoadingLine, { props: { what: 'Paracetamol' } })
    expect(w.text()).toBe('Loading Paracetamol…')
    expect(w.attributes('role')).toBe('status')
  })
})

describe('EmptyState', () => {
  it('says what to do, with the control beside it', () => {
    const w = mount(EmptyState, { slots: { default: 'Add two or more medicines.', action: '<input id="add">' } })
    expect(w.text()).toContain('Add two or more medicines.')
    expect(w.find('#add').exists()).toBe(true)
  })
})

describe('OfflineBanner', () => {
  it('shows while the device is offline and goes when it is back', async () => {
    const w = mount(OfflineBanner)
    expect(w.text()).toBe('')
    window.dispatchEvent(new Event('offline'))
    await w.vm.$nextTick()
    expect(w.text()).toBe("You're offline. MedGuard needs a connection to look medicines up.")
    window.dispatchEvent(new Event('online'))
    await w.vm.$nextTick()
    expect(w.text()).toBe('')
  })
})

describe('NotFoundView', () => {
  it('says there is no page at the address, and offers the search', () => {
    const w = mount(NotFoundView, { global: { stubs: { MedicineFinder: { template: '<div class="finder" />' } } } })
    expect(w.find('h1').text()).toBe('There is no page at /medicnes')
    expect(w.find('.finder').exists()).toBe(true)
  })
})
