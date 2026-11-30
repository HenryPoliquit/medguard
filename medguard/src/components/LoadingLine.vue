<template>
  <p class="loading-line" role="status">{{ doing }} {{ what }}…</p>
</template>

<script setup>
defineProps({
  what: { type: String, required: true },
  doing: { type: String, default: 'Loading' },
})
</script>

<style scoped>
.loading-line { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
</style>
