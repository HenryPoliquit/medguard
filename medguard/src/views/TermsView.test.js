import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import TermsView from './TermsView.vue'

describe('Terms of use', () => {
  const text = () => mount(TermsView, { global: { stubs: { RouterLink: true } } }).text()

  it('says what a professional confirms when sending a photo of a box', () => {
    expect(text()).toContain("confirms they took it, that it shows no patient's details, and that MedGuard may show it on this site")
  })
})
