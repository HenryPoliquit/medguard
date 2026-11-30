import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import DrugSearchField from './DrugSearchField.vue'

// The open menu measures itself; jsdom has nothing to measure with.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} }

const STALE = [{ title: 'Abacavir', heading: 'Abacavir', value: 'Abacavir' }]

async function typeAndEnter(props) {
  const vuetify = createVuetify({ components })
  const w = mount(DrugSearchField, { props, global: { plugins: [vuetify] }, attachTo: document.body })
  const input = w.find('input')
  await input.trigger('focus')
  await input.setValue('Xyzzy')
  await input.trigger('keydown', { key: 'Enter' })
  return w
}

describe('DrugSearchField', () => {
  it('picks nothing on Enter while its search is loading', async () => {
    const w = await typeAndEnter({ items: STALE, loading: true })
    expect(w.emitted('update:modelValue')).toBeUndefined()
    w.unmount()
  })

  it('picks the first row on Enter once the rows answer the search', async () => {
    const w = await typeAndEnter({ items: STALE, loading: false })
    expect(w.emitted('update:modelValue')?.at(-1)).toEqual(['Abacavir'])
    w.unmount()
  })

  it('says the search failed, rather than that nothing matched', () => {
    const vuetify = createVuetify({ components })
    const failed = mount(DrugSearchField, { props: { items: [], failed: true }, global: { plugins: [vuetify] } })
    expect(failed.findComponent(components.VAutocomplete).props('noDataText')).toMatch(/search did not work/)
    const fine = mount(DrugSearchField, { props: { items: [] }, global: { plugins: [vuetify] } })
    expect(fine.findComponent(components.VAutocomplete).props('noDataText')).not.toMatch(/did not work/)
  })

  it('says a typed name with no match is not in the reference data, only once its search has answered', () => {
    const vuetify = createVuetify({ components })
    const field = (props) => mount(DrugSearchField, { props: { items: [], ...props }, global: { plugins: [vuetify] } })
      .findComponent(components.VAutocomplete).props('noDataText')
    expect(field({ search: 'Amiodipine' })).toBe('“Amiodipine” is not in the reference data, so it cannot be checked. Check the spelling.')
    expect(field({ search: 'Amiodipine', loading: true })).not.toMatch(/not in the reference data/)
    expect(field({ search: 'Amiodipine', failed: true })).toMatch(/search did not work/)
    expect(field({ search: '  ' })).not.toMatch(/not in the reference data/)
  })
})
