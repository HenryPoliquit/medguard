<template>
  <div>
    <div class="editorial-container editorial-container--narrow">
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
          Interactions come from <strong>DDInter 2.0</strong> (2,276 drugs and 295,131
          interactions): its published files, and its
          <a href="https://ddinter2.scbdd.com" target="_blank" rel="noopener">website</a> for the
          drug categories the files leave out. Every level is DDInter's own. The data is enriched
          through <strong>RxNorm and RxClass</strong>
          so brand names resolve to their generics and each drug carries its ATC class. Brand,
          generic, and casing all resolve to the same canonical record.
        </p>
        <p class="prose-note">
          DDInter 2.0, its files and its website alike, is used under the Creative Commons
          Attribution-NonCommercial-ShareAlike 4.0 licence that covers its published data.
        </p>
        <p class="prose-note">
          This product uses publicly available data courtesy of the U.S. National Library of
          Medicine (NLM), National Institutes of Health, Department of Health and Human
          Services; NLM is not responsible for the product and does not endorse or recommend
          this or any other product.
        </p>
        <p>
          Brand names are <strong>national</strong>. RxNorm is a United States vocabulary, so
          the brands it supplies are American — which is no use to someone holding a box bought
          in Singapore. Singapore brands come from the
          <strong>Health Sciences Authority</strong>’s register of registered therapeutic
          products, published through data.gov.sg. Each brand is recorded against the country
          that registered it, and MedGuard says which.
        </p>
        <p class="prose-note">
          Contains information from the Listing of Registered Therapeutic Products accessed
          from data.gov.sg, published by the Health Sciences Authority of Singapore.
        </p>
        <p>
          Whether a medicine is on the <strong>Philippine National Drug Formulary</strong>,
          the Department of Health’s list of essential medicines and the reference for
          government procurement, comes from the formulary’s own data release. Compare says
          so when the formulary lists a medicine on its own. The formulary names medicines,
          not brands; Philippine brands come from the FDA, below.
        </p>
        <p class="prose-note">
          Contains information from the Philippine National Drug Formulary data release
          (September 2026), Pharmaceutical Division, Department of Health, Republic of the
          Philippines.
        </p>
        <p>
          Philippine brands come from the <strong>Food and Drug Administration</strong>’s
          register of drug products, as published on its Verification Portal. A registration
          means the FDA has authorised the product; it does not mean the product is on a
          pharmacy shelf today, so MedGuard says “registered in the Philippines”, never
          “sold”. To confirm a registration, search the
          <a href="https://verification.fda.gov.ph" target="_blank" rel="noopener noreferrer">FDA Verification Portal</a>.
        </p>
        <p class="prose-note">
          Contains information from the FDA Verification Portal, Food and Drug Administration,
          Republic of the Philippines, retrieved October 2026. The FDA has not reviewed or
          endorsed MedGuard.
        </p>

        <h2>What MedGuard is not</h2>
        <ul>
          <li>It is not a clinical decision-maker. The pharmacist owns every decision.</li>
          <li>It is not a medical device, and it does not diagnose or prescribe.</li>
          <li>It does not invent severity, dosing, or advice; it reports what the source records.</li>
        </ul>

        <p class="prose-note">
          Coverage is reported, not assumed. RxNorm resolves a generic name for 98.6% of drugs,
          and 72.7% have a brand in at least one country MedGuard covers; the rest carry their
          DDInter name and work normally, they simply cannot be found by brand. Where a name
          isn’t found at all, MedGuard says so rather than guessing.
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
  { no: '4', text: 'Show each interaction with its severity and its DDInter level.' },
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
.step-no { color: var(--brand); font-size: 0.8rem; }
</style>
