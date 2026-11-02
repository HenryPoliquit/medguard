<template>
  <p class="loading-line" role="status">{{ doing }} {{ what }}…</p>
</template>

<script setup>
// Says what is loading; the page keeps its shape around it, so nothing jumps.
defineProps({
  what: { type: String, required: true },
  // The verb, when the wait is not a load: Check is "Checking 3 medicines…".
  doing: { type: String, default: 'Loading' },
})
</script>

<style scoped>
.loading-line { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
</style>
