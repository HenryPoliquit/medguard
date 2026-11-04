<template>
  <header class="page-header">
    <!-- The crumb row's height is reserved on every page, so every title sits the same distance
         below the menu whether or not a page has a crumb. -->
    <div class="page-crumb"><slot name="crumb" /></div>
    <h1 class="page-title">{{ title }}</h1>
    <p v-if="description" class="page-description" :class="{ 'is-wide-only': !phoneDescription }">{{ description }}</p>
  </header>
</template>

<script setup>
// One header for every page (docs/audit/2026-11-02-ui-redesign-spec.md, Layout): the page's
// one title in --step-title, an optional one-sentence description, and no label above it.
defineProps({
  title: { type: String, required: true },
  description: { type: String, default: '' },
  // False where a phone's first screen should reach the page sooner than the sentence helps.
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
/* A finger needs the crumb row's whole height, which is reserved, so no title moves. */
@media (max-width: 959.98px) { .page-crumb :deep(a) { display: inline-flex; align-items: center; min-height: 1.5rem; } }
/* A phone's top bar carries the way back, so the crumb row goes, and its height with it. */
@media (max-width: 599.98px) {
  .page-header { gap: var(--space-1); }
  .page-crumb { display: none; }
  .page-description { font-size: var(--step-small); line-height: 1.5; }
  .page-description.is-wide-only { display: none; }
}
</style>
