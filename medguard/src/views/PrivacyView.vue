<template>
  <div>
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="Privacy"
        :meta="`Last revised ${today}`"
        title="How MedGuard handles data."
        size="display"
        rule
        lede="MedGuard now holds a small amount of health data: the medicines a signed-in
              user records. This page sets out exactly what is stored, why, and how to erase
              it, under the Data Privacy Act of 2012 (Republic Act No. 10173)."
      />

      <div class="editorial-prose mt-10">
        <h2>What is stored</h2>
        <p>
          Two things, and nothing else. Your <strong>account</strong>: the email address you
          signed in with, managed by Firebase Authentication, and which tier that address
          holds. And, if you add any, <strong>the medicines you record</strong> on your
          dashboard — stored as references to entries in the public drug list, with the
          name you picked each one by, never as free text you typed.
        </p>
        <p>
          A list of the medicines a named person takes is health data, and is treated as
          sensitive personal information under RA 10173. It is stored so that your list is
          there when you return; it is never sold, never shared, and never used to build a
          profile of you.
        </p>
        <p>
          Against your medicine list, MedGuard holds <strong>no</strong> name, date of birth,
          address, contact number, national ID, dose, frequency, prescriber or diagnosis. It
          does not ask for them and has nowhere to put them. A healthcare professional using
          the interaction checker types medicines into a lookup that runs and is not stored.
        </p>
        <p>
          If you apply for professional access, MedGuard keeps the name, PRC licence number,
          profession and workplace you give, so the administrator can check the licence on the
          PRC's register, and the decision made on it, with any reason given.
        </p>

        <h2>Lawful basis and minimisation</h2>
        <p>
          Your medicine list is stored on the basis of your consent, given by choosing to add
          a medicine, and withdrawable at any time by removing it or deleting your account.
          Everything else is the minimum needed to run: an account for access control, and the
          public reference dataset, which carries no personal information at all.
        </p>

        <h2>Security</h2>
        <ul>
          <li>Every data API route requires a verified sign-in; unauthenticated requests are refused.</li>
          <li>Traffic runs over HTTPS, with standard security headers and request rate limiting.</li>
          <li>Database credentials are rotated before any shared or deployed environment.</li>
          <li>Interaction and drug data is read-only public reference data; it holds no personal information.</li>
          <li>Your medicine list is reachable only by your own signed-in account. No route accepts another user’s identifier, so there is nothing to alter in a request to see someone else’s list.</li>
        </ul>

        <h2>Retention and erasure</h2>
        <p>
          Your data is kept until you delete it. There is no separate retention clock, because
          there is no reason to keep a medicine list you no longer want stored.
        </p>
        <p>
          <strong>Delete my account and data</strong> on your Account page erases your account
          row, every medicine recorded against it and the sign-in itself, immediately and
          irreversibly. Removing a
          single medicine deletes that row outright rather than marking it hidden — MedGuard
          keeps no soft-deleted copies and no history of what your list used to contain.
        </p>
        <p>
          Deleting your account also erases any application for professional access. One thing
          outlives it: if an application was not approved, or access was withdrawn, MedGuard keeps
          a one-way fingerprint of the email address, never the address itself, so that a
          work-email domain cannot grant the access again to the same mailbox. It is removed if
          access is later approved.
        </p>

        <h2>Consent and responsibility</h2>
        <p>
          MedGuard supports a healthcare professional’s judgement; it does not replace it. The
          professional remains responsible for obtaining any consent the law requires and for every clinical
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
