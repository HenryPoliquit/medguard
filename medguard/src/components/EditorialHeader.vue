<template>
  <header class="editorial-header" :class="{ 'with-rule': rule }">
    <div v-if="eyebrow || meta" class="eh-top">
      <span v-if="eyebrow" class="label-eyebrow">{{ eyebrow }}</span>
      <span v-if="meta" class="mono-line eh-meta">{{ meta }}</span>
    </div>

    <component :is="as" class="font-display eh-title" :class="`eh-title--${size}`">
      <slot>{{ title }}</slot>
    </component>

    <p v-if="lede || $slots.lede" class="eh-lede">
      <slot name="lede">{{ lede }}</slot>
    </p>
  </header>
</template>

<script setup>
// Shared masthead-style header: eyebrow + display title (+ optional meta line and
// lede). Used by the interaction checker, Compare, Chat, About, Contact, Privacy, Terms.
defineProps({
  eyebrow: { type: String, default: '' },
  title: { type: String, default: '' },
  meta: { type: String, default: '' },
  lede: { type: String, default: '' },
  rule: { type: Boolean, default: false },
  as: { type: String, default: 'h1' },
  size: { type: String, default: 'title' }, // 'display' | 'title' | 'heading'
})
</script>

<style scoped>
.editorial-header.with-rule {
  border-bottom: 1px solid var(--ink);
  padding-bottom: var(--space-4);
}
.eh-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: var(--space-4);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}
.eh-title {
  font-weight: 400;
  letter-spacing: -0.03em;
  line-height: 1.02;
  margin: 6px 0 0;
  color: var(--ink);
}
.eh-title--display { font-size: var(--step-display); }
.eh-title--title   { font-size: var(--step-title); }
.eh-title--heading { font-size: var(--step-heading); }
.eh-title :deep(em) {
  font-style: italic;
  color: var(--brand);
  font-variation-settings: "opsz" 144, "SOFT" 100, "WONK" 1;
}
.eh-lede {
  font-family: var(--font-display);
  font-style: italic;
  color: var(--ink-muted);
  font-size: 1.05rem;
  line-height: 1.55;
  max-width: 60ch;
  margin: var(--space-4) 0 0;
}
</style>
