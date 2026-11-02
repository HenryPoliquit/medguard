import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import PageHeader from './PageHeader.vue'

// One header for every page (docs/audit/2026-11-02-ui-redesign-spec.md, Layout).
describe('PageHeader', () => {
  it("is the page's one title, with its description, and no label above it", () => {
    const w = mount(PageHeader, { props: { title: 'Check medicines together', description: 'Each pair is looked up in DDInter.' } })
    expect(w.find('h1').text()).toBe('Check medicines together')
    expect(w.find('.page-description').text()).toBe('Each pair is looked up in DDInter.')
    expect(w.find('.label-eyebrow').exists()).toBe(false)
  })

  it('reserves the crumb row whether or not a page has one, so every title sits at the same height', () => {
    const plain = mount(PageHeader, { props: { title: 'Formulary' } })
    const crumbed = mount(PageHeader, { props: { title: 'Paracetamol' }, slots: { crumb: '<a href="/medicines">Medicines</a>' } })
    expect(plain.find('.page-crumb').exists()).toBe(true)
    expect(crumbed.find('.page-crumb a').text()).toBe('Medicines')
    expect(plain.find('.page-description').exists()).toBe(false)
  })
})
