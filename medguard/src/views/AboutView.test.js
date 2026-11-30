import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import AboutView from './AboutView.vue'

// Attribution is a licence obligation: every source MedGuard reads is named here.
describe('About', () => {
  it('About credits every data source', () => {
    const w = mount(AboutView, { global: { stubs: { 'v-icon': true } } })
    const text = w.text()
    for (const source of [
      'DDInter',
      'National Library of Medicine',
      'Health Sciences Authority',
      'Philippine National Drug Formulary',
      'Food and Drug Administration',
      'WHO Collaborating Centre for Drug Statistics Methodology',
    ]) {
      expect(text).toContain(source)
    }
    expect(w.findAll('a').some((a) => a.attributes('href') === 'https://verification.fda.gov.ph')).toBe(true)
    expect(w.findAll('a').some((a) => a.attributes('href') === 'https://ddinter2.scbdd.com')).toBe(true)
    expect(text).toContain('Philippine National Formulary Essential Medicines List, 8th edition')
    expect(text).toContain('Department Circulars')
    expect(text).toContain('2,276 drugs')
    expect(text).toContain('295,164 interactions')
    expect(text).toContain('Box photos are examples of the packaging, each credited beside it.')
  })
})
