<template>
  <div class="sev-counts">
    <span v-if="summary.critical" class="sev-badge sev-badge--critical">{{ summary.critical }} Critical</span>
    <span v-if="summary.caution" class="sev-badge sev-badge--caution">{{ summary.caution }} Caution</span>
    <span v-if="summary.notGraded" class="sev-badge sev-badge--ungraded">{{ summary.notGraded }} Not graded</span>
  </div>
</template>

<script setup>
// The counts line: at the top of the readout and, on a phone, under the medicine list on
// /check. One component, so the two cannot disagree.
import { computed } from 'vue'
import { severitySummary } from '@/config/severity'

const props = defineProps({
  interactions: { type: Array, default: () => [] },
})

const summary = computed(() => severitySummary(props.interactions))
</script>

<style scoped>
.sev-counts { display: flex; gap: var(--space-2); flex-wrap: wrap; }
</style>
