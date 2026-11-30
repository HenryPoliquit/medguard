<template>
  <!-- A decision that cannot be undone keeps its words on the button. -->
  <button type="button" class="icon-btn" :aria-label="label">
    <v-icon :icon="icon" size="20" aria-hidden="true" />
    <v-tooltip activator="parent" :text="tip || label" location="top" :open-delay="200" :disabled="isPhone" />
  </button>
</template>

<script setup>
import { useIsPhone } from '@/composables/useMedia'

// On a phone a tap would leave the tooltip showing.
const isPhone = useIsPhone()

defineProps({
  icon: { type: String, required: true },
  label: { type: String, required: true },
  tip: { type: String, default: '' },
})
</script>
