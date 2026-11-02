<template>
  <div class="page-wide">
    <PageHeader title="Philippine National Drug Formulary" />
    <p class="frm-purpose">
      The formulary is “{{ PURPOSE.text }}”, in the words of
      <a :href="PURPOSE.url" target="_blank" rel="noopener noreferrer">DOH Department Circular {{ PURPOSE.circular }}</a>.
    </p>
    <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
    <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

    <LoadingLine v-if="loading && !data" what="the formulary" class="frm-state" />

    <!-- A failed switch keeps the edition already shown; Try again repeats the last request. -->
    <FailedState
      v-if="failure" :error="failure" class="frm-state"
      :kept="data ? 'The edition below is still the one shown.' : ''" @retry="load(asked)"
    />

    <template v-if="data">
      <!-- Toggles, not a tab list: one list beneath them, re-read for the edition. -->
      <div class="seg frm-tabs" role="group" aria-label="Edition">
        <button
          v-for="e in data.editions" :key="e.source"
          type="button" class="frm-tab" :aria-pressed="e.source === data.edition"
          @click="pick(e.source)"
        >{{ e.label }}</button>
      </div>
      <p class="frm-source">
        Source: <a v-if="edition.url" :href="edition.url" target="_blank" rel="noopener noreferrer">{{ edition.title }}</a><span v-else>{{ edition.title }}</span>
      </p>

      <!-- The same whichever edition is picked: what came on between the editions. -->
      <section class="frm-section">
        <h2 class="frm-title">Changes since {{ oldest.label }}</h2>
        <ul class="frm-changes">
          <li v-for="c in data.changes" :key="c.circular" class="frm-change">
            <p class="frm-change-head">
              <a :href="c.url" target="_blank" rel="noopener noreferrer">DOH Department Circular {{ numberOf(c.circular) }}</a><span class="frm-date">, {{ inWords(c.issued) }}</span>
            </p>
            <p class="frm-change-added">
              Added <template v-for="(a, i) in c.added" :key="a.name"><span v-if="i">, </span><MedicineLink v-if="a.drugName" :name="a.drugName">{{ a.name }}</MedicineLink><span v-else>{{ a.name }}</span></template>
            </p>
          </li>
        </ul>
      </section>

      <!-- Every name the edition lists, as written, one letter at a time; a filter searches them
           all. Only a name MedGuard matched links. -->
      <section class="frm-section" :aria-busy="loading">
        <h2 class="frm-title">Names in the {{ edition.label }} edition</h2>
        <!-- Says which edition is coming while it loads; the list it replaces stays, dimmed. -->
        <p class="frm-count" role="status">{{ loading ? `Loading the ${askedLabel} edition…` : countLine }}</p>
        <input v-model="q" type="search" class="search-input frm-filter" aria-label="Filter names" placeholder="Filter names">
        <div class="az-jump frm-jump" role="group" aria-label="First letter">
          <button
            v-for="l in jumpLetters" :key="l" type="button" class="letter"
            :disabled="!present.has(l)" :aria-pressed="!filtering && letter === l" @click="chooseLetter(l)"
          >{{ l }}</button>
        </div>
        <h3 v-if="!filtering" class="frm-letter-heading">{{ letter }}</h3>
        <p v-if="filtering && !shownNames.length" class="frm-none">No name in this edition matches “{{ q.trim() }}”.</p>
        <ul class="frm-names" :class="{ 'is-updating': loading }">
          <li v-for="n in shownNames" :key="n.name" class="frm-name">
            <span class="frm-name-text">
              <template v-if="n.parts"><template v-for="(p, i) in n.parts" :key="p.name"><span v-if="i"> + </span><MedicineLink v-if="p.drugName" :name="p.drugName"><Breakable :text="p.name" /></MedicineLink><span v-else><Breakable :text="p.name" /></span></template></template>
              <MedicineLink v-else-if="n.drugName" :name="n.drugName"><Breakable :text="n.name" /></MedicineLink>
              <Breakable v-else :text="n.name" />
            </span>
            <span v-if="n.added" class="frm-added">Added {{ monthYear(n.added) }}</span>
          </li>
        </ul>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, h, ref } from 'vue'
import { LETTERS, PUBLIC_DISCLAIMER } from '@/config/site'
import { api } from '@/util/api'
import { inWords, monthYear } from '@/util/dates'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import MedicineLink from '@/components/MedicineLink.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

// The Formulary page (docs/audit/2026-10-31-formulary-record-spec.md §2): the PNDF's editions,
// the medicines DOH circulars added since November 2022, and every name the chosen edition
// lists. Identity only, from the public formulary endpoint. Never "removed" or
// "discontinued": a name missing from an edition is simply not in its list.

// What the formulary is, quoted word for word from the circular it names, read from its scan
// (docs/audit/2026-10-31-formulary-record.md §6).
const PURPOSE = {
  text: 'the mandatory basis for the procurement of drug products by the Department of Health (DOH) and all government entities',
  circular: '2025-0341',
  url: 'https://hta.dost.gov.ph/wp-content/uploads/2025/08/dc2025-0341_250815_085305_1.pdf',
}

// A break opportunity after a "/" between two letters, so "Immunonutrition/Immunoenhancement"
// wraps at the slash rather than inside a word, while a ratio such as 70/30 stays whole.
// <wbr> adds no character, so copied text is unchanged.
const Breakable = (props) => props.text.split(/(?<=[a-z]\/)(?=[a-z])/i).flatMap((s, i) => (i ? [h('wbr'), s] : [s]))
Breakable.props = ['text']

const data = ref(null)
const loading = ref(false)
const failure = ref(null)
const asked = ref(undefined) // the edition last asked for; undefined is the latest
const q = ref('')
let seq = 0

// The newest pick wins: an earlier edition's answer that arrives last is dropped.
async function load(edition) {
  const mine = ++seq
  asked.value = edition
  loading.value = true
  failure.value = null
  try {
    const { data: found } = await api.get(edition
      ? `/api/public/formulary?edition=${encodeURIComponent(edition)}`
      : '/api/public/formulary')
    if (mine === seq) data.value = found
  } catch (e) {
    if (mine === seq) failure.value = e
  } finally {
    if (mine === seq) loading.value = false
  }
}
load()

// The shown edition is asked for again only while another is loading, which cancels that one.
const pick = (source) => { if (source !== data.value.edition || loading.value) load(source) }
const askedLabel = computed(() => data.value.editions.find((e) => e.source === asked.value)?.label)
const edition = computed(() => data.value.editions.find((e) => e.source === data.value.edition))
const oldest = computed(() => data.value.editions.at(-1))
const numberOf = (circular) => circular.replace(/^DC /, '')
const countLine = computed(() => {
  const n = data.value.names.length
  return `${n} ${n === 1 ? 'name' : 'names'} in this edition`
})

// A name files under its first letter; one starting otherwise gets its own button, so no name is
// ever out of reach. The chosen letter holds across editions while the new one has it.
const letterOf = (n) => (/^[a-z]/i.test(n.name) ? n.name[0].toUpperCase() : '#')
const present = computed(() => new Set(data.value.names.map(letterOf)))
const jumpLetters = computed(() => (present.value.has('#') ? [...LETTERS, '#'] : LETTERS))
const chosen = ref('')
const letter = computed(() => (present.value.has(chosen.value) ? chosen.value : jumpLetters.value.find((l) => present.value.has(l))))
const chooseLetter = (l) => { chosen.value = l; q.value = '' }

const filtering = computed(() => Boolean(q.value.trim()))
// One letter's names, or, typing, every letter's. Plain text, never a pattern: "(as", "0.9%" and
// "+" are what people type.
const shownNames = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return data.value.names.filter((n) => (needle ? n.name.toLowerCase().includes(needle) : letterOf(n) === letter.value))
})
</script>

<style scoped>
.frm-purpose { margin: var(--space-3) 0 0; max-width: 64ch; font-size: var(--step-body); line-height: 1.6; color: var(--ink); }
.frm-purpose a, .frm-source a, .frm-change-head a {
  color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}
.frm-state { margin-top: var(--space-5); }

.frm-tabs { margin-top: var(--space-6); }
.frm-source { margin: var(--space-3) 0 0; font-size: var(--step-small); color: var(--ink-muted); overflow-wrap: anywhere; }

.frm-section { padding-top: var(--space-6); }
.frm-title { margin: 0 0 var(--space-3); font-family: var(--font-body); font-size: var(--step-section); font-weight: 700; color: var(--ink); }

.frm-changes { list-style: none; margin: 0; padding: 0; display: grid; border-top: 1px solid var(--rule); }
.frm-change { padding: var(--space-3) 0; border-bottom: 1px solid var(--rule); }
.frm-change-head { margin: 0; font-size: var(--step-small); font-weight: 700; }
.frm-date { font-weight: 400; color: var(--ink-muted); }
.frm-change-added { margin: var(--space-1) 0 0; font-size: var(--step-small); color: var(--ink); }

.frm-count { margin: 0 0 var(--space-3); font-size: var(--step-small); color: var(--ink-muted); }
.frm-filter { max-width: 320px; }
.frm-jump { margin-top: var(--space-3); }
.frm-letter-heading { margin: var(--space-4) 0 var(--space-2); font-family: var(--font-body); font-size: var(--step-body); font-weight: 800; color: var(--ink); }
.frm-none { margin: var(--space-3) 0; font-size: var(--step-small); color: var(--ink-muted); }
.frm-names {
  list-style: none; margin: var(--space-2) 0 0; padding: 0;
  display: grid; gap: var(--space-1) var(--space-5); grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  transition: opacity var(--dur-fast) var(--ease-out);
}
/* As Check's re-check: the list being replaced stays readable but reads as old. */
.frm-names.is-updating { opacity: 0.55; }
.frm-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-2); font-size: var(--step-small); color: var(--ink); overflow-wrap: anywhere; }
.frm-added { font-size: var(--step-caption); color: var(--ink-muted); }
</style>
