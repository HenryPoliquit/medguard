import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'

import AboutView from './AboutView.vue'

// Attribution is a licence obligation, not a courtesy: every source MedGuard reads is
// named here, and the FDA's portal is linked for official verification.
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
    // DDInter's website is a source in its own right, under the same licence (2026-10-24).
    expect(w.findAll('a').some((a) => a.attributes('href') === 'https://ddinter2.scbdd.com')).toBe(true)
    // Both formulary editions, and the circulars that date its changes (2026-10-31).
    expect(text).toContain('Philippine National Formulary Essential Medicines List, 8th edition')
    expect(text).toContain('Department Circulars')
    expect(text).toContain('2,276 drugs')
    expect(text).toContain('295,164 interactions')
    // A photo is credited where it is shown (2026-11-05).
    expect(text).toContain('Box photos are examples of the packaging, each credited beside it.')
  })
})
