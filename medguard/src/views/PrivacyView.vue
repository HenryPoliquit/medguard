<template>
  <div>
    <div class="page-narrow">
      <PageHeader
        title="How MedGuard handles data"
        description="MedGuard holds a small amount of health data: the medicines a signed-in user records. This page explains what is stored, why, and how to erase it, under the Data Privacy Act of 2012 (Republic Act No. 10173)."
      />
      <p class="prose-meta">Last revised 24 November 2026</p>

      <nav class="page-contents" aria-label="On this page">
        <ul>
          <li><a href="#what-is-stored">What is stored</a></li>
          <li><a href="#lawful-basis-and-minimisation">Lawful basis and minimisation</a></li>
          <li><a href="#security">Security</a></li>
          <li><a href="#retention-and-erasure">Retention and erasure</a></li>
          <li><a href="#consent-and-responsibility">Consent and responsibility</a></li>
          <li><a href="#your-rights">Your rights</a></li>
          <li><a href="#contact">Contact</a></li>
        </ul>
      </nav>

      <div class="prose">
        <h2 id="what-is-stored">What is stored</h2>
        <p>
          Your <strong>account</strong>: the email address you signed in with, managed by
          Firebase Authentication, whether the account has professional access, and when it was
          created and last used. If you sign in
          with Google, Firebase Authentication also keeps the name and picture on your Google account,
          which MedGuard does not use. If you add
          any, <strong>the medicines you record</strong> on My list. Each one is stored as a
          link to an entry in the public drug list, with the name you picked it by, never as
          text you typed. A professional who uses Reference chat also has a count of questions asked
          each day, and nothing about what was asked: the conversation stays on their screen
          until they clear it, close or reload the tab, or sign out. Each question is sent to
          Google's Gemini model to be answered. A follow-up is sent with up to three earlier questions
          and answers from that conversation, so it can be understood.
        </p>
        <p>
          A list of the medicines a person takes is health data, which RA 10173 treats as
          sensitive personal information. MedGuard stores it so your list is there when you
          come back. It is never sold or shared, and never used to build a profile of you.
        </p>
        <p>
          With your medicine list, MedGuard holds <strong>no</strong> name, date of birth,
          address, contact number, national ID, dose, frequency, prescriber or diagnosis. It
          does not ask for them and has nowhere to put them. When a healthcare professional uses
          the interaction checker, the medicines they enter are checked and then forgotten.
        </p>
        <p>
          If you apply for professional access, MedGuard keeps the name, PRC licence number,
          profession and workplace you give, so the administrator can check the licence against
          the PRC's register. It also keeps the decision, and the reason if one was given.
        </p>
        <p>
          If a professional sends a photo of a box, MedGuard keeps it until it has been reviewed,
          and deletes it if it is not used. It keeps which account sent it, the date and the
          decision, and the reason if one was given. While it waits, the administrator sees the
          sender's name, profession and licence number beside it. A photo that is in use shows no name, and
          stays on the site if that account is deleted. A photo still waiting is deleted with the
          account. A sender can withdraw a photo that is still waiting, on their Account page, and
          it is deleted at once. If a professional's access ends, the photos they sent that are
          still waiting are deleted too.
        </p>

        <h2 id="lawful-basis-and-minimisation">Lawful basis and minimisation</h2>
        <p>
          Your medicine list is stored because you consent to it when you add a medicine. You
          can withdraw that consent at any time by removing the medicine or deleting your
          account. Everything else is the minimum MedGuard needs to run: an account to control
          access, and the public reference data, which contains no personal information.
        </p>

        <h2 id="security">Security</h2>
        <ul>
          <li>Interaction data needs a signed-in professional account. The public pages show only what a medicine is: its names, classes, brands and forms.</li>
          <li>Traffic runs over HTTPS, with standard security headers and limits on how many requests one client can make.</li>
          <li>The database login MedGuard runs on can read the reference data but cannot change it.</li>
          <li>The drug and interaction data is public reference data. It holds no personal information.</li>
          <li>Only your own signed-in account can reach your medicine list. No request names another user, so there is no way to ask for someone else’s list.</li>
        </ul>

        <h2 id="retention-and-erasure">Retention and erasure</h2>
        <p>
          Your data is kept until you delete it. There is no fixed retention period, because
          there is no reason to keep a medicine list you no longer want.
        </p>
        <p>
          <strong>Delete my account and data</strong> on your Account page erases your account,
          every medicine on your list and the sign-in itself, straight away and for good.
          Removing one medicine deletes it outright, and MedGuard keeps no history of what your
          list used to contain. The one copy that outlives a deletion is a backup of the database,
          taken before maintenance and kept in a private store only the administrator can open, to
          restore the service if it fails.
        </p>
        <p>
          Deleting your account also erases any application for professional access, with one
          exception. If an application was not approved, or access was withdrawn, MedGuard keeps
          a one-way fingerprint of the email address (never the address itself), so a work email
          domain cannot grant access again to the same mailbox. The fingerprint is removed if
          access is approved later.
        </p>

        <h2 id="consent-and-responsibility">Consent and responsibility</h2>
        <p>
          MedGuard supports a healthcare professional’s judgement and does not replace it. The
          professional is responsible for getting any consent the law requires, and for every
          clinical decision. Severity values are looked up in published data. MedGuard does not
          give medical advice.
        </p>

        <h2 id="your-rights">Your rights</h2>
        <p>
          Under RA 10173 you have the right to be informed, to see and correct your data, to
          object to how it is used, and to complain to the National Privacy Commission. Send
          requests about your data to the address below.
        </p>

        <h2 id="contact">Contact</h2>
        <p>
          Questions about this page can go to
          <a :href="`mailto:${site.contactEmail}`">{{ site.contactEmail }}</a>.
        </p>

        <p class="prose-note">
          This notice describes MedGuard as a project. If an institution runs MedGuard in
          clinical use, its own privacy notice applies, and takes precedence where the two
          differ.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import PageHeader from '@/components/PageHeader.vue'
import { site } from '@/config/site'
</script>
