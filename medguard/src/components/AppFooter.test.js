import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'

const { route } = vi.hoisted(() => ({ route: { name: 'home' } }))
vi.mock('vue-router', () => ({ useRoute: () => route }))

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

  // Owner, 2026-11-04: the tab bar says the rest, so a phone's footer is what it does not say.
  describe('on a phone', () => {
    afterEach(() => {
      delete window.matchMedia
      route.name = 'home'
    })
    const phone = () => {
      window.matchMedia = () => ({ matches: true })
      return mount(AppFooter, { global: { stubs } })
    }

    it('links only what the tab bar does not', () => {
      const w = phone()
      expect(w.findAll('a').map((a) => a.attributes('href'))).toEqual(['/about', '/faq', '/contact', '/privacy', '/terms'])
      expect(w.find('.footer-shell').exists()).toBe(false)
    })

    it('still ends with the copyright', () => {
      expect(phone().text()).toContain(`© ${new Date().getFullYear()} MedGuard`)
    })

    it('steps aside on Account, which lists the same links as rows', () => {
      route.name = 'account'
      expect(phone().find('footer').exists()).toBe(false)
    })
  })
})
