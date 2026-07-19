<template>
  <div class="paper-bg">
    <div class="editorial-container editorial-container--narrow ink-rise">
      <EditorialHeader
        eyebrow="Privacy"
        :meta="`Last revised ${today}`"
        title="How MedGuard handles data."
        size="display"
        rule
        lede="MedGuard holds no patient records. This page sets out the little data it does
              handle, and why, under the Data Privacy Act of 2012 (Republic Act No. 10173)."
      />

      <div class="editorial-prose mt-10">
        <h2>What this covers</h2>
        <p>
          MedGuard is a pharmacist-facing reference tool over public drug-interaction data. It
          does not collect or store patient names, medications, or any health record. The only
          personal data it handles is a pharmacist’s sign-in account (an email address), managed
          by Firebase Authentication. The medicines typed into a check are used to run that
          lookup and are not stored.
        </p>

        <h2>Lawful basis and minimisation</h2>
        <p>
          Personal data is kept to the minimum needed to run: an authenticated account for
          access control, and nothing more. Interaction lookups are transient, preferred to
          storing identifiable data, and the reference dataset itself carries no personal
          information.
        </p>

        <h2>Security</h2>
        <ul>
          <li>Every data API route requires a verified sign-in; unauthenticated requests are refused.</li>
          <li>Traffic runs over HTTPS, with standard security headers and request rate limiting.</li>
          <li>Database credentials are rotated before any shared or deployed environment.</li>
          <li>Interaction and drug data is read-only public reference data; it holds no personal information.</li>
        </ul>

        <h2>Retention</h2>
        <p>
          There are no patient records to retain. Sign-in accounts are held only for as long as
          access is needed and are managed through Firebase. A deployment that later chose to
          store clinical records would set a retention period in keeping with RA 10173.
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
