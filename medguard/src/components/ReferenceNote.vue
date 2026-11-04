<template>
  <p v-if="variant === 'line'" class="reference-note">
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
// the styling for the public view. `line` = compact footnote; `block` = boxed note.
import { DISCLAIMER } from '@/config/site'

defineProps({
  variant: { type: String, default: 'line' }, // 'line' | 'block'
  text: { type: String, default: '' },
})
</script>

<style scoped>
.reference-note {
  font-size: var(--step-caption);
  color: var(--ink-muted);
  margin: var(--space-3) 0 0;
  line-height: 1.5;
}
.reference-block {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  border-radius: var(--radius-lg);
  background: var(--brand-tint);
  padding: var(--space-4) var(--space-4);
}
.reference-block p {
  margin: 0;
  font-family: var(--font-body);
  font-size: var(--step-small);
  line-height: 1.55;
  color: var(--ink-muted);
}
/* Every word stays (owner, 2026-11-04), in a band that runs to the phone's edges. */
@media (max-width: 599.98px) {
  .reference-block { gap: var(--space-2); margin: var(--space-3) calc(-1*var(--space-4)) 0; padding: var(--space-2) var(--space-4); border-radius: 0; }
  .reference-block p { font-size: var(--step-caption); line-height: 1.4; }
  .reference-block :deep(.v-icon) { width: 16px !important; height: 16px !important; }
}
</style>
