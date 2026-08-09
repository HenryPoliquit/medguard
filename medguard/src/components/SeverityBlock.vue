<template>
  <div class="severity-block" :class="display.blockClass">
    <div class="severity-head">
      <v-icon :color="display.color" aria-hidden="true">{{ display.icon }}</v-icon>
      <h4 class="severity-pair">{{ left }} <span class="amp">+</span> {{ right }}</h4>
      <span class="severity-tag mono-line">{{ display.label }}</span>
    </div>

    <!-- Plain-language line (drug-reference style): what this severity means. -->
    <p class="severity-note">{{ display.note }}</p>

    <div v-if="interaction.class_name_1 || interaction.class_name_2" class="class-tags">
      <span v-if="interaction.class_name_1" class="class-tag mono-line">
        {{ interaction.drug_1 }} · {{ interaction.class_atc_1 }} {{ interaction.class_name_1 }}
      </span>
      <span v-if="interaction.class_name_2" class="class-tag mono-line">
        {{ interaction.drug_2 }} · {{ interaction.class_atc_2 }} {{ interaction.class_name_2 }}
      </span>
    </div>

    <dl class="severity-detail">
      <div><dt>Severity</dt><dd>{{ display.label }}</dd></div>
      <div><dt>DDInter level</dt><dd>{{ interaction.level }}</dd></div>
      <!-- No Mechanism row: DDInter's bulk export carries no per-pair mechanism, so
           the API no longer returns the field. Re-add if that data is ever sourced. -->
      <div><dt>Source</dt><dd class="mono-line">DDInter 2.0</dd></div>
    </dl>
  </div>
</template>

<script setup>
// Renders one interaction. The shape (icon) + text label carry the severity so it
// reads without colour; the colour is redundant reinforcement, never the only cue.
import { computed } from 'vue'
import { severityFor } from '@/config/severity'

const props = defineProps({
  interaction: { type: Object, required: true },
  left: { type: String, required: true },  // active-regimen drug
  right: { type: String, required: true }, // candidate drug
})

const display = computed(() => severityFor(props.interaction.severity))
</script>

<style scoped>
/* Base .severity-block / .warn / .danger live in medguard.css. */
.severity-head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}
.severity-pair {
  font-family: var(--font-display);
  font-size: 1.1rem;
  font-weight: 450;
  margin: 0;
  flex: 1;
}
.severity-pair .amp { color: var(--amber); font-style: italic; }
.severity-tag {
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: 3px 10px;
  color: var(--paper-warm);
  background: var(--moss);
  white-space: nowrap;
}
.severity-block.danger .severity-tag { background: var(--crimson); }
.severity-block.warn .severity-tag { background: var(--amber); }
.severity-block:not(.warn):not(.danger) .severity-tag { background: var(--moss); }

.severity-note {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 0.95rem;
  line-height: 1.45;
  color: var(--ink-soft);
  margin: 0 0 10px;
}

.class-tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 4px; }
.class-tag {
  font-size: 0.62rem;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  border: 1px solid var(--ink-mute);
  padding: 2px 7px;
}

.severity-detail { margin: 0; display: grid; gap: 8px; }
.severity-detail > div { display: grid; grid-template-columns: 110px 1fr; gap: 14px; }
.severity-detail dt {
  font-family: var(--font-body);
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-mute);
  padding-top: 3px;
}
.severity-detail dd {
  margin: 0;
  font-size: 0.95rem;
  line-height: 1.5;
  color: var(--ink);
}
</style>
