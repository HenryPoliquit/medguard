<template>
  <!-- Sign in, Create an account and Reset your password (spec
       docs/audit/2026-11-28-sign-in-pages-spec.md): what an account gets beside the form. -->
  <div class="auth-layout">
    <aside class="auth-panel">
      <BrandMark :size="40" class="auth-mark" />
      <p class="auth-headline">{{ before }}<span v-if="mark" class="hl">{{ mark }}</span>{{ after }}</p>
      <ul v-if="points.length" class="auth-points">
        <li v-for="point in points" :key="point.lead"><strong>{{ point.lead }}</strong> {{ point.text }}</li>
      </ul>
      <p class="auth-source">Severities from DDInter 2.0. Names from RxNorm and the Philippine FDA.</p>
    </aside>
    <div class="auth-form"><slot /></div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import BrandMark from '@/components/BrandMark.vue'

const props = defineProps({
  headline: { type: String, required: true },
  // The words inside the headline that take the highlighter; the first time they appear.
  mark: { type: String, default: '' },
  points: { type: Array, default: () => [] },
})

const at = computed(() => (props.mark ? props.headline.indexOf(props.mark) : -1))
const before = computed(() => (at.value < 0 ? props.headline : props.headline.slice(0, at.value)))
const after = computed(() => (at.value < 0 ? '' : props.headline.slice(at.value + props.mark.length)))
const mark = computed(() => (at.value < 0 ? '' : props.mark))
</script>

<style scoped>
/* The panel is the brand's tint with ink text, so the highlighter sits behind ink as .hl asks. */
.auth-layout {
  display: grid;
  grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  max-width: 1040px;
  margin: var(--space-6) auto 0;
  background: var(--surface-card);
  border: 1px solid var(--rule);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-soft);
  overflow: hidden;
}
.auth-panel {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  padding: var(--space-8) var(--space-7);
  background: var(--brand-tint);
  color: var(--ink);
}
.auth-headline { margin: 0; font-size: var(--step-section); font-weight: 700; line-height: 1.3; }
.auth-points { margin: 0; padding-left: var(--space-5); display: grid; gap: var(--space-3); font-size: var(--step-small); line-height: 1.55; }
.auth-source { margin: auto 0 0; padding-top: var(--space-4); border-top: 1px solid var(--rule); font-size: var(--step-caption); line-height: 1.5; color: var(--ink-muted); }
.auth-form { padding: var(--space-7) var(--space-8) var(--space-8); }

/* A tablet: the panel becomes one line above the form, so the form starts on the first screen. */
@media (max-width: 959.98px) {
  .auth-layout { grid-template-columns: minmax(0, 1fr); max-width: 640px; }
  .auth-panel { flex-direction: row; align-items: center; gap: var(--space-4); padding: var(--space-4) var(--space-6); }
  .auth-mark { flex: none; }
  .auth-points, .auth-source { display: none; }
  .auth-form { padding: var(--space-6); }
}

/* A phone: the same line, then the form, edge to edge as phone pages are. */
@media (max-width: 599.98px) {
  .auth-layout { margin-top: 0; border: 0; border-radius: 0; box-shadow: none; background: transparent; }
  .auth-panel { gap: var(--space-3); padding: var(--space-3) var(--space-4); border-radius: var(--radius); }
  .auth-headline { font-size: var(--step-small); }
  .auth-form { padding: var(--space-5) 0 0; }
}
</style>
