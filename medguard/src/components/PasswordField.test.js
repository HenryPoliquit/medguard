import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js'
import PasswordField from './PasswordField.vue'

// Stands in for the framework's field: enough to show the input, its type and the slot it fills.
const stubs = {
  'v-text-field': {
    inheritAttrs: false,
    props: ['modelValue', 'type'],
    emits: ['update:modelValue'],
    template: `<div>
      <input v-bind="$attrs" :type="type" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)">
      <slot name="append-inner" />
    </div>`,
  },
  'v-icon': { props: ['icon'], template: '<i :data-icon="icon" />' },
}
const open = (props = {}, attrs = {}) => mount(PasswordField, { props, attrs, global: { stubs } })

describe('PasswordField', () => {
  it('hides the password until asked', () => {
    const w = open()
    expect(w.find('input').attributes('type')).toBe('password')
    expect(w.find('button').attributes('aria-label')).toBe('Show password')
    expect(w.find('button').attributes('aria-pressed')).toBe('false')
    expect(w.find('[data-icon]').attributes('data-icon')).toBe(mdiEyeOutline)
  })

  it('shows it, and hides it again, with the icon and the words changing together', async () => {
    const w = open()
    await w.find('button').trigger('click')
    expect(w.find('input').attributes('type')).toBe('text')
    expect(w.find('button').attributes('aria-label')).toBe('Hide password')
    expect(w.find('button').attributes('aria-pressed')).toBe('true')
    expect(w.find('[data-icon]').attributes('data-icon')).toBe(mdiEyeOffOutline)
    await w.find('button').trigger('click')
    expect(w.find('input').attributes('type')).toBe('password')
  })

  // Inside a form, a button with no type submits it: pressing the eye would sign in.
  it('never submits the form it sits in', () => {
    expect(open().find('button').attributes('type')).toBe('button')
  })

  it('hands what it is given to the field, and reports what is typed', async () => {
    const w = open({ modelValue: 'abc' }, { id: 'login-password', autocomplete: 'current-password' })
    const input = w.find('input')
    expect(input.attributes('id')).toBe('login-password')
    expect(input.attributes('autocomplete')).toBe('current-password')
    expect(input.element.value).toBe('abc')
    await input.setValue('abcd')
    expect(w.emitted('update:modelValue')[0]).toEqual(['abcd'])
  })
})
