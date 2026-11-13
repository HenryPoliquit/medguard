import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TermsView from './TermsView.vue'

describe('Terms of use', () => {
  const text = () => mount(TermsView, { global: { stubs: { RouterLink: true } } }).text()

  // The tick box on a sent photo says the same three things, and this is where they are written down.
  it('says what a professional confirms when sending a photo of a box', () => {
    expect(text()).toContain("confirms they took it, that it shows no patient's details, and that MedGuard may show it on this site")
  })
})
