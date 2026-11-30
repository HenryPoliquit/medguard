<template>
  <div ref="root" class="readout" :class="{ 'is-updating': updating }">
    <!-- Hidden by CSS, not aria-hidden: none of it is decorative. -->
    <div class="print-only print-meta">
      <h2 class="print-title"><BrandMark :size="24" />MedGuard interaction check</h2>
      <p class="print-line">
        Produced {{ printedAt }}<span v-if="subjectCount">, {{ subjectCount }} {{ subjectCount === 1 ? 'medicine' : 'medicines' }}</span>
      </p>
      <p class="print-line">
        Source: DDInter 2.0. Every severity is looked up in that published data.
      </p>
      <p v-if="disclaimer" class="print-disclaimer">{{ disclaimer }}</p>
    </div>

    <!-- Always in the DOM so the change is announced. -->
    <p class="updating-line caption no-print" role="status">{{ updating ? 'Updating…' : '' }}</p>

    <div class="readout-body">
      <!-- An unrecognised drug is not a compatible one: it comes first and keeps the all-clear away. -->
      <div v-if="unresolved.length" class="warn-strip unresolved-strip" role="alert">
        ⚠ {{ words.unresolved(unresolved) }}
      </div>
      <!-- Not looked up either, so it keeps the all-clear away too. -->
      <div v-if="ambiguous.length" class="warn-strip ambiguous-strip" role="alert">
        ⚠ {{ words.ambiguous(ambiguous.map((a) => a.name)) }}
      </div>

      <!-- A classification, never a severity. -->
      <div v-if="sameIngredient.length" class="same-strip" role="status">
        <p v-for="s in sameIngredient" :key="s.drug" class="same-line">
          <strong><MedicineLink :name="s.drug" new-tab>{{ nameFor(s.drug) }}</MedicineLink></strong> {{ sameText(s) }}
        </p>
      </div>

      <template v-if="listed.length">
        <div v-if="isPhone" class="counts-pin no-print"><SeverityCounts :interactions="listed" /></div>
        <div class="summary-bar" role="status">
          <div class="summary-head">
            <h3 class="summary-title">
              {{ summary.total }} interaction{{ summary.total === 1 ? '' : 's' }} found
            </h3>
            <span v-if="subjectCount" class="caption">among {{ subjectCount }} medicines</span>
          </div>
          <SeverityCounts :interactions="listed" />
          <p v-if="summary.notGraded" class="ungraded-note">
            Not graded: DDInter lists an interaction for the pair but gives it no severity grade.
          </p>
          <p class="summary-source caption">
            Source: DDInter 2.0. Every severity is looked up in that published data.
          </p>
        </div>

        <div v-if="critical.length" class="row-group">
          <SeverityBlock
            v-for="it in critical"
            :key="pairKey(it)"
            :interaction="it"
            :fresh="fresh.has(pairKey(it))"
            :labels="labels"
          />
        </div>

        <!-- Never folded when they are the only findings: a closed fold reads as nothing found. -->
        <details v-if="caution.length && foldCautions" class="caution-fold" :open="!critical.length">
          <summary class="caution-summary">
            <span class="fold-mark" aria-hidden="true">▸</span>
            {{ cautionLabel }}
          </summary>
          <div class="row-group">
            <SeverityBlock
              v-for="it in caution"
              :key="pairKey(it)"
              :interaction="it"
              :fresh="fresh.has(pairKey(it))"
            :labels="labels"
            />
          </div>
        </details>
        <div v-else-if="caution.length" class="row-group">
          <SeverityBlock
            v-for="it in caution"
            :key="pairKey(it)"
            :interaction="it"
            :fresh="fresh.has(pairKey(it))"
            :labels="labels"
          />
        </div>
      </template>

      <!-- All-clear ONLY when every name resolved, every pair was checkable, and nothing else came back. -->
      <div
        v-else-if="allClear"
        class="cleared-panel"
        role="status"
      >
        <v-icon size="30" color="success" aria-hidden="true">{{ mdiCheckDecagram }}</v-icon>
        <div>
          <div class="cleared-title">{{ words.clearedTitle }}</div>
          <div class="cleared-sub">{{ lone ? words.clearedAlone(entries[0].ingredients.length) : words.clearedBody(subjectCount) }}</div>
        </div>
      </div>

      <!-- Not checkable: no row is evidence of nothing. No severity, never an all-clear. -->
      <div v-if="gaps.length" class="gap-panel" role="status">
        <h3 class="panel-title">{{ words.gapTitle }}</h3>
        <p class="panel-lede">{{ words.gap }}</p>
        <div v-for="p in gaps" :key="pairKey(p)" class="panel-row">
          <span class="sev-badge sev-badge--gap">Not checkable</span>
          <span class="panel-drugs"><MedicineLink :name="p.drug_1" new-tab>{{ nameFor(p.drug_1) }}</MedicineLink> + <MedicineLink :name="p.drug_2" new-tab>{{ nameFor(p.drug_2) }}</MedicineLink></span>
        </div>
      </div>

      <!-- Shared class: a different kind of finding, no severity, never worded as a warning. -->
      <div v-if="duplications.length" class="dup-panel" role="status">
        <h3 class="panel-title">Same drug class</h3>
        <p class="panel-lede">{{ words.duplication }}</p>
        <div v-for="d in duplications" :key="d.atc_code" class="panel-row">
          <span class="panel-drugs"><template v-for="(n, i) in d.drugs" :key="n"><MedicineLink :name="n" new-tab>{{ nameFor(n) }}</MedicineLink><template v-if="i < d.drugs.length - 1"> + </template></template></span>
          <span class="panel-class caption">{{ d.class_name }} ({{ d.atc_code }})</span>
        </div>
      </div>

      <!-- Pairs only inside one combination: its maker's, never counted with what the reader combined. -->
      <details v-if="groups.length" class="inside-fold" :open="!listed.length">
        <summary class="caution-summary">
          <span class="fold-mark" aria-hidden="true">▸</span>
          Only inside one combination
        </summary>
        <p class="panel-lede">{{ words.inside }}</p>
        <div v-for="g in groups" :key="g.product" class="inside-group">
          <h4 class="inside-product">{{ g.product }}</h4>
          <div class="row-group">
            <template v-for="p in g.pairs" :key="pairKey(p)">
              <SeverityBlock v-if="p.row" :interaction="p.row" :labels="labels" />
              <div v-else class="panel-row">
                <span v-if="p.gap" class="sev-badge sev-badge--gap">Not checkable</span>
                <span v-else class="sev-badge sev-badge--ok">
                  <v-icon size="14" aria-hidden="true">{{ compatible.icon }}</v-icon>
                  {{ compatible.label }}
                </span>
                <span class="panel-drugs"><MedicineLink :name="p.drug_1" new-tab>{{ nameFor(p.drug_1) }}</MedicineLink> + <MedicineLink :name="p.drug_2" new-tab>{{ nameFor(p.drug_2) }}</MedicineLink></span>
              </div>
            </template>
          </div>
        </div>
      </details>
    </div>
  </div>
</template>

<script setup>
import { useIsPhone } from '@/composables/useMedia'
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { mdiCheckDecagram } from '@mdi/js'
import BrandMark from '@/components/BrandMark.vue'
import MedicineLink from '@/components/MedicineLink.vue'
import { phName } from '@/util/phNames'
import SeverityBlock from '@/components/SeverityBlock.vue'
import SeverityCounts from '@/components/SeverityCounts.vue'
import {
  freshPairs, insideGroups, insideOnly, joinAnd, levelRank, loneCombination, pairKey, severityDisplay, severityRank, severitySummary,
} from '@/config/severity'

// One readout for /check and the shelf: the wording is data, the rules are code.
// DDInter's own caution, quoted from ddinter2.scbdd.com/terms/ (read 2026-11-25).
const DDINTER_CAUTION = 'As DDInter puts it, "the absence of an interaction does not necessarily mean no interactions exist."'
const TONE = {
  pharmacist: {
    unresolved: (n) =>
      `Not in the reference data: ${n.join(', ')}. ${n.length === 1 ? 'It was' : 'They were'} not `
      + 'checked, which is not the same as being safe. Check the spelling, or pick from the list.',
    clearedTitle: 'No interactions found.',
    clearedBody: (n) =>
      `No recorded interaction among these ${n} medicines in the reference data. ${DDINTER_CAUTION}`,
    clearedAlone: (k) => `No recorded interaction between its ${k} ingredients in the reference data. ${DDINTER_CAUTION}`,
    duplication:
      'These medicines share a drug class. That is not an interaction, and it is not graded. '
      + 'Many such pairs are normal in practice. It is shown so you can see the overlap.',
    gapTitle: 'Not checkable in this dataset',
    gap:
      'DDInter holds no interaction data for the drugs in these pairs, in its files or on its '
      + 'website, so they could not be looked up. This does not mean they can be given '
      + 'together. Check another reference for these pairs.',
    ambiguous: (n) =>
      `Matches several products: ${n.join(', ')}. ${n.length === 1 ? 'It was' : 'They were'} not `
      + 'checked. Pick the product you mean from the list.',
    inside: 'Pairs inside a single combination product, put together by its maker.',
  },
  patient: {
    unresolved: (n) =>
      `Not checked, because ${n.length === 1 ? 'this is' : 'these are'} not in the reference `
      + `data: ${n.join(', ')}. That does not mean ${n.length === 1 ? 'it is' : 'they are'} safe.`,
    clearedTitle: 'No interaction recorded.',
    clearedBody: () =>
      'No interaction is recorded between the medicines on your list. That is what the data '
      + 'says, not a clearance. It does not take into account your doses, your health '
      + 'conditions, or anything you take that is not on this list.',
    clearedAlone: () =>
      'No interaction is recorded between the ingredients of this medicine. That is what the '
      + 'data says, not a clearance. It does not take into account your doses, your health '
      + 'conditions, or anything you take that is not on this list.',
    duplication:
      'Some of your medicines belong to the same drug class. This is not a warning and has no '
      + 'severity, but it is worth mentioning to your pharmacist.',
    gapTitle: 'These pairs could not be checked',
    gap:
      'The reference data does not cover these combinations, so nothing was looked up for '
      + 'them. That does not mean they are safe together. Ask your pharmacist about these.',
    ambiguous: (n) =>
      `Not checked, because ${n.length === 1 ? 'this matches' : 'these match'} several products: `
      + `${n.join(', ')}. Pick the one you take from the list.`,
    inside: 'Pairs inside one of your medicines, put together by its maker.',
  },
}

const props = defineProps({
  interactions: { type: Array, default: () => [] },
  unresolved: { type: Array, default: () => [] },
  duplications: { type: Array, default: () => [] },
  // The absence of a lookup, not the result of one.
  unpublished: { type: Array, default: () => [] },
  // Wording only; never let it switch a rule.
  tone: { type: String, default: 'pharmacist' },
  subjectCount: { type: Number, default: 0 },
  foldCautions: { type: Boolean, default: false },
  // It travels with the findings on paper, because the sheet is what gets kept.
  disclaimer: { type: String, default: '' },
  // The last result stays, dimmed, so the page does not collapse under the reader.
  updating: { type: Boolean, default: false },
  labels: { type: Object, default: () => ({}) },
  sameIngredient: { type: Array, default: () => [] },
  ambiguous: { type: Array, default: () => [] },
  entries: { type: Array, default: () => [] },
})

const nameFor = (n) => props.labels[n] || phName(n)
const compatible = severityDisplay.compatible

function sameText(s) {
  const others = s.entries.filter((e) => e !== s.drug)
  return others.length < s.entries.length ? `is also in ${joinAnd(others)}.` : `is in ${joinAnd(s.entries)}.`
}

const listed = computed(() => props.interactions.filter((r) => !insideOnly(r)))
const gaps = computed(() => props.unpublished.filter((p) => !insideOnly(p)))
const groups = computed(() => insideGroups(props.entries, props.interactions, props.unpublished))
const allClear = computed(() => !props.interactions.length && !props.unresolved.length
  && !props.ambiguous.length && !props.unpublished.length && !props.sameIngredient.length)

// Captured once: a clock that ticks after printing would date the paper wrongly.
const printedAt = new Date().toLocaleString('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

const words = computed(() => TONE[props.tone] || TONE.pharmacist)
const lone = computed(() => loneCombination(props.entries))
const summary = computed(() => severitySummary(listed.value))
// Never "non-critical": an ungraded pair is not known to be.
const cautionLabel = computed(() => {
  const c = severitySummary(caution.value)
  return [c.caution && `${c.caution} Caution`, c.notGraded && `${c.notGraded} Not graded`]
    .filter(Boolean).join(', ')
})

// Most severe first (rank 0 = critical); the shelf once had this inverted.
const ranked = computed(() =>
  [...listed.value].sort((a, b) =>
    severityRank(a.severity) - severityRank(b.severity) || levelRank(a.level) - levelRank(b.level)),
)
const critical = computed(() => ranked.value.filter((i) => i.severity === 'critical'))
const caution = computed(() => ranked.value.filter((i) => i.severity !== 'critical'))

// "New" only means something against a result already seen.
const fresh = ref(new Set())
watch(listed, (next, prev) => {
  fresh.value = freshPairs(prev, next)
})

const root = ref(null)
let reopened = []
function openForPrint() {
  reopened = [...(root.value?.querySelectorAll('details:not([open])') ?? [])]
  for (const d of reopened) d.open = true
}
function closeAfterPrint() {
  for (const d of reopened) d.open = false
  reopened = []
}
onMounted(() => {
  window.addEventListener('beforeprint', openForPrint)
  window.addEventListener('afterprint', closeAfterPrint)
})
onUnmounted(() => {
  window.removeEventListener('beforeprint', openForPrint)
  window.removeEventListener('afterprint', closeAfterPrint)
})

const isPhone = useIsPhone()
</script>

<style scoped>
.readout { position: relative; }
.updating-line { position: absolute; top: -1.75rem; right: 0; margin: 0; color: var(--ink-muted); }
.readout-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  transition: opacity var(--dur-fast) var(--ease-out);
}
.readout.is-updating .readout-body { opacity: 0.55; }

.ungraded-note { margin: var(--space-2) 0 0; font-size: var(--step-caption); color: var(--ink-muted); }
.print-meta { border-bottom: 1px solid var(--ink); padding-bottom: var(--space-3); margin-bottom: var(--space-2); }
.print-title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-body);
  font-size: var(--step-section);
  margin: 0 0 var(--space-1);
}
.print-line { font-size: var(--step-caption); color: var(--ink-muted); margin: 0 0 var(--space-1); }
.print-disclaimer {
  font-size: var(--step-caption);
  line-height: 1.45;
  margin: var(--space-2) 0 0;
  padding: var(--space-2) var(--space-2);
  border: 1px solid var(--ink);
}

.unresolved-strip { line-height: 1.5; }

.summary-bar {
  display: grid;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-4);
  background: var(--surface-panel);
  border: 1px solid var(--rule);
  border-radius: var(--radius-lg);
}
.summary-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.summary-title { font-family: var(--font-body); font-size: var(--step-body); font-weight: 700; margin: 0; }
.summary-source { margin: 0; }

.row-group { display: flex; flex-direction: column; gap: var(--space-2); }

.caution-fold { border-top: 1px solid var(--rule); padding-top: var(--space-3); }
.caution-summary {
  cursor: pointer;
  font-family: var(--font-body);
  font-size: var(--step-caption);
  font-weight: 600;
  color: var(--ink-muted);
  list-style: none;
  margin-bottom: var(--space-3);
}
.caution-summary::-webkit-details-marker { display: none; }
.caution-summary:hover { color: var(--ink); }
.fold-mark { display: inline-block; transition: transform var(--dur-base) var(--ease-out); margin-right: var(--space-2); }
.caution-fold[open] > .caution-summary .fold-mark,
.inside-fold[open] > .caution-summary .fold-mark { transform: rotate(90deg); }

.same-strip {
  padding: var(--space-3) var(--space-4);
  background: var(--surface-card);
  border: 1px solid var(--rule);
  border-left: 4px solid var(--ink);
  border-radius: var(--radius);
}
.same-line { margin: 0; line-height: 1.5; }
.same-line + .same-line { margin-top: var(--space-1); }

.inside-fold { border-top: 1px solid var(--rule); padding-top: var(--space-3); }
.inside-group + .inside-group { margin-top: var(--space-4); }
.inside-product { font-family: var(--font-body); font-size: var(--step-small); font-weight: 700; margin: 0 0 var(--space-2); }

.cleared-panel {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-4);
  background: var(--sev-ok-tint);
  border: 1px solid var(--sev-ok-text);
  border-radius: var(--radius-lg);
}
.cleared-title { font-family: var(--font-body); font-size: var(--step-body); font-weight: 700; color: var(--ink); }
.cleared-sub { color: var(--ink-muted); font-size: var(--step-small); margin-top: var(--space-1); }

.gap-panel,
.dup-panel { padding: var(--space-4) var(--space-4); background: var(--surface-card); border: 1px solid var(--rule); border-radius: var(--radius); }
.gap-panel { border-left: 4px solid var(--sev-gap); }
.dup-panel { border-left: 4px solid var(--rule); }
.panel-title { font-family: var(--font-body); font-size: var(--step-body); font-weight: 700; margin: 0 0 var(--space-2); }
.panel-lede { color: var(--ink-muted); font-size: var(--step-small); margin: 0 0 var(--space-3); line-height: 1.5; }
.panel-row {
  display: flex;
  align-items: center;
  gap: var(--space-2) var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-2) 0;
  border-top: 1px solid var(--rule);
}
.panel-drugs { font-weight: 600; overflow-wrap: anywhere; }
.panel-class { color: var(--ink-muted); font-size: var(--step-caption); margin-left: auto; }
@media (max-width: 599.98px) {
  .readout-body { gap: var(--space-3); }
  .counts-pin {
    position: sticky; top: var(--v-layout-top); z-index: 2;
    margin-inline: calc(-1*var(--space-4)); padding: var(--space-2) var(--space-4);
    background: var(--surface-card); border-block: 1px solid var(--rule);
  }
  .summary-bar { gap: var(--space-1); padding: 0; background: none; border: none; border-radius: 0; }
  .summary-bar :deep(.sev-counts) { display: none; }
  .row-group { gap: 0; margin-inline: calc(-1*var(--space-4)); border-top: 1px solid var(--rule); }
  .caution-summary { min-height: var(--control-small); margin-bottom: var(--space-2); font-size: var(--step-small); }
  .same-strip { border: none; background: var(--surface-panel); }
  .gap-panel, .dup-panel { border-left-width: 1px; }
}
</style>
