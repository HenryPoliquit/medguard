<template>
  <div class="paper-bg">
    <div class="editorial-container editorial-container--narrow ink-rise">
      <EditorialHeader
        eyebrow="§ Terms"
        :meta="`Last revised ${today}`"
        title="Terms of use."
        size="display"
        rule
        lede="The terms below set out what MedGuard is for, and, just as important, what it
              is not for."
      />

      <div class="editorial-prose mt-10">
        <h2>A reference tool, not a decision-maker</h2>
        <p>
          MedGuard reports drug-interaction information from a published dataset. It does not
          diagnose, prescribe, or decide. Every clinical decision stays with a qualified
          pharmacist or physician, who is responsible for weighing the reference against the
          patient in front of them.
        </p>

        <h2>Professional responsibility</h2>
        <p>
          MedGuard is intended for use by pharmacists and other qualified professionals bound by
          their own standards of practice. In the Philippines, those are set by the PRC Board of
          Pharmacy. A result read out of that professional context can mislead; the tool is not
          built for self-diagnosis by the public.
        </p>

        <h2>What the data means</h2>
        <p>
          Interaction data comes from <strong>DDInter 2.0</strong>, enriched with
          <strong>RxNorm and RxClass</strong>. Coverage is finite and reported honestly: an
          absence of results means no interaction was found in that dataset, not a guarantee
          that none exists. Where a drug name doesn’t resolve, MedGuard says so.
        </p>

        <h2>No warranty</h2>
        <p>
          MedGuard is provided as-is, without warranty of any kind. It comes with no promise
          that the reference data is complete or current for a given clinical situation. To the
          extent the law allows, the project and its authors are not liable for decisions made
          using the tool.
        </p>

        <h2>Acceptable use</h2>
        <ul>
          <li>Use MedGuard to support professional practice, not to replace it.</li>
          <li>Don’t present a lookup as clinical advice or share a result out of context.</li>
          <li>Respect the licences of DDInter, RxNorm/RxClass, and the open-source dependencies.</li>
        </ul>

        <h2>Contact</h2>
        <p>
          Questions about these terms can go to
          <a :href="`mailto:${site.contactEmail}`">{{ site.contactEmail }}</a>.
        </p>

        <p class="prose-note">
          MedGuard is a student project positioned deliberately outside medical-device
          regulation. It is a reference, and it is documented as one.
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
