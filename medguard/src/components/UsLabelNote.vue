<template>
  <section class="us-label-box" aria-label="Boxed warning, US prescribing label">
    <!-- A boxed warning as FDA prints it: a black-ruled box in ink. Never a severity colour,
         which belongs to interaction findings only. Text as published, never summarised;
         a long one folds after whole sentences (FoldedText). -->
    <p class="us-label-kind mono-line">Boxed warning (US)</p>
    <FoldedText :text="text" more="Show the full warning" />
    <p class="us-label-advice">Do not stop or change a medicine because of this. Talk to your pharmacist or doctor.</p>
    <p class="us-label-source mono-line">
      {{ US_LABEL_NOTE }}
      <a :href="dailyMedUrl(setId)" target="_blank" rel="noopener noreferrer">The label of {{ inWords(effective) }} on DailyMed</a>
    </p>
  </section>
</template>

<script setup>
import { US_LABEL_NOTE, dailyMedUrl } from '@/config/site'
import { inWords } from '@/util/dates'
import FoldedText from './FoldedText.vue'

defineProps({
  text: { type: String, required: true },
  setId: { type: String, required: true },
  effective: { type: String, required: true },
})
</script>

<style scoped>
.us-label-kind { margin: 0 0 var(--space-2); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; color: var(--ink); }
.us-label-advice { margin: var(--space-3) 0 0; font-size: 0.95rem; font-weight: 700; color: var(--ink); }
.us-label-source { margin: var(--space-3) 0 0; line-height: 1.6; }
.us-label-source a { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
</style>
