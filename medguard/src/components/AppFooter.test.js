import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import AppFooter from './AppFooter.vue'

const stubs = {
  'v-footer': { template: '<footer><slot /></footer>' },
  'router-link': { props: ['to'], template: '<a :href="to"><slot /></a>' },
  'v-icon': true,
  BrandMark: true,
}

describe('the footer', () => {
  it('heads its groups in plain words, not capitals', () => {
    const w = mount(AppFooter, { global: { stubs } })
    expect(w.findAll('.footer-heading').map((h) => h.text())).toEqual(['Navigate', 'Legal', 'Contact'])
    expect(w.find('.label-eyebrow').exists()).toBe(false)
  })

  it('ends with the copyright, with no phrases strung on dots', () => {
    const w = mount(AppFooter, { global: { stubs } })
    expect(w.find('.footer-bottom').text()).toBe(`© ${new Date().getFullYear()} MedGuard`)
    expect(w.text()).not.toContain(' · ')
  })
})
