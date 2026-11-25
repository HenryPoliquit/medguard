<template>
  <details class="sev-row" :class="[`sev-row--${badge.tone}`, { 'is-fresh': fresh }]">
    <summary class="sev-row-head">
      <span class="sev-badge" :class="`sev-badge--${badge.tone}`">
        <v-icon size="14" aria-hidden="true">{{ badge.icon }}</v-icon>
        {{ badge.label }}
      </span>
      <span class="sev-pair">
        <span class="sev-pair-names">{{ name1 }} + {{ name2 }}</span>
        <!-- The reference names, when either medicine was picked by another name. -->
        <span v-if="renamed" class="sev-pair-ref">{{ interaction.drug_1 }} + {{ interaction.drug_2 }}</span>
        <!-- The entered medicines that bring the pair together, when they are not the two
             drugs themselves: a combination brings several pairs. -->
        <span v-if="via" class="sev-pair-via">{{ via }}</span>
      </span>
      <span v-if="fresh" class="sev-new">New</span>
      <!-- DDInter's level; "Unknown" is what the Not graded badge already says. -->
      <span v-if="badge.tone !== 'ungraded'" class="sev-level data-token">{{ interaction.level }}</span>
      <span class="fold-mark" aria-hidden="true">▸</span>
    </summary>

    <div class="sev-row-body">
      <!-- Plain-language line (drug-reference style): what this severity means. -->
      <p class="sev-note">{{ badge.note }}</p>
      <!-- DDInter's own classification, in its own words; nothing when it gives none. -->
      <p v-if="mechanism" class="sev-mechanism">Mechanism (DDInter): {{ mechanism }}</p>
      <!-- Each medicine, linked to its page, and its drug class at reading size, the ATC code
           as a quiet reference (owner, 2026-10-26: the old tags were too small). The links live
           here, not on the row's own line: that line is the control that opens the row, and a
           link inside it is a control inside a control (review, 2026-10-27). They open in a new
           tab, because the check behind them is not kept when its page is left. -->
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
// One interaction as a compact row: badge, pair and DDInter level, with the plain-language
// note and the drug classes behind the disclosure. The badge's label and form carry the
// severity, so it reads without colour; colour is reinforcement, never the only cue.
import { computed } from 'vue'
import { badgeFor, joinAnd } from '@/config/severity'
import MedicineLink from '@/components/MedicineLink.vue'
import { phName } from '@/util/phNames'

const props = defineProps({
  interaction: { type: Object, required: true },
  // Present now and absent from the previous check on this page visit.
  fresh: { type: Boolean, default: false },
  // Canonical name -> the name the reader picked it by (Aspirin for Acetylsalicylic acid).
  labels: { type: Object, default: () => ({}) },
})

const badge = computed(() => badgeFor(props.interaction))
// DDInter's flags read as its own pages label them; a flag it adds later shows as sent.
const MECHANISM_WORDS = {
  absorption: 'Absorption', distribution: 'Distribution', metabolism: 'Metabolism', excretion: 'Excretion',
  synergistic_effect: 'Synergy', antagonistic_effect: 'Antagonism', others: 'Others',
}
const mechanism = computed(() => (props.interaction.mechanism || '').split(';').filter(Boolean)
  .map((m) => MECHANISM_WORDS[m] || m).join(', '))
// The name it was picked by, else the Philippine name; DDInter's pair stays beneath when either differs.
const nameOf = (n) => props.labels[n] || phName(n)
const name1 = computed(() => nameOf(props.interaction.drug_1))
const name2 = computed(() => nameOf(props.interaction.drug_2))
const renamed = computed(() => name1.value !== props.interaction.drug_1 || name2.value !== props.interaction.drug_2)
const members = computed(() => [
  { drug: props.interaction.drug_1, name: name1.value, className: props.interaction.class_name_1, atc: props.interaction.class_atc_1 },
  { drug: props.interaction.drug_2, name: name2.value, className: props.interaction.class_name_2, atc: props.interaction.class_atc_2 },
])

// "Biogesic + Neozep; also inside Neozep": the pairs of entries that bring the two drugs
// together (`between`), then any entry holding both itself (`inside`). Left out when the
// only pair is the two drugs entered as themselves, which the line would just repeat.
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
/* A change the pharmacist caused, shown once: the tint fades; the chip stays until the
   next check, so the cue does not depend on seeing the animation. */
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
/* Every badge the same width, so the pairs of a list start at one edge and line up. */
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
/* Below the desktop the column is narrow: the badge and level on one line, the pair beneath them. */
@media (max-width: 959.98px) {
  .sev-row-head { gap: var(--space-1) var(--space-2); }
  .sev-row-head .sev-badge { min-width: 0; }
  .sev-pair { order: 3; flex: 1 1 100%; }
  .sev-level, .fold-mark { margin-left: auto; }
  .sev-level + .fold-mark { margin-left: 0; }
}
/* A phone: a row to the edges. The badge's label, form and colour carry the severity, so the
   coloured edge goes with the card. */
@media (max-width: 599.98px) {
  .sev-row, .sev-row--critical, .sev-row--caution, .sev-row--ungraded {
    background: none; border: none; border-bottom: 1px solid var(--rule); border-radius: 0;
  }
}
</style>
