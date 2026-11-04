import { afterEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PhoneFold from './PhoneFold.vue'

afterEach(() => { delete window.matchMedia })

const fold = (props = {}) => mount(PhoneFold, {
  props: { title: 'Changes since November 2022', ...props },
  slots: { default: '<p class="inside">The list</p>' },
})

describe('PhoneFold', () => {
  it('folds its content under its title on a phone', () => {
    window.matchMedia = () => ({ matches: true })
    const w = fold({ sub: '11 circulars added 25 medicines' })
    expect(w.find('details').attributes('open')).toBeUndefined()
    expect(w.find('summary').text()).toContain('Changes since November 2022')
    expect(w.find('summary').text()).toContain('11 circulars added 25 medicines')
    expect(w.find('details .inside').exists()).toBe(true)
  })

  it('can start open on a phone', () => {
    window.matchMedia = () => ({ matches: true })
    expect(fold({ open: true }).find('details').attributes('open')).toBeDefined()
  })

  it('keeps its heading a heading on a phone, so a screen reader can still jump by them', () => {
    window.matchMedia = () => ({ matches: true })
    expect(fold({ heading: 'h3' }).find('summary h3').text()).toBe('Changes since November 2022')
  })

  it('shows everything on a wider screen, with no fold at all', () => {
    const w = fold({ heading: 'h2', sub: 'Not shown here' })
    expect(w.find('details').exists()).toBe(false)
    expect(w.find('h2').text()).toBe('Changes since November 2022')
    expect(w.find('.inside').exists()).toBe(true)
    expect(w.text()).not.toContain('Not shown here')
  })

  it('adds no heading on a wider screen when it was given none', () => {
    const w = fold()
    expect(w.text()).toBe('The list')
  })
})
