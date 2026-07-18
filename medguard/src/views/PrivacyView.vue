<template>
  <div class="paper-bg">
    <div class="editorial-container editorial-container--narrow ink-rise">
      <EditorialHeader
        eyebrow="§ Privacy"
        :meta="`Last revised ${today}`"
        title="How MedGuard handles data."
        size="display"
        rule
        lede="Patient and medication records are sensitive. This page sets out what MedGuard
              collects, why, and the care taken with it under the Data Privacy Act of 2012
              (Republic Act No. 10173)."
      />

      <div class="editorial-prose mt-10">
        <h2>What this covers</h2>
        <p>
          MedGuard is a pharmacist-facing reference tool. Two kinds of information pass through
          it: patient records (name, age, address, contact number, national identifier) and the
          medication ledger tied to each patient. During development, every record is synthetic
          demo data; no real patient information is used.
        </p>

        <h2>Lawful basis and minimisation</h2>
        <p>
          Where MedGuard is used with real records, processing rests on a lawful basis under RA
          10173 and is kept to the minimum needed to check interactions. A transient lookup is
          preferred to storing identifiable data whenever it will do the job. Fields that a task
          doesn’t need are not collected for it.
        </p>

        <h2>Security</h2>
        <ul>
          <li>Every API route requires a verified sign-in; unauthenticated requests are refused.</li>
          <li>Traffic runs over HTTPS, with standard security headers and request rate limiting.</li>
          <li>Database credentials are rotated before any shared or deployed environment.</li>
          <li>Interaction data is read-only reference data; it holds no patient information.</li>
        </ul>

        <h2>Retention</h2>
        <p>
          Demo records live only as long as the demonstration needs them and are reproducible
          from seed scripts. A deployment handling real data would set a retention period in
          keeping with RA 10173 and delete records once that period lapses.
        </p>

        <h2>Consent and responsibility</h2>
        <p>
          MedGuard supports a pharmacist’s judgement; it does not replace it. The pharmacist
          remains responsible for obtaining any consent the law requires and for every clinical
          decision. Severity values are a fixed lookup against published data, never generated
          advice.
        </p>

        <h2>Your rights</h2>
        <p>
          Under RA 10173, a data subject has the right to be informed, to access and correct
          their data, to object to processing, and to lodge a complaint with the National
          Privacy Commission. Requests about data held in a MedGuard deployment go to the
          operator of that deployment.
        </p>

        <h2>Contact</h2>
        <p>
          Questions about this page can go to
          <a :href="`mailto:${site.contactEmail}`">{{ site.contactEmail }}</a>.
        </p>

        <p class="prose-note">
          This notice describes MedGuard as a project. A live clinical deployment would be
          accompanied by the operating institution’s own privacy notice, which governs in case
          of any conflict.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import EditorialHeader from '@/components/EditorialHeader.vue'
import { site } from '@/config/site'
import { useEditorialDate } from '@/composables/useEditorialDate'

const { long: today } = useEditorialDate()
</script>
