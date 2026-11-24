<template>
  <div>
    <div class="page-narrow">
      <PageHeader
        title="A second set of eyes at the counter"
        description="MedGuard is a reference tool for pharmacists, doctors and nurses. Enter the medicines in hand and it checks them against published interaction data, then shows what it found and where each finding comes from."
      />

      <nav class="page-contents" aria-label="On this page">
        <ul>
          <li><a href="#what-it-does">What it does</a></li>
          <li><a href="#how-a-lookup-works">How a lookup works</a></li>
          <li><a href="#the-rule-behind-every-result">The rule behind every result</a></li>
          <li><a href="#where-the-data-comes-from">Where the data comes from</a></li>
          <li><a href="#what-medguard-is-not">What MedGuard is not</a></li>
        </ul>
      </nav>

      <div class="prose">
        <h2 id="what-it-does">What it does</h2>
        <p>
          Enter the medicines a patient takes, plus any new one, and MedGuard checks every pair
          against the interactions on record, including the minor ones a busy counter can miss.
          A brand name and a generic name find the same drug, and each drug shows its ATC class.
        </p>

        <h2 id="how-a-lookup-works">How a lookup works</h2>
        <ol class="step-list">
          <li v-for="step in steps" :key="step">{{ step }}</li>
        </ol>

        <h2 id="the-rule-behind-every-result">The rule behind every result</h2>
        <ReferenceNote variant="block" />
        <p class="mt-4">
          Severity is looked up once in the source data and passed on unchanged. No model
          decides how serious an interaction is. That way you can check any result against the
          published record, and MedGuard stays a reference rather than a decision-maker.
        </p>

        <h2 id="where-the-data-comes-from">Where the data comes from</h2>
        <p>
          Interactions come from <strong>DDInter 2.0</strong> (2,276 drugs and 295,164
          interactions): its published files, and its
          <a href="https://ddinter2.scbdd.com" target="_blank" rel="noopener">website</a> for the
          drug categories the files leave out. Every severity level is DDInter's own.
          <strong>RxNorm and RxClass</strong> supply each drug's generic name and ATC class, so
          a brand, a generic, or the same name in different capitals all find the same drug.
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
        <p class="prose-note">
          ATC codes are the Anatomical Therapeutic Chemical classification of the WHO
          Collaborating Centre for Drug Statistics Methodology, as RxClass supplies them.
        </p>
        <p>
          Brand names differ from country to country. RxNorm is a United States vocabulary, so
          its brands are American, which does not help someone holding a box bought in
          Singapore. Singapore brands come from the <strong>Health Sciences Authority</strong>’s
          register of therapeutic products, published on data.gov.sg. Each brand is stored with
          the country that registered it, and MedGuard always names that country.
        </p>
        <p class="prose-note">
          Contains information from the Listing of Registered Therapeutic Products accessed
          from data.gov.sg, published by the Health Sciences Authority of Singapore.
        </p>
        <p>
          The <strong>Philippine National Drug Formulary</strong> is the Department of Health’s
          list of essential medicines and the reference for government purchasing. MedGuard
          reads it from the formulary’s own data release and from its November 2022 list, says
          when a medicine is listed, and dates the medicines the Department’s circulars have
          added since, from each circular. The formulary names medicines, not brands.
          Philippine brands come from the FDA.
        </p>
        <p class="prose-note">
          Contains information from the Philippine National Drug Formulary data release
          (September 2026) and the Philippine National Formulary Essential Medicines List, 8th
          edition (as of November 02, 2022), Pharmaceutical Division, and from Department
          Circulars of the Department of Health, Republic of the Philippines, as published by
          the Health Technology Assessment Division.
        </p>
        <p>
          Philippine brands come from the <strong>Food and Drug Administration</strong>’s
          register of drug products, published on its Verification Portal. A registration means
          the FDA has authorised the product. It does not mean the product is on a pharmacy
          shelf today, so MedGuard says “registered in the Philippines” and never “sold”. To
          confirm a registration, search the
          <a href="https://verification.fda.gov.ph" target="_blank" rel="noopener noreferrer">FDA Verification Portal</a>.
        </p>
        <p class="prose-note">
          Contains information from the FDA Verification Portal, Food and Drug Administration,
          Republic of the Philippines, retrieved October 2026. The FDA has not reviewed or
          endorsed MedGuard.
        </p>
        <p>
          A US product’s page shows its <strong>US prescribing label</strong>’s boxed warning and
          storage text, and a medicine’s page shows the boxed warning from the latest label of its
          single-ingredient US products. The text is the label’s own, never summarised, and links
          to the full label on DailyMed. It is always marked as the US label: Philippine and
          Singapore labels may differ, and storage especially, since medicines for hotter climates
          are tested at 30°C.
        </p>
        <p class="prose-note">
          Data provided by the U.S. Food and Drug Administration, from the openFDA drug label API,
          retrieved November 2026. openFDA data is in the public domain. The FDA has not reviewed or
          endorsed MedGuard.
        </p>

        <p>Box photos are examples of the packaging, each credited beside it.</p>

        <h2 id="what-medguard-is-not">What MedGuard is not</h2>
        <ul>
          <li>It does not make clinical decisions. The healthcare professional makes every one.</li>
          <li>It is not a medical device. It does not diagnose or prescribe.</li>
          <li>It reports what the source records. It never makes up a severity, a dose or advice.</li>
        </ul>

        <p class="prose-note">
          RxNorm gives a generic name for 97.1% of drugs, and 69.2% have a brand in at least
          one country MedGuard covers. The rest keep their DDInter name and work the same way;
          you just cannot find them by brand. When MedGuard does not recognise a name, it says
          so instead of guessing.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

const steps = [
  'Add the medicines to check, by brand or generic name.',
  'MedGuard finds the drug behind each name, with its ATC class.',
  'It checks every pair against DDInter’s interactions.',
  'It shows each interaction with its severity and DDInter’s level.',
]
</script>

<style scoped>
.step-list { margin: 0 0 var(--space-4); padding-left: var(--space-5); }
</style>
