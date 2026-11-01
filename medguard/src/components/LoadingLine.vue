<template>
  <p class="loading-line" role="status">Loading {{ what }}…</p>
</template>

<script setup>
// Says what is loading; the page keeps its shape around it, so nothing jumps.
defineProps({ what: { type: String, required: true } })
</script>

<style scoped>
.loading-line { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
</style>
