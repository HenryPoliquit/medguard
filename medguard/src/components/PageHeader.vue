<template>
  <header class="page-header">
    <!-- Reserved on every page, so every title sits at the same height. -->
    <div class="page-crumb"><slot name="crumb" /></div>
    <h1 class="page-title">{{ title }}</h1>
    <p v-if="description" class="page-description" :class="{ 'is-wide-only': !phoneDescription }">{{ description }}</p>
  </header>
</template>

<script setup>
defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  phoneDescription: { type: Boolean, default: true },
})
</script>

<style scoped>
.page-header { display: grid; gap: var(--space-2); }
.page-crumb { min-height: 1.5rem; font-size: var(--step-small); }
.page-crumb :deep(a) { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.page-title {
  margin: 0; font-family: var(--font-body); font-size: var(--step-title); font-weight: 800;
  letter-spacing: -0.015em; line-height: 1.15; color: var(--ink); text-wrap: balance; overflow-wrap: anywhere;
}
.page-description { margin: 0; max-width: 64ch; font-size: var(--step-body); line-height: 1.55; color: var(--ink-muted); }
@media (max-width: 959.98px) { .page-crumb :deep(a) { display: inline-flex; align-items: center; min-height: 1.5rem; } }
@media (max-width: 599.98px) {
  .page-header { gap: var(--space-1); }
  .page-crumb { display: none; }
  .page-description { font-size: var(--step-small); line-height: 1.5; }
  .page-description.is-wide-only { display: none; }
}
</style>
