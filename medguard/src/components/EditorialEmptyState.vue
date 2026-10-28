<template>
  <div class="readout-empty">
    <div class="readout-stamp">{{ stamp }}</div>
    <BrandMark variant="mono" :size="56" class="readout-mark" />
    <p class="readout-text"><slot /></p>
  </div>
</template>

<script setup>
// The "waiting specimen tray" placeholder shared by the checker, Compare and My list
// readouts. `stamp` is the corner label; the default slot carries the prompt text (may
// include <em> emphasis).
import BrandMark from '@/components/BrandMark.vue'

defineProps({
  stamp: { type: String, required: true },
})
</script>

<style scoped>
.readout-empty {
  border: 1px dashed var(--rule-strong);
  background: var(--surface-card);
  padding: var(--space-7) var(--space-6);
  text-align: center;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  position: relative;
}
@media (max-width: 900px) { .readout-empty { min-height: 200px; padding: var(--space-6) var(--space-5); } }
.readout-stamp {
  position: absolute;
  top: 18px; left: 18px;
  font-family: var(--font-body);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
  border: 1px solid var(--rule);
  padding: 3px 9px;
}
.readout-mark { color: var(--rule-strong); }
.readout-text {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.05rem;
  line-height: 1.5;
  color: var(--ink-muted);
  max-width: 40ch;
  margin: 0;
}
.readout-text :deep(em) { color: var(--brand); font-style: italic; }
</style>
