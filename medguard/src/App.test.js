import { afterEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { nextTick, reactive } from 'vue'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'

const { auth, apiPost } = vi.hoisted(() => ({ auth: { current: null }, apiPost: vi.fn() }))
vi.mock('@/stores/store', () => ({ useAuthStore: () => auth.current }))
vi.mock('@/util/api', () => ({ api: { post: apiPost } }))

// A growing textarea measures itself; jsdom has nothing to measure with.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

import App from './App.vue'

const mountAs = (isPharmacist) => {
  auth.current = reactive({ isPharmacist })
  return mount(App, {
    global: {
      plugins: [createVuetify({ components })],
      stubs: { NavBar: true, AppFooter: true, TabBar: true, OfflineBanner: true, 'router-view': true },
    },
    attachTo: document.body,
  })
}

enableAutoUnmount(afterEach)

describe('Reference chat, across the site', () => {
  it('is offered to a professional, and to nobody else', () => {
    expect(mountAs(true).find('.chat-launcher').exists()).toBe(true)
    expect(mountAs(false).find('.chat-launcher').exists()).toBe(false)
  })

  // The next person to sign in at this screen must not read the last one's questions.
  it('goes with the session: signing out forgets the conversation', async () => {
    apiPost.mockResolvedValue({ data: { answer: 'Critical: A + B.', grounded: true, remaining: 4 } })
    const w = mountAs(true)
    await w.find('.chat-launcher').trigger('click')
    await flushPromises()
    await w.find('#enquiry').setValue('Warfarin and aspirin?')
    await w.find('.chat-send').trigger('click')
    await flushPromises()
    expect(w.findAll('.chat-turn')).toHaveLength(1)

    auth.current.isPharmacist = false
    await nextTick()
    expect(w.find('.chat-launcher').exists()).toBe(false)

    auth.current.isPharmacist = true
    await nextTick()
    expect(w.findAll('.chat-turn')).toHaveLength(0)
  })
})
