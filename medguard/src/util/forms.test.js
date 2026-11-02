import { afterEach, describe, expect, it } from 'vitest'
import { focusFirstError } from './forms'

afterEach(() => { document.body.innerHTML = '' })

describe('focusFirstError', () => {
  it("goes to the first framework field that is wrong", async () => {
    document.body.innerHTML = `
      <div class="v-input"><input id="fine"></div>
      <div class="v-input v-input--error"><input id="first"></div>
      <div class="v-input v-input--error"><input id="second"></div>`
    await focusFirstError()
    expect(document.activeElement.id).toBe('first')
  })

  it('goes to a textarea or a plain select that is wrong too', async () => {
    document.body.innerHTML = '<div class="v-input--error"><textarea id="note"></textarea></div>'
    await focusFirstError()
    expect(document.activeElement.id).toBe('note')
    document.body.innerHTML = '<select id="job" aria-invalid="true"><option>A</option></select>'
    await focusFirstError()
    expect(document.activeElement.id).toBe('job')
  })

  it('leaves the focus alone when nothing is wrong', async () => {
    document.body.innerHTML = '<input id="here">'
    document.getElementById('here').focus()
    await focusFirstError()
    expect(document.activeElement.id).toBe('here')
  })
})
