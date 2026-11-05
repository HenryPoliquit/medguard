import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { h } from 'vue'
import { AnswerText } from './answerText'

const show = (text) => mount({ render: () => h('div', h(AnswerText, { text })) })

describe('an answer from the model', () => {
  it('shows bold and italics as such, with no asterisks left', () => {
    const w = show('A **critical** interaction. *Note:* see below.')
    expect(w.text()).toBe('A critical interaction. Note: see below.')
    expect(w.find('strong').text()).toBe('critical')
    expect(w.find('em').text()).toBe('Note:')
  })

  it('keeps emphasis inside a list item', () => {
    const w = show('* **Aspirin + Warfarin:** **Critical** interaction.')
    expect(w.find('li').text()).toBe('Aspirin + Warfarin: Critical interaction.')
    expect(w.findAll('li strong').map((s) => s.text())).toEqual(['Aspirin + Warfarin:', 'Critical'])
  })

  it('makes one list of star and dash bullets, even with blank lines between them', () => {
    const w = show('* one\n\n- two\n* three')
    expect(w.findAll('ul')).toHaveLength(1)
    expect(w.findAll('li').map((li) => li.text())).toEqual(['one', 'two', 'three'])
  })

  it('marks a nested bullet as nested', () => {
    const w = show('* **Caution:**\n  * Acetaminophen + Warfarin\n* Other')
    const items = w.findAll('li')
    expect(items.map((li) => li.classes().includes('answer-sub'))).toEqual([false, true, false])
  })

  it('keeps the number a numbered list continues from', () => {
    const w = show('1. first\n\nA word between.\n\n2. second')
    const lists = w.findAll('ol')
    expect(lists.map((l) => l.attributes('start'))).toEqual(['1', '2'])
    expect(w.findAll('li').map((li) => li.text())).toEqual(['first', 'second'])
  })

  it('shows a heading as a bold line, and drops a horizontal rule', () => {
    const w = show('Intro.\n\n---\n\n### Critical interactions (59 total)\n- A + B')
    expect(w.text()).not.toContain('#')
    expect(w.text()).not.toContain('---')
    expect(w.find('.answer-head').text()).toBe('Critical interactions (59 total)')
    expect(w.find('.answer-head').element.tagName).toBe('P')
  })

  it('keeps a paragraph\'s own line breaks, and starts a new one after a blank line', () => {
    const w = show('One\nstill one\n\nTwo')
    expect(w.findAll('p').map((p) => p.element.textContent)).toEqual(['One\nstill one', 'Two'])
  })

  it('leaves an asterisk that is not a mark as written', () => {
    expect(show('Multiply 5 * 3 * 2.').text()).toBe('Multiply 5 * 3 * 2.')
    expect(show('A word*with* a star').text()).toBe('A word*with* a star')
  })

  it('never turns what the model wrote into markup', () => {
    const w = show('<img src=x onerror=alert(1)> **<b>bold</b>**\n\n* <script>alert(1)</script>')
    expect(w.find('img').exists()).toBe(false)
    expect(w.find('script').exists()).toBe(false)
    expect(w.find('b').exists()).toBe(false)
    expect(w.text()).toContain('<img src=x onerror=alert(1)>')
    expect(w.find('strong').text()).toBe('<b>bold</b>')
  })

  it('reads the refusal sentence as one plain paragraph', () => {
    const w = show('MedGuard does not recommend medicines.')
    expect(w.html()).toContain('<p>MedGuard does not recommend medicines.</p>')
  })
})
