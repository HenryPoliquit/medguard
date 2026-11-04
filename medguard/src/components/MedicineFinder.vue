<template>
  <!-- On a phone, results take the screen down to the tab bar while there are words in the box. -->
  <div class="finder" :class="{ 'is-searching': searching }">
    <label class="field-label" :class="{ 'd-sr-only': compactOnPhone && isPhone }" :for="id">{{ label }}</label>
    <div class="finder-box">
      <input
        :id="id" v-model="query" type="search" class="search-input finder-input"
        :placeholder="compactOnPhone && isPhone ? label : 'e.g. Paracetamol, Biogesic, Solmux'" autocomplete="off"
      >
      <button v-if="isPhone && searching" type="button" class="btn-quiet finder-cancel" @click="query = ''">Cancel</button>
    </div>

    <!-- A medicine by any of its names, a brand (which opens its own page), or a brand MedGuard
         holds back, with the reason. -->
    <template v-if="searching">
      <LoadingLine v-if="searchLoading" doing="Searching" what="the medicines" />
      <FailedState v-else-if="searchFailure" :error="searchFailure" @retry="runSearch(searching)" />
      <ul v-else-if="hits.length || held.length" class="hit-list">
        <li v-for="h in hits" :key="h.key" class="hit tap-row">
          <RouterLink :to="h.to" class="hit-name tap-link">{{ h.title }}</RouterLink>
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
import { onDeactivated, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { countryLabel } from '@/config/site'
import { api } from '@/util/api'
import { debounce } from '@/util/debounce'
import { medicineLink } from '@/util/medicineLink'
import { productDetail } from '@/util/presentation'
import { useIsPhone } from '@/composables/useMedia'
import FailedState from './FailedState.vue'
import LoadingLine from './LoadingLine.vue'

// Finding a medicine, the one search that opens a page (page reorganisation, 2026-10-31): Home
// and the Medicines list both use it. Public, identity only: drug rows and product rows from the
// drug search, and the brands MedGuard holds back, which have no page and say why.
defineProps({
  id: { type: String, default: 'med-search' },
  label: { type: String, default: 'Find a medicine or a brand' },
  // On a phone the label moves into the box, where a page has no room to spare above it.
  compactOnPhone: { type: Boolean, default: false },
})
const isPhone = useIsPhone()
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
const searchFailure = ref(null)
let searchSeq = 0

async function runSearch(q) {
  const mine = ++searchSeq
  searchLoading.value = true
  searchFailure.value = null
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
    if (mine === searchSeq) searchFailure.value = e
  } finally {
    if (mine === searchSeq) searchLoading.value = false
  }
}
const debouncedSearch = debounce(runSearch, 250)

// A kept-alive page would come back still covered by the results that were left.
onDeactivated(() => { if (isPhone.value) query.value = '' })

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
.finder-box { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); }
.finder-input { flex: 1; min-width: 0; }
.finder-cancel { flex: none; }
.finder-none { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
.hit-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--rule); }
.hit { padding: var(--space-3) 0; border-bottom: 1px solid var(--rule); }
.hit-name { font-size: var(--step-body); font-weight: 700; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }
.hit.is-held .hit-name { color: var(--ink); text-decoration: none; }
.hit-sub { display: block; margin-top: var(--space-1); font-size: var(--step-small); color: var(--ink-muted); overflow-wrap: anywhere; }
.held-tag { margin-left: var(--space-2); padding: 0 var(--space-1); border: 1px dashed var(--ink-muted); border-radius: var(--radius-sm); font-size: var(--step-caption); font-weight: 700; color: var(--ink); }
.held-reasons { margin: var(--space-1) 0 0; padding-left: var(--space-4); font-size: var(--step-small); color: var(--ink-muted); }
@media (max-width: 599.98px) {
  .finder-box { margin-bottom: 0; }
  .finder.is-searching {
    position: fixed; top: 0; left: 0; right: 0; bottom: var(--tabbar-height); z-index: 1005; overflow-y: auto;
    padding: var(--space-2) var(--space-4) var(--space-4); background: var(--surface-page);
  }
  .finder.is-searching .finder-box { margin-bottom: var(--space-2); }
  .finder.is-searching .field-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .hit-list { margin-inline: calc(-1*var(--space-4)); }
  .hit { padding: var(--space-2) var(--space-4); }
  .hit-sub { margin-top: 0; font-size: var(--step-caption); }
}
</style>
