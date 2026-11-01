<template>
  <div>
    <div class="editorial-container meds-page">
      <EditorialHeader
        eyebrow="For everyone"
        title="Medicines"
        size="display"
        rule
        lede="Every medicine MedGuard holds, with the forms it comes in, its brands in each country,
              and its supply class."
      />

      <!-- What most visitors want comes first (page reorganisation, 2026-10-31). A search
           replaces the list below while it shows. -->
      <MedicineFinder class="meds-finder" @searching="searching = $event" />

      <div class="meds-worktable">
        <!-- Narrowing the list: country, then first letter or body system, one at a time. -->
        <aside class="meds-filters" aria-label="Narrow the list">
          <div class="filter-block">
            <span class="field-label">Country</span>
            <div class="chip-row">
              <button
                v-for="c in chips" :key="c.code" type="button" class="country-chip"
                :aria-pressed="country === c.code" @click="setCountry(c.code)"
              >{{ c.label }} <span class="chip-count">{{ number(counts[c.code]) }}</span></button>
            </div>
          </div>

          <div class="filter-block">
            <span class="field-label">Browse by</span>
            <div class="chip-row">
              <button
                v-for="b in BROWSE" :key="b.key" type="button" class="browse-by"
                :aria-pressed="browseBy === b.key" @click="setBrowseBy(b.key)"
              >{{ b.label }}</button>
            </div>
            <div v-if="browseBy === 'letter'" class="chip-row letters">
              <button type="button" class="letter" :aria-pressed="!letter" @click="setLetter('')">All</button>
              <button
                v-for="l in LETTERS" :key="l" type="button" class="letter"
                :aria-pressed="letter === l" @click="setLetter(l)"
              >{{ l }}</button>
            </div>
            <div v-else class="group-list">
              <button type="button" class="group" :aria-pressed="!group" @click="setGroup('')">All body systems</button>
              <button
                v-for="(name, code) in ATC_GROUPS" :key="code" type="button" class="group"
                :aria-pressed="group === code" @click="setGroup(code)"
              >{{ name }}</button>
            </div>
          </div>
        </aside>

        <div class="meds-main">
          <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="meds-note" />

          <template v-if="!searching">
            <p ref="listTop" class="meds-total" role="status">
              {{ number(total) }} {{ total === 1 ? 'medicine' : 'medicines' }}<template v-if="rows.length">
                · Showing {{ number(firstShown) }}–{{ number(firstShown + rows.length - 1) }} of {{ number(total) }}</template>
            </p>
            <div v-if="error" class="error-strip mono-line" role="alert">⚠ {{ error }}</div>
            <ul class="med-list">
              <li v-for="r in rows" :key="r.slug" class="med-row">
                <div class="med-row-head">
                  <RouterLink :to="`/medicines/${r.slug}`" class="med-name">{{ titleOf(r) }}</RouterLink>
                  <span v-if="r.formulary" class="pndf-mark" title="Listed in the Philippine National Drug Formulary">PNDF</span>
                </div>
                <p v-if="otherNamesOf(r).length" class="med-aka">{{ otherNamesOf(r).join(', ') }}</p>
                <p v-if="r.className" class="med-class">
                  {{ r.className }} <span class="class-code data-token">{{ r.classAtc }}</span>
                </p>
                <p class="med-counts">{{ countsText(r) }}</p>
              </li>
            </ul>
            <p v-if="loading" class="mono-line" role="status">Loading…</p>
            <!-- A hundred a page (owner, 2026-10-27): the first and last pages, the pages beside
                 this one, and a gap marked where pages are left out. -->
            <nav v-if="pageCount > 1" class="pager" aria-label="Pages">
              <button type="button" class="page-step" :disabled="page === 1" @click="goTo(page - 1)">Previous</button>
              <template v-for="(p, i) in pageItems" :key="`${i}-${p}`">
                <span v-if="p === GAP" class="page-item page-gap" aria-hidden="true">…</span>
                <button
                  v-else type="button" class="page-item" :aria-current="p === page ? 'page' : undefined"
                  @click="goTo(p)"
                >{{ p }}</button>
              </template>
              <button type="button" class="page-step" :disabled="page === pageCount" @click="goTo(page + 1)">Next</button>
            </nav>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ALL_MARKETS, MARKETS, PUBLIC_DISCLAIMER, countryLabel, defaultMarket } from '@/config/site'
import { ATC_GROUPS } from '@/config/atcGroups'
import { otherNamesOf, titleOf } from '@/composables/usePublicDrugProfile'
import { api } from '@/util/api'
import EditorialHeader from '@/components/EditorialHeader.vue'
import MedicineFinder from '@/components/MedicineFinder.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

// Browse and search the medicines (spec §7.2): public, identity only, from the public
// medicines endpoint; the search is MedicineFinder's. One row per base medicine; a route entry
// is a section of its base's page.
const PAGE = 100
const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']
const BROWSE = [{ key: 'letter', label: 'First letter' }, { key: 'group', label: 'Body system' }]

const chips = [{ code: ALL_MARKETS, label: 'All countries' }, ...MARKETS.map((m) => ({ code: m.code, label: countryLabel(m.code) }))]
const number = (n) => (n ?? 0).toLocaleString('en-US')

// The reader's country when MedGuard covers it, else every country.
const country = ref(defaultMarket())
const letter = ref('')
const group = ref('')
const rows = ref([])
const total = ref(0)
const counts = ref({})
const loading = ref(false)
const error = ref('')
let seq = 0

const page = ref(1)
const listTop = ref(null)

// One page of the list; a filter change asks for page 1. A newer request wins: an older answer
// that arrives last never replaces the rows for what is chosen now.
async function fetchRows(pageNo = 1) {
  const mine = ++seq
  loading.value = true
  error.value = ''
  const parts = [
    country.value !== ALL_MARKETS && `country=${country.value}`,
    letter.value && `letter=${letter.value}`,
    group.value && `group=${group.value}`,
    `limit=${PAGE}`,
    `offset=${(pageNo - 1) * PAGE}`,
  ].filter(Boolean)
  try {
    const res = await api.get(`/api/public/medicines?${parts.join('&')}`)
    if (mine !== seq) return
    rows.value = res.data
    total.value = res.total
    counts.value = res.counts
    page.value = pageNo
  } catch (e) {
    if (mine === seq) error.value = e.message || 'Could not load the medicines.'
  } finally {
    if (mine === seq) loading.value = false
  }
}

const setCountry = (c) => { country.value = c; fetchRows() }
const setLetter = (l) => { letter.value = l; fetchRows() }
const setGroup = (g) => { group.value = g; fetchRows() }
fetchRows()

// One choice shows at a time, so the hidden one's filter is cleared: a letter the reader can no
// longer see must never narrow the list.
const browseBy = ref('letter')
function setBrowseBy(b) {
  if (b === browseBy.value) return
  browseBy.value = b
  const hidden = b === 'letter' ? group : letter
  if (hidden.value) { hidden.value = ''; fetchRows() }
}

// Pages: the first, the last, this one and its neighbours; a single page left out is shown
// rather than a gap standing for it.
const GAP = '…'
const pageCount = computed(() => Math.ceil(total.value / PAGE))
const firstShown = computed(() => (page.value - 1) * PAGE + 1)
const pageItems = computed(() => {
  const n = pageCount.value
  const c = page.value
  const shown = [...new Set([1, c - 1, c, c + 1, n])].filter((p) => p >= 1 && p <= n).sort((a, b) => a - b)
  const out = []
  shown.forEach((p, i) => {
    const before = shown[i - 1]
    if (before && p - before === 2) out.push(before + 1)
    else if (before && p - before > 2) out.push(GAP)
    out.push(p)
  })
  return out
})
async function goTo(p) {
  await fetchRows(p)
  listTop.value?.scrollIntoView?.({ block: 'start' })
}

// "416 products + 370 combinations", for the chosen country (every country's when none).
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const countsText = (r) => {
  if (!r.singles && !r.combinations) return 'No products on file'
  return [r.singles && plural(r.singles, 'product', 'products'), r.combinations && plural(r.combinations, 'combination', 'combinations')]
    .filter(Boolean).join(' + ')
}

// The search's query while it shows results, '' otherwise (from MedicineFinder).
const searching = ref('')

</script>

<style scoped>
.meds-page { padding-bottom: var(--space-8); }
.meds-worktable {
  display: grid; grid-template-columns: minmax(240px, 300px) 1fr; gap: var(--space-7);
  margin-top: var(--space-6); align-items: start;
}
@media (max-width: 900px) { .meds-worktable { grid-template-columns: 1fr; gap: var(--space-6); margin-top: var(--space-6); } }

.meds-filters { display: grid; gap: var(--space-5); }
.chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.meds-finder { margin-top: var(--space-6); }
.country-chip, .letter, .group, .browse-by {
  font-family: var(--font-body); font-size: 0.86rem; color: var(--ink);
  background: var(--surface-card); border: 1px solid var(--rule-strong); cursor: pointer;
  padding: 5px var(--space-3);
  transition: border-color var(--dur-fast) var(--ease-out), background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
}
.country-chip:hover, .letter:hover, .group:hover, .browse-by:hover { border-color: var(--brand); }
.country-chip[aria-pressed="true"], .letter[aria-pressed="true"], .group[aria-pressed="true"], .browse-by[aria-pressed="true"] {
  background: var(--brand); border-color: var(--brand); color: var(--surface-card);
}
.chip-count { margin-left: var(--space-1); font-size: 0.78rem; opacity: 0.85; }
.letters .letter { min-width: 32px; text-align: center; padding: 5px 0; }
.group-list { display: flex; flex-direction: column; gap: var(--space-1); margin-top: 6px; }
.group { text-align: left; border-color: var(--rule); }

.meds-note { margin-bottom: var(--space-5); }
.meds-total { margin: 0 0 var(--space-3); font-size: 0.86rem; color: var(--ink-muted); }

.med-list { list-style: none; margin: 0; padding: 0; }
.med-row { padding: var(--space-3) 0; border-bottom: 1px solid var(--rule); }
.med-row p { margin: 2px 0 0; }
.med-row-head { display: flex; align-items: baseline; gap: var(--space-3); }
.med-name { font-size: 1.05rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.pndf-mark { font-size: 0.7rem; font-weight: 700; letter-spacing: 0.06em; color: var(--ink-muted); border: 1px solid var(--rule-strong); padding: 0 5px; }
.med-aka, .med-class, .med-counts { font-size: 0.9rem; color: var(--ink-muted); }
.class-code { margin-left: 6px; font-size: 0.76rem; white-space: nowrap; }
.med-counts { color: var(--ink); }

.pager { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: var(--space-5); }
.page-item, .page-step {
  min-width: 36px; padding: 6px var(--space-3); cursor: pointer;
  font-family: var(--font-body); font-size: 0.88rem; color: var(--ink);
  background: var(--surface-card); border: 1px solid var(--rule-strong);
}
.page-step { color: var(--brand); font-weight: 600; }
.page-item:hover, .page-step:hover:not(:disabled) { border-color: var(--brand); }
.page-item[aria-current="page"] { background: var(--brand); border-color: var(--brand); color: var(--surface-card); }
.page-step:disabled { opacity: 0.45; cursor: not-allowed; }
.page-gap { border: none; background: none; cursor: default; color: var(--ink-muted); min-width: 20px; text-align: center; }
</style>
