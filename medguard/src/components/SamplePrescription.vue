<template>
  <figure class="sample-rx" :class="{ 'is-sweeping': sweep }" aria-label="A sample prescription, with the names MedGuard recognises marked">
    <!-- Home's one moment (docs/audit/2026-11-02-ui-redesign-spec.md, Motion): the highlighter
         runs across each name MedGuard recognises, once per visit. Home is public, so this shows
         recognition only, never an interaction. Checked against the data on 2026-11-02:
         Biogesic, Warfarin and Losartan resolve; "Vit. B complex" matches nothing. -->
    <p class="rx-head">A sample prescription</p>
    <ol class="rx-lines">
      <li v-for="(line, i) in LINES" :key="line.rest">
        <span v-if="line.name" class="hl rx-name" :style="{ '--i': i }">{{ line.name }}</span><span v-else class="rx-unread">{{ line.text }}</span>{{ line.rest }}
      </li>
    </ol>
    <figcaption class="rx-caption">3 medicines recognised. MedGuard did not recognise the vitamin line.</figcaption>
  </figure>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({ animate: { type: Boolean, default: false } })

const LINES = [
  { name: 'Biogesic', rest: ' 500 mg tab, 1 tab every 6 hours as needed' },
  { name: 'Warfarin', rest: ' 5 mg tab, 1 tab once a day' },
  { name: 'Losartan', rest: ' 50 mg tab, 1 tab once a day' },
  { text: 'Vit. B complex', rest: ', 1 cap once a day' },
]

// A reader who asks for reduced motion sees the names already marked.
const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
const sweep = computed(() => props.animate && !reduced)
</script>

<style scoped>
.sample-rx {
  margin: 0; display: grid; gap: var(--space-3); padding: var(--space-5);
  background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius-lg); box-shadow: var(--shadow-soft);
}
.rx-head { margin: 0; font-size: var(--step-small); font-weight: 700; color: var(--ink-muted); }
.rx-lines { margin: 0; padding: 0; list-style: none; display: grid; gap: var(--space-2); font-size: var(--step-body); line-height: 1.5; color: var(--ink); }
.rx-name { font-weight: 700; background-repeat: no-repeat; background-size: 100% 100%; }
.rx-unread { color: var(--ink-muted); }
.rx-caption { padding-top: var(--space-3); border-top: 1px solid var(--rule); font-size: var(--step-small); font-weight: 700; color: var(--ink); }

.is-sweeping .rx-name {
  animation: rx-sweep 520ms var(--ease-out) both;
  animation-delay: calc(300ms + var(--i) * 400ms);
}
@keyframes rx-sweep {
  from { background-size: 0% 100%; }
  to { background-size: 100% 100%; }
}
/* A phone: part of the page, not a card on it. */
@media (max-width: 599.98px) {
  .sample-rx { padding: 0; background: none; border: none; box-shadow: none; }
  .rx-lines { gap: var(--space-1); font-size: var(--step-small); }
}
</style>
