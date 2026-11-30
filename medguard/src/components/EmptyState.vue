<template>
  <div class="empty-state">
    <p class="empty-say"><slot /></p>
    <div v-if="$slots.action" class="empty-action"><slot name="action" /></div>
  </div>
</template>

<style scoped>
.empty-state { display: grid; gap: var(--space-3); }
.empty-say { margin: 0; font-size: var(--step-body); color: var(--ink); max-width: 60ch; }
</style>
