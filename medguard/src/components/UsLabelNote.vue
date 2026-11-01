<template>
  <section class="us-label-box" aria-label="Boxed warning, US prescribing label">
    <!-- A boxed warning as FDA prints it: a black-ruled box in ink. Never a severity colour,
         which belongs to interaction findings only. Text as published, never summarised. -->
    <p class="us-label-kind mono-line">Boxed warning (US)</p>
    <p class="us-label-text">
      <span class="us-label-lead">{{ lead }}</span><span v-show="open" class="us-label-rest">{{ rest }}</span>
    </p>
    <button v-if="rest" type="button" class="us-label-more" :aria-expanded="String(open)" @click="open = !open">
      {{ open ? 'Show less' : 'Show the full warning' }}
    </button>
    <p class="us-label-advice">Do not stop or change a medicine because of this. Talk to your pharmacist or doctor.</p>
    <p class="us-label-source mono-line">
      {{ US_LABEL_NOTE }}
      <a :href="dailyMedUrl(setId)" target="_blank" rel="noopener noreferrer">The label of {{ inWords(effective) }} on DailyMed</a>
    </p>
  </section>
</template>

<script setup>
import { computed, ref } from 'vue'
import { US_LABEL_NOTE, dailyMedUrl } from '@/config/site'
import { inWords } from '@/util/dates'

const props = defineProps({
  text: { type: String, required: true },
  setId: { type: String, required: true },
  effective: { type: String, required: true },
})

const open = ref(false)

// A warning over FOLD characters shows its first whole sentences, up to LEAD characters (at
// least one), and the rest on request; nothing is cut away. openFDA gives one paragraph, so
// sentences are the unit.
const FOLD = 600
const LEAD = 400
const cut = computed(() => {
  if (props.text.length <= FOLD) return props.text.length
  const ends = [...props.text.matchAll(/[.!?](?=\s)/g)].map((m) => m.index + 1)
  return ends.filter((i) => i <= LEAD).at(-1) ?? (ends[0] <= FOLD ? ends[0] : props.text.lastIndexOf(' ', LEAD))
})
const lead = computed(() => props.text.slice(0, cut.value))
const rest = computed(() => props.text.slice(cut.value))
</script>

<style scoped>
.us-label-kind { margin: 0 0 var(--space-2); text-transform: uppercase; letter-spacing: 0.06em; font-weight: 700; color: var(--ink); }
.us-label-text { margin: 0; font-size: 0.95rem; line-height: 1.6; color: var(--ink); overflow-wrap: anywhere; }
.us-label-more {
  margin-top: var(--space-2); padding: var(--space-1) 0; background: none; border: none; cursor: pointer;
  font: inherit; font-size: 0.9rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}
.us-label-advice { margin: var(--space-3) 0 0; font-size: 0.95rem; font-weight: 700; color: var(--ink); }
.us-label-source { margin: var(--space-3) 0 0; line-height: 1.6; }
.us-label-source a { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }

/* A folded warning prints whole, as a closed <details> would not. */
@media print {
  .us-label-rest { display: inline !important; }
  .us-label-more { display: none; }
}
</style>
