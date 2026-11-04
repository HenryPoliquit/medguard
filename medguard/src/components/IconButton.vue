<template>
  <!-- An action shown as its icon alone, for one whose icon says it plainly (remove, add, edit).
       Its words stay: the label for a screen reader, the tooltip for a pointer. A decision that
       cannot be undone keeps its words on the button. -->
  <button type="button" class="icon-btn" :aria-label="label">
    <v-icon :icon="icon" size="20" aria-hidden="true" />
    <v-tooltip activator="parent" :text="tip || label" location="top" :open-delay="200" :disabled="isPhone" />
  </button>
</template>

<script setup>
import { useIsPhone } from '@/composables/useMedia'

// A tooltip is for a pointer: on a phone a tap would leave it showing.
const isPhone = useIsPhone()

defineProps({
  icon: { type: String, required: true },
  label: { type: String, required: true },
  // Shorter words for the tooltip, when the label must also say what it acts on ("Remove Alaxan").
  tip: { type: String, default: '' },
})
</script>
