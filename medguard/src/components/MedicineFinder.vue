<template>
  <div class="finder">
    <label class="field-label" :for="id">{{ label }}</label>
    <input
      :id="id" v-model="query" type="search" class="finder-input"
      placeholder="e.g. Paracetamol, Biogesic, Solmux" autocomplete="off"
    >

    <!-- A medicine by any of its names, a brand (which opens its own page), or a brand MedGuard
         holds back, with the reason. -->
    <template v-if="searching">
      <p v-if="searchLoading" class="mono-line" role="status">Searching…</p>
      <div v-else-if="searchError" class="error-strip mono-line" role="alert">⚠ {{ searchError }}</div>
      <ul v-else-if="hits.length || held.length" class="hit-list">
        <li v-for="h in hits" :key="h.key" class="hit">
          <RouterLink :to="h.to" class="hit-name">{{ h.title }}</RouterLink>
          <span v-if="h.sub" class="hit-sub">{{ h.sub }}</span>
        </li>
        <li v-for="h in held" :key="`${h.brand}|${h.country_code}|${h.source}`" class="hit is-held">
          <span class="hit-name">{{ h.brand }}</span>
          <span class="held-tag">Held back</span>
          <span class="hit-sub">{{ countryLabel(h.country_code) }}</span>
          <ul class="held-reasons">
            <li v-for="m in h.ingredients_missing" :key="m.name">{{ m.name }}: {{ HELD_BACK_REASONS[m.reason] }}</li>
          </ul>
        </li>
      </ul>
      <p v-else class="finder-none">Nothing on file matches “{{ searching }}”.</p>
    </template>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { countryLabel } from '@/config/site'
import { api } from '@/util/api'
import { debounce } from '@/util/debounce'
import { medicineLink } from '@/util/medicineLink'
import { productDetail } from '@/util/presentation'

// Finding a medicine, the one search that opens a page (page reorganisation, 2026-10-31): Home
// and the Medicines list both use it. Public, identity only: drug rows and product rows from the
// drug search, and the brands MedGuard holds back, which have no page and say why.
defineProps({
  id: { type: String, default: 'med-search' },
  label: { type: String, default: 'Find a medicine or a brand' },
})
// The trimmed query, '' when cleared, so the Medicines list can step aside while it shows.
const emit = defineEmits(['searching'])

// Why a registered brand is held back, in the words the API gives: only a key whose absence was
// reviewed is "not in the reference data"; the rest are not claims about DDInter.
const HELD_BACK_REASONS = {
  'not-in-ddinter': 'not in the reference data',
  'variants-only': 'DDInter holds it only as route or form variants, and the register does not say which',
  'unmatched-text': "MedGuard could not match the register's ingredient text",
}

const query = ref('')
const searching = ref('')
const hits = ref([])
const held = ref([])
const searchLoading = ref(false)
const searchError = ref('')
let searchSeq = 0

async function runSearch(q) {
  const mine = ++searchSeq
  searchLoading.value = true
  searchError.value = ''
  try {
    const enc = encodeURIComponent(q)
    const [drugs, heldBack] = await Promise.all([
      api.get(`/api/public/drugs?q=${enc}&limit=20`),
      api.get(`/api/public/held-back?q=${enc}&limit=10`),
    ])
    if (mine !== searchSeq) return
    // A brand opens its own page; a combination name (Co-amoxiclav) its first ingredient's.
    hits.value = drugs.data.map((d, i) => (d.kind === 'product'
      ? { key: `p${d.product_id}`, to: `/brands/${d.product_id}`, title: d.brand, sub: productDetail(d) }
      : d.kind === 'combination'
      ? { key: `c${d.name}`, to: medicineLink(d.ingredients[0]), title: d.name, sub: productDetail(d) }
      : {
        key: `d${i}`,
        to: medicineLink(d.drug_name),
        title: d.matched_alias || d.drug_name,
        sub: d.generic_name && d.generic_name.toLowerCase() !== (d.matched_alias || d.drug_name).toLowerCase() ? d.generic_name : '',
      }))
    held.value = heldBack.data
  } catch (e) {
    if (mine === searchSeq) searchError.value = e.message || 'Could not search.'
  } finally {
    if (mine === searchSeq) searchLoading.value = false
  }
}
const debouncedSearch = debounce(runSearch, 250)

watch(query, (v) => {
  const q = v.trim()
  searching.value = q
  emit('searching', q)
  if (!q) {
    debouncedSearch.cancel()
    searchSeq++
    searchLoading.value = false
    hits.value = []
    held.value = []
    return
  }
  searchLoading.value = true
  debouncedSearch(q)
})
</script>

<style scoped>
.finder-input {
  width: 100%; margin: 6px 0 var(--space-5); padding: var(--space-3) var(--space-3);
  border: 1px solid var(--rule-strong); background: var(--surface-card);
  font-family: var(--font-body); font-size: 1rem; color: var(--ink);
}
.finder-none { color: var(--ink-muted); }
.hit-list { list-style: none; margin: 0; padding: 0; }
.hit { padding: var(--space-3) 0; border-bottom: 1px solid var(--rule); }
.hit-name { font-size: 1.05rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.hit.is-held .hit-name { color: var(--ink); text-decoration: none; }
.hit-sub { margin-left: var(--space-3); font-size: 0.9rem; color: var(--ink-muted); }
.held-tag { margin-left: var(--space-3); font-size: 0.72rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--ink); border: 1px dashed var(--ink-muted); padding: 0 6px; }
.held-reasons { margin: 6px 0 0; padding-left: var(--space-4); font-size: 0.9rem; color: var(--ink-muted); }
</style>
