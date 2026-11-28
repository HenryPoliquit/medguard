import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AuthLayout from './AuthLayout.vue'

const props = {
  headline: 'Every interaction looked up in published data.',
  mark: 'looked up',
  points: [{ lead: 'Everyone else', text: 'keeps a list of their own medicines.' }],
}

describe('The panel beside the account pages', () => {
  it('marks the words it was given with the highlighter, and only those', () => {
    const w = mount(AuthLayout, { props, global: { stubs: { BrandMark: true } } })
    expect(w.find('.auth-headline').text()).toBe(props.headline)
    expect(w.find('.auth-headline .hl').text()).toBe('looked up')
  })

  it('leads each point with its words in bold', () => {
    const w = mount(AuthLayout, { props, global: { stubs: { BrandMark: true } } })
    expect(w.find('.auth-points strong').text()).toBe('Everyone else')
    expect(w.find('.auth-points li').text()).toBe('Everyone else keeps a list of their own medicines.')
  })

  it('names where the data comes from, and holds the page’s form', () => {
    const w = mount(AuthLayout, { props, slots: { default: '<form id="f" />' }, global: { stubs: { BrandMark: true } } })
    expect(w.text()).toContain('Severities from DDInter 2.0. Names from RxNorm and the Philippine FDA.')
    expect(w.find('.auth-form #f').exists()).toBe(true)
  })
})
