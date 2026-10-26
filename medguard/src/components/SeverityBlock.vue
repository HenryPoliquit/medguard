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
      <div v-if="interaction.class_name_1 || interaction.class_name_2" class="class-tags">
        <span v-if="interaction.class_name_1" class="class-tag mono-line">
          {{ name1 }} · {{ interaction.class_atc_1 }} {{ interaction.class_name_1 }}
        </span>
        <span v-if="interaction.class_name_2" class="class-tag mono-line">
          {{ name2 }} · {{ interaction.class_atc_2 }} {{ interaction.class_name_2 }}
        </span>
      </div>
    </div>
  </details>
</template>

<script setup>
// One interaction as a compact row: badge, pair and DDInter level, with the plain-language
// note and the drug classes behind the disclosure. The badge's label and form carry the
// severity, so it reads without colour; colour is reinforcement, never the only cue.
import { computed } from 'vue'
import { badgeFor, joinAnd } from '@/config/severity'

const props = defineProps({
  interaction: { type: Object, required: true },
  // Present now and absent from the previous check on this page visit.
  fresh: { type: Boolean, default: false },
  // Canonical name -> the name the reader picked it by (Aspirin for Acetylsalicylic acid).
  labels: { type: Object, default: () => ({}) },
})

const badge = computed(() => badgeFor(props.interaction))
const name1 = computed(() => props.labels[props.interaction.drug_1] || props.interaction.drug_1)
const name2 = computed(() => props.labels[props.interaction.drug_2] || props.interaction.drug_2)
const renamed = computed(() => name1.value !== props.interaction.drug_1 || name2.value !== props.interaction.drug_2)

// "Biogesic + Neozep · also inside Neozep": the pairs of entries that bring the two drugs
// together (`between`), then any entry holding both itself (`inside`). Left out when the
// only pair is the two drugs entered as themselves, which the line would just repeat.
const via = computed(() => {
  const { drug_1: a, drug_2: b } = props.interaction
  const between = props.interaction.between || []
  const inside = props.interaction.inside || []
  const nameOf = (n) => props.labels[n] || n
  const themselves = between.length === 1 && !inside.length
    && [a, b].sort().join('\u0001') === [...between[0]].sort().join('\u0001')
  if (!between.length || themselves) return ''
  return [
    ...between.map(([x, y]) => `${nameOf(x)} + ${nameOf(y)}`),
    ...(inside.length ? [`also inside ${joinAnd(inside)}`] : []),
  ].join(' · ')
})
</script>

<style scoped>
.sev-row {
  background: var(--surface-card);
  border: 1px solid var(--rule);
  border-left: 4px solid var(--rule);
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
  gap: 6px 10px;
  padding: 10px 14px;
  cursor: pointer;
  list-style: none;
}
.sev-row-head::-webkit-details-marker { display: none; }
.sev-pair { flex: 1 1 12rem; overflow-wrap: anywhere; }
.sev-pair-names { display: block; font-weight: 600; color: var(--ink); }
.sev-pair-ref,
.sev-pair-via { display: block; font-size: 0.8rem; color: var(--ink-muted); }
.sev-new {
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--brand-strong);
  background: var(--brand-tint);
  border: 1px solid var(--brand);
  padding: 0 5px;
}
.sev-level { font-size: var(--step-mono); color: var(--ink-muted); }
.fold-mark { color: var(--ink-muted); transition: transform var(--dur-base) var(--ease-out); }
.sev-row[open] .fold-mark { transform: rotate(90deg); }

.sev-row-body { padding: 0 14px 12px; }
.sev-note { font-size: 0.9rem; line-height: 1.5; color: var(--ink-muted); margin: 0 0 8px; }
.class-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.class-tag {
  font-size: 0.68rem;
  color: var(--ink-muted);
  border: 1px solid var(--rule);
  padding: 2px 7px;
}
</style>
