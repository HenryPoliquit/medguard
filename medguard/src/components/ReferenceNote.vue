<template>
  <p v-if="variant === 'line'" class="reference-note mono-line">
    {{ text || DISCLAIMER }}
  </p>
  <aside v-else class="reference-block" role="note">
    <v-icon size="20" color="primary" aria-hidden="true">{{ mdiShieldCheckOutline }}</v-icon>
    <p>{{ text || DISCLAIMER }}</p>
  </aside>
</template>

<script setup>
import { mdiShieldCheckOutline } from '@mdi/js'
// A disclaimer note, quoted from one place so every surface says the same thing.
// Defaults to the severity DISCLAIMER; pass `text` (e.g. PUBLIC_DISCLAIMER) to reuse
// the styling for the public view. `line` = compact mono footnote; `block` = boxed note.
import { DISCLAIMER } from '@/config/site'

defineProps({
  variant: { type: String, default: 'line' }, // 'line' | 'block'
  text: { type: String, default: '' },
})
</script>

<style scoped>
.reference-note {
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  color: var(--ink-muted);
  margin: var(--space-3) 0 0;
  line-height: 1.5;
}
.reference-block {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  border-left: 3px solid var(--brand);
  background: var(--brand-tint);
  padding: var(--space-4) var(--space-4);
}
.reference-block p {
  margin: 0;
  font-family: var(--font-body);
  font-size: 0.9rem;
  line-height: 1.55;
  color: var(--ink-muted);
}
</style>
