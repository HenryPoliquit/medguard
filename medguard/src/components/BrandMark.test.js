import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import BrandMark from './BrandMark.vue'

describe('BrandMark', () => {
  it('draws the two halves of the shield, hidden from assistive technology', () => {
    // Decorative: everywhere it appears, "MedGuard" is also written in text.
    const svg = mount(BrandMark).find('svg')
    expect(svg.findAll('path')).toHaveLength(2)
    expect(svg.attributes('aria-hidden')).toBe('true')
  })

  it('takes a variant and a size in pixels or ems', () => {
    const svg = mount(BrandMark, { props: { variant: 'on-ink', size: '0.8em' } }).find('svg')
    expect(svg.classes()).toContain('brand-mark--on-ink')
    expect(svg.attributes('width')).toBe('0.8em')
  })

  it('animates only when the caller asks', () => {
    expect(mount(BrandMark).classes()).not.toContain('is-animated')
    expect(mount(BrandMark, { props: { animate: true } }).classes()).toContain('is-animated')
  })
})
