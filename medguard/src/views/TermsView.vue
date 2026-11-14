<template>
  <div>
    <div class="page-narrow">
      <PageHeader
        title="Terms of use"
        description="What MedGuard is for, and what it is not for."
      />
      <p class="prose-meta">Last revised 14 November 2026</p>

      <nav class="page-contents" aria-label="On this page">
        <ul>
          <li><a href="#a-reference-tool-not-a-decision-maker">A reference tool, not a decision-maker</a></li>
          <li><a href="#professional-responsibility">Professional responsibility</a></li>
          <li><a href="#what-the-data-means">What the data means</a></li>
          <li><a href="#no-warranty">No warranty</a></li>
          <li><a href="#acceptable-use">Acceptable use</a></li>
          <li><a href="#contact">Contact</a></li>
        </ul>
      </nav>

      <div class="prose">
        <h2 id="a-reference-tool-not-a-decision-maker">A reference tool, not a decision-maker</h2>
        <p>
          MedGuard reports drug-interaction information from a published dataset. It does not
          diagnose, prescribe or decide. Every clinical decision stays with a qualified
          pharmacist, doctor or nurse, who weighs the reference against the patient in front of
          them.
        </p>

        <h2 id="professional-responsibility">Professional responsibility</h2>
        <p>
          The interaction checker is for pharmacists, doctors and nurses, who work to their own
          professional standards. In the Philippines, the PRC's professional boards set those
          standards. Read outside that context, a result can mislead. MedGuard is not built for
          the public to diagnose themselves.
        </p>

        <h2 id="what-the-data-means">What the data means</h2>
        <p>
          Interaction data comes from <strong>DDInter 2.0</strong>, enriched with
          <strong>RxNorm and RxClass</strong>. The dataset does not cover everything. No result
          means DDInter records no interaction, not that none exists. When MedGuard does not
          recognise a drug name, it says so.
        </p>

        <h2 id="no-warranty">No warranty</h2>
        <p>
          MedGuard is provided as is, without warranty of any kind. Nothing promises that the
          reference data is complete or current for a particular clinical situation. As far as
          the law allows, the project and its authors are not liable for decisions made with it.
        </p>

        <h2 id="acceptable-use">Acceptable use</h2>
        <ul>
          <li>Use MedGuard to support professional practice, not to replace it.</li>
          <li>Don’t present a lookup as clinical advice or share a result out of context.</li>
          <li>Respect the licences of DDInter, RxNorm/RxClass, and the open-source dependencies.</li>
          <li>A professional who sends a photo of a box confirms they took it, that it shows no patient's details, and that MedGuard may show it on this site.</li>
        </ul>

        <h2 id="contact">Contact</h2>
        <p>
          Questions about these terms can go to
          <a :href="`mailto:${site.contactEmail}`">{{ site.contactEmail }}</a>.
        </p>

        <p class="prose-note">
          MedGuard is a student project. It is a reference tool, documented as one, and is not
          a regulated medical device.
        </p>
      </div>
    </div>
  </div>
</template>

<script setup>
import PageHeader from '@/components/PageHeader.vue'
import { site } from '@/config/site'
</script>
