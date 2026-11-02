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
  it('asks with one button that says so', () => {
    const w = mount(ChatView, { global: { stubs } })
    expect(w.find('button').text()).toBe('Ask')
    expect(w.find('h1').text()).toBe('Ask a question')
  })

  it('says how many questions are left as a line of its own', async () => {
    const w = await askWith({ data: { answer: 'A.', grounded: true, remaining: 1 } })
    expect(w.find('.remaining').text()).toBe('1 question left today.')
  })

  it('words a burst limit as every page does', async () => {
    const w = await askWith(Object.assign(new Error('Rate limit exceeded'), { status: 429, kind: 'rate-limited' }))
    expect(w.find('.error-strip').text()).toContain('Too many lookups from this network in the last minute.')
  })

  // The shared words would be false here: waiting a moment does not bring back today's questions.
  it("keeps the API's words when the day's questions are spent", async () => {
    const spent = 'Daily chat limit reached (30 questions). Try again tomorrow.'
    const w = await askWith(Object.assign(new Error(spent), { status: 429, kind: 'rate-limited' }))
    expect(w.find('.error-strip').text()).toContain(spent)
    expect(w.find('.error-strip').text()).not.toContain('Too many lookups')
  })

  it('says it is offline when there is no connection', async () => {
    const w = await askWith(Object.assign(new Error('Failed to fetch'), { kind: 'offline' }))
    expect(w.find('.error-strip').text()).toContain("You're offline.")
  })

  it('asks again when Try again is pressed', async () => {
    const w = await askWith(Object.assign(new Error('The enquiry agent could not be reached. No lookup was performed.'), { status: 502, kind: 'failed' }))
    api.post.mockClear()
    api.post.mockResolvedValue({ data: { answer: 'Critical: A + B.', grounded: true, remaining: 4 } })
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(w.find('.answer-block').text()).toContain('Critical: A + B.')
    expect(w.find('.error-strip').exists()).toBe(false)
  })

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
    const w = await askWith(Object.assign(new Error('The enquiry agent could not be reached. No lookup was performed.'), { status: 502, kind: 'failed' }))
    expect(w.find('.error-strip').text()).toMatch(/No lookup was performed/)
    expect(w.find('.answer-block').exists()).toBe(false)
  })

  it('a busy model reads as a failure', async () => {
    const busy = "The model is busy (Google's usage limit). Try again in a minute. No answer was given."
    const w = await askWith(Object.assign(new Error(busy), { status: 503, kind: 'failed' }))
    expect(w.find('.error-strip').text()).toContain(busy)
    expect(w.find('.warn-strip').exists()).toBe(false)
    expect(w.find('.answer-block').exists()).toBe(false)
  })
})
