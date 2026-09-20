<template>
  <div class="readout">
    <!-- Print only. A sheet outlives the screen it came from and is the artefact most
         likely to be read later as authoritative, so it states when it was produced, what
         it was produced from, and what it is not. Screen readers see it too — it is
         hidden by CSS, not by aria-hidden, because none of it is decorative. -->
    <div class="print-only print-meta">
      <h2 class="print-title">MedGuard — interaction check</h2>
      <p class="print-line">
        Produced {{ printedAt }}<span v-if="subjectCount"> · {{ subjectCount }} medicines</span>
      </p>
      <p class="print-line">
        Source: DDInter 2.0. Every severity is a fixed lookup against that published data,
        never generated advice.
      </p>
      <p v-if="disclaimer" class="print-disclaimer">{{ disclaimer }}</p>
    </div>

    <!-- A name the reference data doesn't contain was never checked. It comes FIRST, and
         it never lets the all-clear panel stand in for it: an unrecognised drug is not a
         compatible one, and the two are opposite clinical answers. -->
    <div v-if="unresolved.length" class="warn-strip mono-line unresolved-strip" role="alert">
      ⚠ {{ words.unresolved(unresolved) }}
    </div>

    <template v-if="interactions.length">
      <div class="results-summary paper-card" role="status">
        <div class="results-summary-head">
          <h3 class="results-title">
            {{ summary.total }} interaction{{ summary.total === 1 ? '' : 's' }} found
          </h3>
          <span v-if="subjectCount" class="mono-line">among {{ subjectCount }} medicines</span>
        </div>
        <!-- Chips carry the severity's own colour on BOTH surfaces. They used to be
             unstyled here and coloured on the other one, which is the drift this
             component exists to end. -->
        <div class="severity-counts">
          <span v-if="summary.critical" class="count-chip count-critical">
            {{ summary.critical }} Critical
          </span>
          <span v-if="summary.caution" class="count-chip count-caution">
            {{ summary.caution }} Caution
          </span>
        </div>
      </div>

      <!-- Criticals are always shown and always first. -->
      <div v-if="critical.length" class="crit-group">
        <SeverityBlock
          v-for="(it, i) in critical"
          :key="`c${i}`"
          :interaction="it"
          :left="it.drug_1"
          :right="it.drug_2"
        />
      </div>

      <!-- Cautions. Folded only where the caller asks for it, and never folded when they
           are the only findings — hiding the entire answer behind a disclosure triangle
           would read as "nothing found". -->
      <details v-if="caution.length && foldCautions" class="caution-fold" :open="!critical.length">
        <summary class="caution-summary">
          <span class="fold-mark" aria-hidden="true">▸</span>
          {{ caution.length }} caution interaction{{ caution.length === 1 ? '' : 's' }}
        </summary>
        <SeverityBlock
          v-for="(it, i) in caution"
          :key="`w${i}`"
          :interaction="it"
          :left="it.drug_1"
          :right="it.drug_2"
        />
      </details>
      <template v-else>
        <SeverityBlock
          v-for="(it, i) in caution"
          :key="`w${i}`"
          :interaction="it"
          :left="it.drug_1"
          :right="it.drug_2"
        />
      </template>
    </template>

    <!-- All-clear ONLY when every name resolved AND every pair could actually be looked
         up. An unresolved name and an unpublishable pair are different reasons for the
         same thing: part of this set was never checked, so a green panel beside either
         would contradict it. -->
    <div
      v-else-if="!unresolved.length && !unpublished.length"
      class="cleared-panel paper-card"
      role="status"
    >
      <v-icon size="34" color="success" aria-hidden="true">{{ mdiCheckDecagram }}</v-icon>
      <div>
        <div class="cleared-title">{{ words.clearedTitle }}</div>
        <div class="cleared-sub">{{ words.clearedBody(subjectCount) }}</div>
      </div>
    </div>

    <!-- Not checkable. DDInter publishes no bulk file for four ATC categories, so when both
         drugs of a pair sit inside them the absence of a row is evidence of nothing. It sits
         outside the chain above for the same reason the duplication panel does: it is not an
         interaction and carries NO severity. Amber, never crimson, and never worded as an
         all-clear — this is the one finding a reader is most likely to mistake for one. -->
    <div v-if="unpublished.length" class="gap-panel paper-card" role="status">
      <h3 class="dup-title">{{ words.gapTitle }}</h3>
      <p class="dup-lede">{{ words.gap }}</p>
      <div v-for="(p, i) in unpublished" :key="`g${i}`" class="dup-row">
        <span class="dup-drugs">{{ p.drug_1 }} + {{ p.drug_2 }}</span>
        <span class="dup-class mono-line">not published in this dataset</span>
      </div>
    </div>

    <!-- Shared drug class. Deliberately outside the chain above: a different kind of
         finding, it carries NO severity, and it shows whether or not any interaction was
         found. Amber, never crimson, and never worded as a warning about safety. -->
    <div v-if="duplications.length" class="dup-panel paper-card" role="status">
      <h3 class="dup-title">Same drug class</h3>
      <p class="dup-lede">{{ words.duplication }}</p>
      <div v-for="d in duplications" :key="d.atc_code" class="dup-row">
        <span class="dup-drugs">{{ d.drugs.join(' + ') }}</span>
        <span class="dup-class mono-line">{{ d.class_name }} ({{ d.atc_code }})</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { mdiCheckDecagram } from '@mdi/js'
import SeverityBlock from '@/components/SeverityBlock.vue'
import { severitySummary, severityRank } from '@/config/severity'

// One readout for both surfaces that show interaction findings: the pharmacist's /check
// and the patient's /dashboard. They render the SAME envelope — { interactions,
// unresolved, duplications } — and used to do it through separately written markup, which
// had already drifted twice: the count chips lost their severity colour on one side, and
// the ranking was inverted on the other.
//
// What differs between the two is WORDING, not rules. So the wording is data and the
// rules are code.
const TONE = {
  pharmacist: {
    unresolved: (n) =>
      `Not in the reference data: ${n.join(', ')}. ${n.length === 1 ? 'It was' : 'They were'} not `
      + 'cross-checked, which is not the same as being safe. Check the spelling, or pick from the list.',
    clearedTitle: 'No interactions found.',
    clearedBody: (n) =>
      `No recorded interaction among these ${n} medicines in the reference data.`,
    duplication:
      'These medicines share a classification. That is not an interaction and it is not '
      + 'graded. Several are entirely normal in practice; it is shown so the overlap is visible.',
    gapTitle: 'Not checkable in this dataset',
    gap:
      'DDInter publishes no data file for the ATC categories both drugs in these pairs belong '
      + 'to, so no lookup of them was possible. This is not a finding that they can be given '
      + 'together — consult another reference for these.',
  },
  patient: {
    unresolved: (n) =>
      `Not checked, because ${n.length === 1 ? 'this is' : 'these are'} not in the reference `
      + `data: ${n.join(', ')}. That is not a finding that ${n.length === 1 ? 'it is' : 'they are'} safe.`,
    clearedTitle: 'No interaction recorded.',
    clearedBody: () =>
      'No interaction is recorded between the medicines on your list. That is a finding from '
      + 'the data, not a clearance — it does not account for your doses, your conditions, or '
      + 'anything you take that is not listed here.',
    duplication:
      'Some of your medicines belong to the same class. This is not a severity and not a '
      + 'warning — it is worth mentioning to your pharmacist.',
    gapTitle: 'These pairs could not be checked',
    gap:
      'The reference data does not cover these combinations at all, so nothing was looked up '
      + 'for them. That is not a finding that they are safe together. Ask your pharmacist '
      + 'about these specifically.',
  },
}

const props = defineProps({
  interactions: { type: Array, default: () => [] },
  unresolved: { type: Array, default: () => [] },
  duplications: { type: Array, default: () => [] },
  // Pairs whose absence carries no information, because the source publishes no file that
  // could have held them. Held apart from `interactions` for the same reason `unresolved`
  // is: it is the absence of a lookup, not the result of one.
  unpublished: { type: Array, default: () => [] },
  // Wording only. Never let this switch a RULE — that is the whole point of the split.
  tone: { type: String, default: 'pharmacist' },
  // How many medicines were checked, for "among N medicines". Omit to leave it out.
  subjectCount: { type: Number, default: 0 },
  // The checker folds cautions away so criticals dominate a triage glance; the patient
  // shelf is short enough to show whole.
  foldCautions: { type: Boolean, default: false },
  // Printed at the top of the sheet. The screen shows this through ReferenceNote; on
  // paper it has to travel with the findings, because the sheet is what gets kept.
  disclaimer: { type: String, default: '' },
})

// Captured once per render rather than reactively: a sheet records when it was produced,
// and a clock that ticks after printing would date the paper wrongly.
const printedAt = new Date().toLocaleString('en-GB', {
  day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
})

const words = computed(() => TONE[props.tone] || TONE.pharmacist)
const summary = computed(() => severitySummary(props.interactions))

// Most severe FIRST, in one place. rank is 0 = critical, 1 = caution, so the comparator
// ascends. Getting this backwards is the same trap the backend documents for
// `ORDER BY i.severity`, and the patient dashboard had it inverted — sorting descending
// under a comment that said "Criticals first", so a non-clinician saw cautions above
// criticals.
const ranked = computed(() =>
  [...props.interactions].sort((a, b) => severityRank(a.severity) - severityRank(b.severity)),
)
const critical = computed(() => ranked.value.filter((i) => i.severity === 'critical'))
const caution = computed(() => ranked.value.filter((i) => i.severity !== 'critical'))
</script>

<style scoped>
.readout { display: flex; flex-direction: column; gap: 18px; }

/* Shown only by the @media print block in medguard.css. */
.print-meta { border-bottom: 1px solid var(--ink); padding-bottom: 10px; margin-bottom: 6px; }
.print-title { font-family: var(--font-display); font-size: 1.3rem; margin: 0 0 4px; }
.print-line { font-size: 0.78rem; color: var(--ink-soft); margin: 0 0 2px; }
.print-disclaimer {
  font-size: 0.76rem;
  line-height: 1.45;
  margin: 8px 0 0;
  padding: 6px 8px;
  border: 1px solid var(--ink);
}

.unresolved-strip { line-height: 1.5; }

.results-summary { padding: 16px 18px; }
.results-summary-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.results-title {
  font-family: var(--font-display);
  font-size: 1.15rem;
  margin: 0;
}
.severity-counts { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
.count-chip {
  font-family: var(--font-mono);
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 2px 8px;
  border: 1px solid var(--rule);
}
.count-critical { border-color: var(--crimson); color: var(--crimson); }
.count-caution { border-color: var(--amber); color: var(--ink-soft); }

.crit-group { display: flex; flex-direction: column; gap: 14px; }

.caution-fold { border-top: 1px solid var(--rule); padding-top: 12px; }
.caution-summary {
  cursor: pointer;
  font-family: var(--font-mono);
  font-size: 0.75rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-mute);
  list-style: none;
  margin-bottom: 12px;
}
.caution-summary::-webkit-details-marker { display: none; }
.fold-mark { display: inline-block; transition: transform 0.2s ease; margin-right: 6px; }
details[open] .fold-mark { transform: rotate(90deg); }

.cleared-panel { display: flex; align-items: center; gap: 16px; padding: 18px; }
.cleared-title { font-family: var(--font-display); font-size: 1.1rem; }
.cleared-sub { color: var(--ink-soft); font-size: 0.9rem; margin-top: 2px; }

.dup-panel,
.gap-panel { padding: 16px 18px; border-left: 3px solid var(--amber); }
.dup-title { font-family: var(--font-display); font-size: 1rem; margin: 0 0 6px; }
.dup-lede { color: var(--ink-soft); font-size: 0.88rem; margin: 0 0 10px; line-height: 1.5; }
.dup-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 6px 0;
  border-top: 1px solid var(--rule);
}
.dup-drugs { font-weight: 600; }
.dup-class { color: var(--ink-mute); font-size: 0.78rem; }
</style>
