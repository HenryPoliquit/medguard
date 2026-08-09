<template>
  <div class="readout-empty">
    <div class="readout-stamp">{{ stamp }}</div>
    <div class="readout-glyph" aria-hidden="true">{{ glyph }}</div>
    <p class="readout-text"><slot /></p>
  </div>
</template>

<script setup>
// The "waiting specimen tray" placeholder shared by the checker and Compare readouts.
// `stamp` is the corner label; the default slot carries the prompt text (may include
// <em> emphasis); `glyph` defaults to the ℞ mark.
defineProps({
  stamp: { type: String, required: true },
  glyph: { type: String, default: '℞' },
})
</script>

<style scoped>
.readout-empty {
  border: 1px dashed var(--rule-strong);
  background: var(--paper-warm);
  padding: 48px 32px;
  text-align: center;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  position: relative;
}
@media (max-width: 900px) { .readout-empty { min-height: 200px; padding: 36px 24px; } }
.readout-stamp {
  position: absolute;
  top: 18px; left: 18px;
  font-family: var(--font-body);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--amber);
  border: 1px solid var(--amber);
  padding: 3px 9px;
  transform: rotate(-3deg);
}
.readout-glyph {
  font-family: var(--font-display);
  font-size: 3.4rem;
  line-height: 1;
  color: var(--ink);
}
.readout-text {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1.05rem;
  line-height: 1.5;
  color: var(--ink-soft);
  max-width: 40ch;
  margin: 0;
}
.readout-text :deep(em) { color: var(--amber); font-style: italic; }
</style>
