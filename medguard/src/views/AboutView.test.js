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
    ]) {
      expect(text).toContain(source)
    }
    expect(w.findAll('a').some((a) => a.attributes('href') === 'https://verification.fda.gov.ph')).toBe(true)
  })
})
