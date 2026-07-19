<template>
  <div class="paper-bg">
    <div class="editorial-container editorial-container--narrow ink-rise">
      <EditorialHeader
        eyebrow="About MedGuard"
        title="A second set of eyes at the counter."
        size="display"
        rule
        lede="MedGuard is a reference tool for pharmacists. Enter the medicines in hand and it
              cross-checks them against published interaction data, showing what it finds, plainly,
              and always traced to its source."
      />

      <div class="editorial-prose mt-10">
        <h2>What it does</h2>
        <p>
          Enter the medicines a patient is taking, plus any new candidate, and MedGuard
          cross-references every pair against the interactions on record: the contraindications,
          the toxicities, and the quieter incompatibilities a busy counter can miss. Brand and
          generic names both resolve to the same drug, and each carries its ATC class.
        </p>

        <h2>How a lookup works</h2>
        <ol class="step-list">
          <li v-for="step in steps" :key="step.no">
            <span class="step-no mono-line">{{ step.no }}</span>
            <span>{{ step.text }}</span>
          </li>
        </ol>

        <h2>The one rule that shapes everything</h2>
        <ReferenceNote variant="block" />
        <p class="mt-4">
          Severity is decided once, by a fixed lookup against the source data, and read back
          unchanged at every layer. Nothing about how serious an interaction is comes from a
          model. That constraint is deliberate: it means a returned value can be checked against
          the published record, and it keeps MedGuard a reference, not a decision-maker.
        </p>

        <h2>Where the data comes from</h2>
        <p>
          Interactions come from the <strong>DDInter 2.0</strong> dataset (1,916 drugs and
          roughly 138,000 interactions), enriched through <strong>RxNorm and RxClass</strong>
          so brand names resolve to their generics and each drug carries its ATC class. Brand,
          generic, and casing all resolve to the same canonical record.
        </p>

        <h2>What MedGuard is not</h2>
        <ul>
          <li>It is not a clinical decision-maker. The pharmacist owns every decision.</li>
          <li>It is not a medical device, and it does not diagnose or prescribe.</li>
          <li>It does not invent severity, dosing, or advice; it reports what the source records.</li>
        </ul>

        <p class="prose-note">
          Coverage is reported, not assumed: the system currently resolves about 96.6% of drug
          and brand names through RxNorm. Where a name isn’t found, MedGuard says so rather than
          guessing.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const steps = [
  { no: '1', text: 'Add the medicines to check, by brand or generic name.' },
  { no: '2', text: 'Each name resolves to its canonical drug, with its ATC class.' },
  { no: '3', text: 'Cross-check every pair against the DDInter interaction set.' },
  { no: '4', text: 'Show each interaction with its severity, mechanism, and DDInter source.' },
]
</script>

<style scoped>
.step-list { list-style: none; padding: 0; margin: 0 0 16px; }
.step-list li {
  display: grid;
  grid-template-columns: 40px 1fr;
  gap: 14px;
  align-items: baseline;
  padding: 12px 0;
  border-top: 1px solid var(--rule);
}
.step-list li:last-child { border-bottom: 1px solid var(--rule); }
.step-no { color: var(--amber); font-size: 0.8rem; }
</style>
