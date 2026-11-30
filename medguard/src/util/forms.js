import { nextTick } from 'vue'

const WRONG = '.v-input--error input, .v-input--error textarea, select[aria-invalid="true"]'

export async function focusFirstError() {
  await nextTick()
  document.querySelector(WRONG)?.focus()
}
