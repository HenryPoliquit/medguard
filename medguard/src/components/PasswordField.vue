<template>
  <!-- id, autocomplete, rules and the rest fall through to the framework's field. -->
  <v-text-field
    v-model="model"
    :type="shown ? 'text' : 'password'"
    hide-details="auto"
    class="field-input"
  >
    <template #append-inner>
      <button
        type="button"
        class="password-eye"
        :aria-label="shown ? 'Hide password' : 'Show password'"
        :aria-pressed="String(shown)"
        @click="shown = !shown"
      >
        <v-icon :icon="shown ? mdiEyeOffOutline : mdiEyeOutline" size="20" aria-hidden="true" />
      </button>
    </template>
  </v-text-field>
</template>

<script setup>
import { ref } from 'vue'
import { mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js'

// A password box with its show and hide eye: every page that asks for a password uses this one.
const model = defineModel({ type: String, default: '' })
const shown = ref(false)
</script>

<style scoped>
.password-eye {
  display: inline-flex; padding: var(--space-1); background: none; border: none; cursor: pointer;
  border-radius: var(--radius-sm); color: var(--ink-muted);
  transition: color var(--dur-fast) var(--ease-out), background-color var(--dur-fast) var(--ease-out);
}
@media (hover: hover) and (pointer: fine) {
  .password-eye:hover { color: var(--ink); background: var(--mark-hover); }
}
</style>
