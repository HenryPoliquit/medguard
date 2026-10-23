import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

vi.mock('@/util/api', () => ({ api: { post: vi.fn() } }))

import { api } from '@/util/api'
import ChatView from './ChatView.vue'

// The v-btn stub declares `disabled` as a prop so it does not fall through to the
// <button>: the question box is empty here, and a disabled button ignores the click.
const stubs = {
  'v-textarea': true,
  'v-icon': true,
  'v-btn': { props: ['disabled'], template: '<button><slot /></button>' },
}

async function askWith(response) {
  if (response instanceof Error) api.post.mockRejectedValue(response)
  else api.post.mockResolvedValue(response)
  const w = mount(ChatView, { global: { stubs } })
  await w.find('button').trigger('click')
  await flushPromises()
  return w
}

describe('Ask', () => {
  it('shows the answer and how many questions are left today', async () => {
    const w = await askWith({ data: { answer: 'Critical: A + B.\n\n- Nothing else.', grounded: true, remaining: 4 } })
    expect(w.find('.answer-block').text()).toContain('Critical: A + B.')
    expect(w.text()).toContain('4 questions left today')
    expect(w.find('.warn-strip').exists()).toBe(false)
  })

  it('flags an answer with no lookup behind it as unverified, not as a failure', async () => {
    const w = await askWith({ data: { answer: 'Probably fine.', grounded: false, remaining: 3 } })
    expect(w.find('.warn-strip').text()).toMatch(/unverified/i)
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  it('shows a failure in the error strip, with the reason the API gave', async () => {
    const w = await askWith(new Error('The enquiry agent could not be reached. No lookup was performed.'))
    expect(w.find('.error-strip').text()).toMatch(/No lookup was performed/)
    expect(w.find('.answer-block').exists()).toBe(false)
  })

  it('a busy model reads as a failure', async () => {
    const busy = "The model is busy (Google's usage limit). Try again in a minute. No answer was given."
    const w = await askWith(Object.assign(new Error(busy), { status: 503 }))
    expect(w.find('.error-strip').text()).toBe(busy)
    expect(w.find('.warn-strip').exists()).toBe(false)
    expect(w.find('.answer-block').exists()).toBe(false)
  })
})
