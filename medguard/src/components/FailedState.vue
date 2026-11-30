<template>
  <div class="error-strip failed-state" role="alert">
    <!-- A failure is never worded or coloured like a finding. -->
    <p class="failed-say">{{ message || failureMessage(error) }}<template v-if="kept"> {{ kept }}</template></p>
    <button type="button" class="failed-retry" @click="$emit('retry')"><v-icon :icon="mdiRefresh" size="16" aria-hidden="true" />Try again</button>
  </div>
</template>

<script setup>
import { mdiRefresh } from '@mdi/js'
import { failureMessage } from '@/util/states'

defineProps({
  error: { type: [Object, Error], default: null },
  kept: { type: String, default: '' },
  message: { type: String, default: '' },
})
defineEmits(['retry'])
</script>

<style scoped>
.failed-state { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); }
.failed-say { margin: 0; }
.failed-retry {
  display: inline-flex; align-items: center; gap: var(--space-1);
  background: none; border: none; padding: var(--space-1) 0; cursor: pointer;
  font: inherit; font-weight: 700; color: inherit; text-decoration: underline; text-underline-offset: 3px;
}
</style>
