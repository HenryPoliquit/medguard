import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FoldedText from './FoldedText.vue'

// Long label text shown whole sentences first, the rest on request: nothing cut away.
const fold = (text, more = 'Show all of it') => mount(FoldedText, { props: { text, more } })

describe('FoldedText', () => {
  it('shows short text whole, with nothing to unfold', () => {
    const w = fold('Store at 20° to 25°C.')
    expect(w.find('button').exists()).toBe(false)
    expect(w.find('.fold-text').text()).toBe('Store at 20° to 25°C.')
  })

  it('folds long text after whole sentences, and the control reveals all of it', async () => {
    const text = `${'Store in the carton to protect from light. '.repeat(20)}Do not freeze.`
    const w = fold(text)
    const rest = w.find('.fold-rest').element
    expect(rest.style.display).toBe('none')
    expect(w.find('.fold-lead').text()).toMatch(/\.$/)
    expect(w.find('.fold-lead').text().length).toBeLessThanOrEqual(400)
    const button = w.find('button')
    expect([button.text(), button.attributes('aria-expanded')]).toEqual(['Show all of it', 'false'])
    await button.trigger('click')
    expect(rest.style.display).toBe('')
    expect(w.find('.fold-text').text().replace(/\s+/g, ' ')).toBe(text)
  })

  it('never cuts at nothing: text with no sentence end or space early on still folds whole', () => {
    const text = `${'x'.repeat(450)} ${'y'.repeat(300)}`
    const w = fold(text)
    expect(w.find('.fold-lead').text()).toBe('x'.repeat(400))
    expect(w.find('.fold-text').text().replace(/\s+/g, '')).toBe(text.replace(/\s+/g, ''))
  })
})
