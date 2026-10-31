<template>
  <div>
    <div class="editorial-container frm-page">
      <EditorialHeader eyebrow="Department of Health" title="Philippine National Drug Formulary" size="heading" rule />
      <p class="frm-purpose">
        The formulary is “{{ PURPOSE.text }}”, in the words of
        <a :href="PURPOSE.url" target="_blank" rel="noopener noreferrer">DOH Department Circular {{ PURPOSE.circular }}</a>.
      </p>

      <p v-if="loading && !data" class="mono-line" role="status">Loading…</p>

      <div v-else-if="error" class="error-strip mono-line" role="alert">⚠ MedGuard could not look that up. Try again.</div>

      <template v-else-if="data">
        <!-- Toggles, not a tab list: one list beneath them, re-read for the edition. -->
        <div class="frm-tabs" role="group" aria-label="Edition">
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
                <a :href="c.url" target="_blank" rel="noopener noreferrer">DOH Department Circular {{ numberOf(c.circular) }}</a>
                <span class="frm-date">· {{ inWords(c.issued) }}</span>
              </p>
              <p class="frm-change-added">
                Added <template v-for="(a, i) in c.added" :key="a.name"><span v-if="i">, </span><MedicineLink v-if="a.drugName" :name="a.drugName">{{ a.name }}</MedicineLink><span v-else>{{ a.name }}</span></template>
              </p>
            </li>
          </ul>
        </section>

        <!-- Every name the edition lists, as written; only a name MedGuard matched links. -->
        <section class="frm-section">
          <h2 class="frm-title">Names in the {{ edition.label }} edition</h2>
          <p class="frm-count mono-line">{{ countLine }}</p>
          <input v-model="q" type="search" class="frm-filter" aria-label="Filter names" placeholder="Filter names">
          <p v-if="q.trim() && !shownNames.length" class="frm-none">No name in this edition matches “{{ q.trim() }}”.</p>
          <ul class="frm-names">
            <li v-for="n in shownNames" :key="n.name" class="frm-name">
              <span class="frm-name-text">
                <template v-if="n.parts"><template v-for="(p, i) in n.parts" :key="p.name"><span v-if="i"> + </span><MedicineLink v-if="p.drugName" :name="p.drugName">{{ p.name }}</MedicineLink><span v-else>{{ p.name }}</span></template></template>
                <MedicineLink v-else-if="n.drugName" :name="n.drugName">{{ n.name }}</MedicineLink>
                <template v-else>{{ n.name }}</template>
              </span>
              <span v-if="n.added" class="frm-added mono-line">Added {{ monthYear(n.added) }}</span>
            </li>
          </ul>
        </section>

        <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="frm-note" />
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { PUBLIC_DISCLAIMER } from '@/config/site'
import { api } from '@/util/api'
import { inWords, monthYear } from '@/util/dates'
import EditorialHeader from '@/components/EditorialHeader.vue'
import MedicineLink from '@/components/MedicineLink.vue'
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

const data = ref(null)
const loading = ref(false)
const error = ref(false)
const q = ref('')
let seq = 0

// The newest pick wins: an earlier edition's answer that arrives last is dropped.
async function load(edition) {
  const mine = ++seq
  loading.value = true
  error.value = false
  try {
    const { data: found } = await api.get(edition
      ? `/api/public/formulary?edition=${encodeURIComponent(edition)}`
      : '/api/public/formulary')
    if (mine === seq) data.value = found
  } catch {
    if (mine === seq) error.value = true
  } finally {
    if (mine === seq) loading.value = false
  }
}
load()

const pick = (source) => { if (source !== data.value.edition) load(source) }
const edition = computed(() => data.value.editions.find((e) => e.source === data.value.edition))
const oldest = computed(() => data.value.editions.at(-1))
const numberOf = (circular) => circular.replace(/^DC /, '')
const countLine = computed(() => {
  const n = data.value.names.length
  return `${n} ${n === 1 ? 'name' : 'names'} in this edition`
})
// Plain text, never a pattern: "(as", "0.9%" and "+" are what people type.
const shownNames = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return needle ? data.value.names.filter((n) => n.name.toLowerCase().includes(needle)) : data.value.names
})
</script>

<style scoped>
.frm-page { padding-bottom: var(--space-8); }
.frm-purpose { margin: var(--space-4) 0 0; max-width: 68ch; font-size: 1rem; line-height: 1.6; color: var(--ink); }
.frm-purpose a, .frm-source a, .frm-change-head a {
  color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}

.frm-tabs { display: flex; flex-wrap: wrap; gap: var(--space-5); border-bottom: 1px solid var(--rule); margin: var(--space-6) 0 var(--space-2); }
.frm-tab {
  background: none; border: none; cursor: pointer;
  font-family: var(--font-body); font-size: 0.92rem; font-weight: 600; color: var(--ink-muted);
  padding: 0 0 var(--space-3); margin-bottom: -1px; border-bottom: 2px solid transparent;
}
.frm-tab:hover { color: var(--ink); }
.frm-tab[aria-pressed="true"] { color: var(--brand); border-bottom-color: var(--brand); }
.frm-source { margin: var(--space-3) 0 0; font-size: 0.92rem; color: var(--ink-muted); overflow-wrap: anywhere; }

.frm-section { padding: var(--space-6) 0 0; }
.frm-title { font-family: var(--font-display); font-size: 1.5rem; font-weight: 500; margin: 0 0 var(--space-3); color: var(--ink); }

.frm-changes { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
.frm-change { padding: 0 0 var(--space-4); border-bottom: 1px solid var(--rule); }
.frm-change-head { margin: 0; font-size: 0.98rem; font-weight: 600; }
.frm-date { font-weight: 400; color: var(--ink-muted); }
.frm-change-added { margin: var(--space-1) 0 0; font-size: 0.95rem; color: var(--ink); }

.frm-count { margin: 0 0 var(--space-3); }
.frm-filter {
  width: 100%; max-width: 320px; margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-3);
  border: 1px solid var(--rule-strong); background: var(--surface-card);
  font-family: var(--font-body); font-size: 0.92rem; color: var(--ink);
}
.frm-none { margin: 0 0 var(--space-3); font-size: 0.92rem; color: var(--ink-muted); }
.frm-names {
  list-style: none; margin: 0; padding: 0;
  display: grid; gap: var(--space-1) var(--space-5); grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
}
.frm-name { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--space-2); font-size: 0.95rem; color: var(--ink); overflow-wrap: anywhere; }
.frm-added { font-size: 0.76rem; color: var(--ink-muted); }

.frm-note { margin-top: var(--space-7); }
</style>
