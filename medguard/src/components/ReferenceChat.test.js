import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import { DISCLAIMER } from '@/config/site'

const { apiPost } = vi.hoisted(() => ({ apiPost: vi.fn() }))
vi.mock('@/util/api', () => ({ api: { post: apiPost } }))

// A growing textarea measures itself; jsdom has nothing to measure with.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

import ReferenceChat from './ReferenceChat.vue'

const open = async () => {
  const w = mount(ReferenceChat, { global: { plugins: [createVuetify({ components })] }, attachTo: document.body })
  await w.find('.chat-launcher').trigger('click')
  await flushPromises()
  return w
}
const ask = async (w, question, response) => {
  if (response instanceof Error) apiPost.mockRejectedValueOnce(response)
  else apiPost.mockResolvedValueOnce(response)
  await w.find('#enquiry').setValue(question)
  await w.find('.chat-send').trigger('click')
  await flushPromises()
}
const failed = (words, status, kind) => Object.assign(new Error(words), { status, kind })
const answered = (answer, grounded = true, remaining = 4) => ({ data: { answer, grounded, remaining } })

enableAutoUnmount(afterEach)
beforeEach(() => { vi.clearAllMocks() })

describe('Opening Reference chat', () => {
  it('opens from one button that names it, and goes to the box', async () => {
    const w = mount(ReferenceChat, { global: { plugins: [createVuetify({ components })] }, attachTo: document.body })
    expect(w.find('.chat-launcher').attributes('aria-label')).toBe('Reference chat')
    expect(w.find('.chat-panel').isVisible()).toBe(false)
    await w.find('.chat-launcher').trigger('click')
    await flushPromises()
    expect(w.find('.chat-panel').isVisible()).toBe(true)
    expect(w.find('h2').text()).toBe('Reference chat')
    expect(document.activeElement?.id).toBe('enquiry')
  })

  it('closes on Escape, back to the button that opened it', async () => {
    const w = await open()
    await w.find('#enquiry').trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(w.find('.chat-panel').isVisible()).toBe(false)
    expect(document.activeElement).toBe(w.find('.chat-launcher').element)
  })

  it('carries the safety note, and says a question can follow up', async () => {
    const w = await open()
    expect(w.find('.chat-panel').text()).toContain(DISCLAIMER)
    expect(w.find('.chat-panel').text()).toContain('You can follow up on an answer, such as “And with metformin?”')
    expect(w.find('.chat-panel').text()).not.toContain('name the medicines each time')
  })

  it('leaves the printed page alone', async () => {
    const w = await open()
    expect(w.find('.no-print .chat-launcher').exists()).toBe(true)
    expect(w.find('.no-print .chat-panel').exists()).toBe(true)
  })
})

// Owner, 2026-11-03: it should look the same as a chatbot, the UI most people already know.
describe('Looking like a chat', () => {
  it('opens with a greeting that says what to type, and Clear leaves it', async () => {
    const w = await open()
    expect(w.find('.chat-greeting').text()).toContain('Does warfarin interact with aspirin?')
    expect(w.findAll('.chat-turn')).toHaveLength(0)
    await ask(w, 'First?', answered('One.'))
    await w.find('.chat-clear').trigger('click')
    await flushPromises()
    expect(w.find('.chat-greeting').exists()).toBe(true)
  })

  // A question goes to Google's model, and it could describe the person at the counter.
  it('asks for nobody\'s name', async () => {
    const w = await open()
    expect(w.find('.chat-greeting').text()).toContain('Leave out anyone’s name.')
  })

  it('puts a question and its answer in bubbles of their own, the answer beside the mark', async () => {
    const w = await open()
    await ask(w, 'First?', answered('One.'))
    const turn = w.find('.chat-turn')
    expect(turn.find('.chat-question').text()).toBe('First?')
    expect(turn.find('.chat-reply .chat-bubble').text()).toBe('One.')
    expect(turn.find('.chat-reply .brand-mark').exists()).toBe(true)
  })

  it('shows a typing bubble beneath the question while it waits, and takes it away', async () => {
    let answer
    apiPost.mockReturnValueOnce(new Promise((resolve) => { answer = resolve }))
    const w = await open()
    await w.find('#enquiry').setValue('First?')
    await w.find('.chat-send').trigger('click')
    await flushPromises()
    expect(w.find('.chat-turn .chat-typing').text()).toBe('Looking up the reference data…')
    answer(answered('One.'))
    await flushPromises()
    expect(w.find('.chat-typing').exists()).toBe(false)
  })

  it('sends from an icon beside the box, its word kept for a screen reader', async () => {
    const w = await open()
    expect(w.find('.chat-box .chat-send').attributes('aria-label')).toBe('Send')
    expect(w.find('.chat-send').text()).toBe('')
  })

  it('names the box for a screen reader, with no label on screen', async () => {
    const w = await open()
    expect(w.find('#enquiry').attributes('aria-label')).toBe('Your question')
    expect(w.find('label[for="enquiry"]').exists()).toBe(false)
    expect(w.find('#enquiry').attributes('placeholder')).toBe('Type your question')
  })
})

describe('The conversation', () => {
  // Found on live, 2026-11-05: 22 of the last evaluation's 34 answers held **bold**, shown as written.
  it('shows the model\'s bold as bold, and sends the answer back as it was written', async () => {
    const w = await open()
    await ask(w, 'First?', answered('A **critical** pair.'))
    expect(w.find('.answer-block').text()).toBe('A critical pair.')
    expect(w.find('.answer-block strong').text()).toBe('critical')
    await ask(w, 'Next?', answered('Two.'))
    expect(apiPost).toHaveBeenLastCalledWith('/api/chat', {
      message: 'Next?',
      history: [{ question: 'First?', answer: 'A **critical** pair.' }],
    })
  })

  it('keeps earlier questions and answers on screen, in order', async () => {
    const w = await open()
    await ask(w, 'Warfarin and aspirin?', answered('Critical: A + B.'))
    await ask(w, 'Paracetamol and ibuprofen?', answered('No known interaction.'))
    const turns = w.findAll('.chat-turn')
    expect(turns).toHaveLength(2)
    expect(turns[0].text()).toContain('Warfarin and aspirin?')
    expect(turns[0].find('.answer-block').text()).toContain('Critical: A + B.')
    expect(turns[1].find('.answer-block').text()).toContain('No known interaction.')
  })

  it('empties the box once a question is sent', async () => {
    const w = await open()
    await ask(w, 'Warfarin and aspirin?', answered('Critical: A + B.'))
    expect(w.find('#enquiry').element.value).toBe('')
  })

  // An answer with no lookup behind it must stay marked when later answers arrive beneath it.
  it('keeps each warning with its own answer', async () => {
    const w = await open()
    await ask(w, 'First?', answered('Probably fine.', false))
    await ask(w, 'Second?', answered('Critical: A + B.', true))
    const turns = w.findAll('.chat-turn')
    expect(turns[0].find('.warn-strip').text()).toMatch(/unverified/i)
    expect(turns[1].find('.warn-strip').exists()).toBe(false)
  })

  it('sends the earlier turn with the next question', async () => {
    const w = await open()
    await ask(w, 'First?', answered('One.'))
    await ask(w, 'Second?', answered('Two.'))
    expect(apiPost).toHaveBeenLastCalledWith('/api/chat', { message: 'Second?', history: [{ question: 'First?', answer: 'One.' }] })
  })

  it('survives closing the panel', async () => {
    const w = await open()
    await ask(w, 'First?', answered('One.'))
    await w.find('.chat-close').trigger('click')
    await flushPromises()
    await w.find('.chat-launcher').trigger('click')
    await flushPromises()
    expect(w.findAll('.chat-turn')).toHaveLength(1)
  })

  // A question describes the person at the counter (CLAUDE.md, chat_usage), so nothing keeps it.
  it('writes nothing to the browser', async () => {
    localStorage.clear()
    sessionStorage.clear()
    const w = await open()
    await ask(w, 'Warfarin and aspirin?', answered('Critical: A + B.'))
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })

  it('Clear takes away the conversation and what was being typed', async () => {
    const w = await open()
    expect(w.find('.chat-clear').exists()).toBe(false)
    await ask(w, 'First?', answered('One.'))
    await w.find('#enquiry').setValue('Half a question')
    await w.find('.chat-clear').trigger('click')
    await flushPromises()
    expect(w.findAll('.chat-turn')).toHaveLength(0)
    expect(w.find('#enquiry').element.value).toBe('')
    expect(document.activeElement?.id).toBe('enquiry')
  })
})

describe('Sending', () => {
  it('sends on Enter, and Shift and Enter is a new line', async () => {
    apiPost.mockResolvedValue(answered('One.'))
    const w = await open()
    await w.find('#enquiry').setValue('First?')
    await w.find('#enquiry').trigger('keydown', { key: 'Enter', shiftKey: true })
    await flushPromises()
    expect(apiPost).not.toHaveBeenCalled()
    await w.find('#enquiry').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(apiPost).toHaveBeenCalledTimes(1)
  })

  it('sends nothing for a box of spaces', async () => {
    const w = await open()
    await w.find('#enquiry').setValue('   ')
    await w.find('#enquiry').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(apiPost).not.toHaveBeenCalled()
    expect(w.find('.chat-send').attributes('disabled')).toBeDefined()
  })

  it('says how many questions are left as a line of its own', async () => {
    const w = await open()
    await ask(w, 'First?', answered('A.', true, 1))
    expect(w.find('.remaining').text()).toBe('1 question left today.')
    await ask(w, 'Second?', answered('B.', true, 4))
    expect(w.find('.remaining').text()).toBe('4 questions left today.')
  })
})

describe('When a question gets no answer', () => {
  it('words a burst limit as every page does', async () => {
    const w = await open()
    await ask(w, 'First?', failed('Rate limit exceeded', 429, 'rate-limited'))
    expect(w.find('.error-strip').text()).toContain('Too many lookups from this network in the last minute.')
  })

  // The shared words would be false here: waiting a moment does not bring back today's questions.
  it("keeps the API's words when the day's questions are spent", async () => {
    const spent = 'Daily chat limit reached (30 questions). Try again tomorrow.'
    const w = await open()
    await ask(w, 'First?', failed(spent, 429, 'rate-limited'))
    expect(w.find('.error-strip').text()).toContain(spent)
    expect(w.find('.error-strip').text()).not.toContain('Too many lookups')
  })

  it('says it is offline when there is no connection', async () => {
    const w = await open()
    await ask(w, 'First?', failed('Failed to fetch', undefined, 'offline'))
    expect(w.find('.error-strip').text()).toContain("You're offline.")
  })

  it('flags an answer with no lookup behind it as unverified, not as a failure', async () => {
    const w = await open()
    await ask(w, 'First?', answered('Probably fine.', false))
    expect(w.find('.warn-strip').text()).toMatch(/unverified/i)
    expect(w.find('.error-strip').exists()).toBe(false)
  })

  describe('following up (owner, 2026-11-04)', () => {
    const history = () => apiPost.mock.lastCall[1].history

    it('sends a first question on its own', async () => {
      const w = await open()
      await ask(w, 'First?', answered('One.'))
      expect(apiPost).toHaveBeenLastCalledWith('/api/chat', { message: 'First?' })
    })

    it('sends only the last three turns, oldest first', async () => {
      const w = await open()
      for (const n of [1, 2, 3, 4]) await ask(w, `Q${n}?`, answered(`A${n}.`))
      await ask(w, 'Q5?', answered('A5.'))
      expect(history()).toEqual([
        { question: 'Q2?', answer: 'A2.' }, { question: 'Q3?', answer: 'A3.' }, { question: 'Q4?', answer: 'A4.' },
      ])
    })

    it('cuts a long answer to what the API accepts', async () => {
      const w = await open()
      await ask(w, 'First?', answered('a'.repeat(5000)))
      await ask(w, 'Second?', answered('Two.'))
      expect(history()[0].answer).toHaveLength(2000)
    })

    it('leaves out a turn that failed', async () => {
      const w = await open()
      await ask(w, 'First?', failed('The agent could not be reached.', 502))
      await ask(w, 'Second?', answered('Two.'))
      expect(apiPost).toHaveBeenLastCalledWith('/api/chat', { message: 'Second?' })
    })

    // It had no lookup behind it, so it must not become what the next answer builds on.
    it('keeps the question of an unverified answer, and never the answer', async () => {
      const w = await open()
      await ask(w, 'First?', answered('Probably fine.', false))
      await ask(w, 'Second?', answered('Two.'))
      expect(history()).toEqual([{ question: 'First?' }])
    })

    it('sends a refusal, so the next question is read knowing it was refused', async () => {
      const w = await open()
      await ask(w, 'Good for fever?', { data: { answer: 'MedGuard does not record that.', grounded: false, refused: true, remaining: 4 } })
      await ask(w, 'Then list them.', answered('Two.'))
      expect(history()).toEqual([{ question: 'Good for fever?', answer: 'MedGuard does not record that.' }])
    })

    it('forgets everything once cleared', async () => {
      const w = await open()
      await ask(w, 'First?', answered('One.'))
      await w.find('.chat-clear').trigger('click')
      await ask(w, 'Second?', answered('Two.'))
      expect(apiPost).toHaveBeenLastCalledWith('/api/chat', { message: 'Second?' })
    })
  })

  // Owner, 2026-11-04: "what is good for fever?" is refused, rightly, with no lookup behind it.
  it('does not call the fixed refusal unverified', async () => {
    const w = await open()
    await ask(w, 'Good for fever?', { data: { answer: 'MedGuard does not record that.', grounded: false, refused: true, remaining: 4 } })
    expect(w.find('.chat-bubble.answer-block').text()).toBe('MedGuard does not record that.')
    expect(w.find('.warn-strip').exists()).toBe(false)
  })

  it('shows a failure beside its question, with the reason the API gave', async () => {
    const w = await open()
    await ask(w, 'First?', failed('The enquiry agent could not be reached. No lookup was performed.', 502, 'failed'))
    expect(w.find('.chat-turn .error-strip').text()).toMatch(/No lookup was performed/)
    expect(w.find('.answer-block').exists()).toBe(false)
  })

  it('a busy model reads as a failure', async () => {
    const busy = "The model is busy (Google's usage limit). Try again in a minute. No answer was given."
    const w = await open()
    await ask(w, 'First?', failed(busy, 503, 'failed'))
    expect(w.find('.error-strip').text()).toContain(busy)
    expect(w.find('.warn-strip').exists()).toBe(false)
    expect(w.find('.answer-block').exists()).toBe(false)
  })

  it('says so when nothing came back, rather than leaving the question unanswered', async () => {
    const w = await open()
    await ask(w, 'First?', answered('', false))
    expect(w.find('.error-strip').text()).toContain('No answer came back.')
    expect(w.find('.warn-strip').exists()).toBe(false)
  })

  it('tries that question again in its place, and leaves earlier answers alone', async () => {
    const w = await open()
    await ask(w, 'First?', answered('One.'))
    await ask(w, 'Second?', failed('The enquiry agent could not be reached. No lookup was performed.', 502, 'failed'))
    apiPost.mockClear()
    apiPost.mockResolvedValue(answered('Two.'))
    await w.find('.error-strip button').trigger('click')
    await flushPromises()
    expect(apiPost).toHaveBeenCalledWith('/api/chat', { message: 'Second?', history: [{ question: 'First?', answer: 'One.' }] })
    const turns = w.findAll('.chat-turn')
    expect(turns).toHaveLength(2)
    expect(turns[0].find('.answer-block').text()).toContain('One.')
    expect(turns[1].find('.answer-block').text()).toContain('Two.')
    expect(w.find('.error-strip').exists()).toBe(false)
  })
})
