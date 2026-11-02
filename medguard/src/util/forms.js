import { nextTick } from 'vue'

const WRONG = '.v-input--error input, .v-input--error textarea, select[aria-invalid="true"]'

// When a form refuses, takes the reader to the first field it refused: the framework's, marked by
// its error class once the page has updated, or a plain select marked aria-invalid.
export async function focusFirstError() {
  await nextTick()
  document.querySelector(WRONG)?.focus()
}
