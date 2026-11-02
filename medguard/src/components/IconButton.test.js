import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { mdiClose } from '@mdi/js'
import IconButton from './IconButton.vue'

const stubs = {
  'v-icon': { props: ['icon'], template: '<i :data-icon="icon" />' },
  'v-tooltip': { props: ['text', 'activator'], template: '<span class="tip" :data-for="activator">{{ text }}</span>' },
}
const open = (props, attrs = {}) => mount(IconButton, { props: { icon: mdiClose, label: 'Remove', ...props }, attrs, global: { stubs } })

describe('IconButton', () => {
  it('names itself for a screen reader, and shows its icon', () => {
    const b = open({ label: 'Remove Alaxan' }).find('button')
    expect(b.attributes('aria-label')).toBe('Remove Alaxan')
    expect(b.find('[data-icon]').attributes('data-icon')).toBe(mdiClose)
  })

  // A sighted reader with a mouse has only the tooltip to go on.
  it('says the same in its tooltip, on hover or focus of the button', () => {
    const tip = open({ label: 'Add another medicine' }).find('.tip')
    expect(tip.text()).toBe('Add another medicine')
    expect(tip.attributes('data-for')).toBe('parent')
  })

  it('can say less in the tooltip than a screen reader needs', () => {
    const w = open({ label: 'Remove Alaxan', tip: 'Remove' })
    expect(w.find('.tip').text()).toBe('Remove')
    expect(w.find('button').attributes('aria-label')).toBe('Remove Alaxan')
  })

  // Inside a form, a button with no type submits it.
  it('never submits the form it sits in', () => {
    expect(open().find('button').attributes('type')).toBe('button')
  })

  it('answers a click, and can be disabled', async () => {
    const w = open()
    await w.find('button').trigger('click')
    expect(w.emitted('click')).toHaveLength(1)
    expect(open({}, { disabled: true }).find('button').attributes('disabled')).toBeDefined()
  })
})
