<template>
  <details class="sev-row" :class="[`sev-row--${badge.tone}`, { 'is-fresh': fresh }]">
    <summary class="sev-row-head">
      <span class="sev-badge" :class="`sev-badge--${badge.tone}`">
        <v-icon size="14" aria-hidden="true">{{ badge.icon }}</v-icon>
        {{ badge.label }}
      </span>
      <span class="sev-pair">
        <span class="sev-pair-names">{{ name1 }} + {{ name2 }}</span>
        <span v-if="renamed" class="sev-pair-ref">{{ interaction.drug_1 }} + {{ interaction.drug_2 }}</span>
        <span v-if="via" class="sev-pair-via">{{ via }}</span>
      </span>
      <span v-if="fresh" class="sev-new">New</span>
      <span v-if="badge.tone !== 'ungraded'" class="sev-level data-token">{{ interaction.level }}</span>
      <span class="fold-mark" aria-hidden="true">▸</span>
    </summary>

    <div class="sev-row-body">
      <p class="sev-note">{{ badge.note }}</p>
      <p v-if="mechanism" class="sev-mechanism">Mechanism (DDInter): {{ mechanism }}</p>
      <!-- Links live here, not in the row's line, which is itself a control. New tab: the check is not kept. -->
      <dl class="class-list">
        <template v-for="m in members" :key="m.drug">
          <dt><MedicineLink :name="m.drug" new-tab>{{ m.name }}</MedicineLink></dt>
          <dd>
            <template v-if="m.className">{{ m.className }} <span class="class-code data-token">{{ m.atc }}</span></template>
            <template v-else>No class on file</template>
          </dd>
        </template>
      </dl>
    </div>
  </details>
</template>

<script setup>
// The badge's label and form carry the severity; colour is never the only cue.
import { computed } from 'vue'
import { badgeFor, joinAnd } from '@/config/severity'
import MedicineLink from '@/components/MedicineLink.vue'
import { phName } from '@/util/phNames'

const props = defineProps({
  interaction: { type: Object, required: true },
  fresh: { type: Boolean, default: false },
  labels: { type: Object, default: () => ({}) },
})

const badge = computed(() => badgeFor(props.interaction))
const MECHANISM_WORDS = {
  absorption: 'Absorption', distribution: 'Distribution', metabolism: 'Metabolism', excretion: 'Excretion',
  synergistic_effect: 'Synergy', antagonistic_effect: 'Antagonism', others: 'Others',
}
const mechanism = computed(() => (props.interaction.mechanism || '').split(';').filter(Boolean)
  .map((m) => MECHANISM_WORDS[m] || m).join(', '))
const nameOf = (n) => props.labels[n] || phName(n)
const name1 = computed(() => nameOf(props.interaction.drug_1))
const name2 = computed(() => nameOf(props.interaction.drug_2))
const renamed = computed(() => name1.value !== props.interaction.drug_1 || name2.value !== props.interaction.drug_2)
const members = computed(() => [
  { drug: props.interaction.drug_1, name: name1.value, className: props.interaction.class_name_1, atc: props.interaction.class_atc_1 },
  { drug: props.interaction.drug_2, name: name2.value, className: props.interaction.class_name_2, atc: props.interaction.class_atc_2 },
])

// Left out when the only pair is the two drugs entered as themselves.
const via = computed(() => {
  const { drug_1: a, drug_2: b } = props.interaction
  const between = props.interaction.between || []
  const inside = props.interaction.inside || []
  const themselves = between.length === 1 && !inside.length
    && [a, b].sort().join('\u0001') === [...between[0]].sort().join('\u0001')
  if (!between.length || themselves) return ''
  return [
    ...between.map(([x, y]) => `${nameOf(x)} + ${nameOf(y)}`),
    ...(inside.length ? [`also inside ${joinAnd(inside)}`] : []),
  ].join('; ')
})
</script>

<style scoped>
.sev-row {
  background: var(--surface-card);
  border: 1px solid var(--rule);
  border-left: 4px solid var(--rule);
  border-radius: var(--radius);
}
.sev-row--critical { border-left-color: var(--sev-critical); }
.sev-row--caution { border-left-color: var(--sev-caution); }
.sev-row--ungraded { border-left: 4px dashed var(--sev-caution-text); }
/* The chip stays until the next check, so the cue does not depend on seeing the animation. */
.sev-row.is-fresh { animation: fresh-tint var(--dur-tint) var(--ease-out); }
@keyframes fresh-tint { from { background-color: var(--brand-tint); } }

.sev-row-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-3) var(--space-4);
  cursor: pointer;
  list-style: none;
}
.sev-row-head::-webkit-details-marker { display: none; }
.sev-row-head .sev-badge { min-width: 7.5rem; justify-content: center; }
.sev-pair { flex: 1 1 12rem; overflow-wrap: anywhere; }
.sev-pair-names { display: block; font-weight: 600; color: var(--ink); }
.sev-pair-ref,
.sev-pair-via { display: block; font-size: var(--step-caption); color: var(--ink-muted); }
.sev-new {
  font-size: var(--step-caption);
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--brand-strong);
  background: var(--brand-tint);
  border: 1px solid var(--brand);
  border-radius: var(--radius-sm);
  padding: 0 var(--space-1);
}
.sev-level { font-size: var(--step-caption); color: var(--ink-muted); }
.fold-mark { color: var(--ink-muted); transition: transform var(--dur-base) var(--ease-out); }
.sev-row[open] .fold-mark { transform: rotate(90deg); }
.sev-row-head:hover .fold-mark { color: var(--ink); }

.sev-row-body { padding: 0 var(--space-4) var(--space-3); }
.sev-note { font-size: var(--step-small); line-height: 1.5; color: var(--ink-muted); margin: 0 0 var(--space-2); }
.sev-mechanism { font-size: var(--step-small); line-height: 1.5; color: var(--ink); margin: 0 0 var(--space-2); }
.class-list {
  display: grid; grid-template-columns: max-content 1fr; gap: var(--space-1) var(--space-4);
  margin: 0; font-size: var(--step-small); line-height: 1.45;
}
.class-list dt { font-weight: 600; color: var(--ink); }
.class-list dd { margin: 0; color: var(--ink-muted); }
.class-code { margin-left: var(--space-2); font-size: var(--step-caption); white-space: nowrap; }
@media (max-width: 600px) {
  .class-list { grid-template-columns: 1fr; gap: 0; }
  .class-list dd + dt { margin-top: var(--space-2); }
}
@media (max-width: 959.98px) {
  .sev-row-head { gap: var(--space-1) var(--space-2); }
  .sev-row-head .sev-badge { min-width: 0; }
  .sev-pair { order: 3; flex: 1 1 100%; }
  .sev-level, .fold-mark { margin-left: auto; }
  .sev-level + .fold-mark { margin-left: 0; }
}
@media (max-width: 599.98px) {
  .sev-row, .sev-row--critical, .sev-row--caution, .sev-row--ungraded {
    background: none; border: none; border-bottom: 1px solid var(--rule); border-radius: 0;
  }
}
</style>
