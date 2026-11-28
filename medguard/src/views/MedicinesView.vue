<template>
  <div class="page-wide">
    <PageHeader
      title="Medicines"
      description="Every medicine MedGuard holds, with the forms it comes in, its brands in each country, and its supply class."
      :phone-description="false"
    />
    <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

    <!-- What most visitors want comes first (page reorganisation, 2026-10-31). A search
         replaces everything below while it shows. -->
    <MedicineFinder class="meds-finder" compact-on-phone @searching="searching = $event" />

    <template v-if="!searching">
      <div class="meds-controls">
        <!-- A phone's own picker: four choices and their counts would take two rows. -->
        <select v-if="isPhone" class="search-input meds-country" aria-label="Country" :value="country" @change="setCountry($event.target.value)">
          <option v-for="c in chips" :key="c.code" :value="c.code">{{ c.label }}</option>
        </select>
        <div v-else class="seg" role="group" aria-label="Country">
          <button
            v-for="c in chips" :key="c.code" type="button" class="country-chip"
            :aria-pressed="country === c.code" @click="setCountry(c.code)"
          >{{ c.label }} <span class="chip-count">{{ number(counts[c.code]) }}</span></button>
        </div>
        <div class="seg" role="group" aria-label="Browse">
          <button
            v-for="b in BROWSE" :key="b.key" type="button" class="browse-by"
            :aria-pressed="browseBy === b.key" @click="setBrowseBy(b.key)"
          >{{ b.label }}</button>
        </div>
      </div>

      <div v-if="browseBy === 'letter'" class="az-jump meds-jump" role="group" aria-label="First letter">
        <button
          v-for="l in LETTERS" :key="l" type="button" class="letter"
          :aria-pressed="letter === l" @click="setLetter(l)"
        >{{ l }}</button>
      </div>
      <div v-else class="az-jump meds-jump meds-groups" role="group" aria-label="Body system">
        <button type="button" class="group" :aria-pressed="!group" @click="setGroup('')">All body systems</button>
        <button
          v-for="(name, code) in ATC_GROUPS" :key="code" type="button" class="group"
          :aria-pressed="group === code" @click="setGroup(code)"
        >{{ name }}</button>
      </div>

      <h2 ref="listTop" class="meds-heading" :class="{ 'is-letter': browseBy === 'letter' }">{{ heading }}</h2>
      <LoadingLine v-if="loading" what="the medicines" class="meds-total" />
      <p v-else-if="rows.length" class="meds-total" role="status">
        {{ number(total) }} {{ total === 1 ? 'medicine' : 'medicines' }}<template v-if="pageCount > 1">.
          Showing {{ number(firstShown) }}–{{ number(firstShown + rows.length - 1) }} of {{ number(total) }}</template>
      </p>
      <FailedState v-if="failure" :error="failure" class="meds-state" @retry="fetchRows(page)" />
      <EmptyState v-else-if="!loading && !rows.length" class="meds-state">{{ emptyLine }}</EmptyState>

      <ul class="med-list" :class="{ 'is-updating': loading }">
        <li v-for="r in rows" :key="r.slug" class="med-row tap-row">
          <div>
            <div class="med-row-head">
              <RouterLink :to="`/medicines/${r.slug}`" class="med-name tap-link">{{ titleOf(r) }}</RouterLink>
              <span v-if="r.formulary" class="pndf-mark" title="Listed in the Philippine National Drug Formulary">PNDF</span>
            </div>
            <p v-if="otherNamesOf(r).length" class="med-aka">{{ otherNamesOf(r).join(', ') }}</p>
          </div>
          <p v-if="r.className" class="med-class">
            {{ r.className }} <span v-if="r.classAtc" class="class-code data-token">{{ r.classAtc }}</span>
          </p>
          <p class="med-counts">{{ countsText(r) }}</p>
        </li>
      </ul>

      <!-- A body system pages, a hundred at a time (owner, 2026-10-27): the first and last pages,
           the pages beside this one, and a gap marked where pages are left out. A letter shows whole. -->
      <nav v-if="pageCount > 1" class="pager" aria-label="Pages">
        <IconButton class="page-step" :icon="mdiChevronLeft" label="Previous page" :disabled="page === 1" @click="goTo(page - 1)" />
        <template v-for="(p, i) in pageItems" :key="`${i}-${p}`">
          <span v-if="p === GAP" class="page-item page-gap" aria-hidden="true">…</span>
          <button
            v-else type="button" class="page-item" :aria-current="p === page ? 'page' : undefined"
            @click="goTo(p)"
          >{{ p }}</button>
        </template>
        <IconButton class="page-step" :icon="mdiChevronRight" label="Next page" :disabled="page === pageCount" @click="goTo(page + 1)" />
      </nav>
    </template>
  </div>
</template>

<script setup>
import { mdiChevronLeft, mdiChevronRight } from '@mdi/js'
import IconButton from '@/components/IconButton.vue'
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ALL_MARKETS, LETTERS, MARKETS, PUBLIC_DISCLAIMER, countryLabel, countryName, defaultMarket } from '@/config/site'
import { ATC_GROUPS } from '@/config/atcGroups'
import { otherNamesOf, titleOf } from '@/composables/usePublicDrugProfile'
import { useIsPhone } from '@/composables/useMedia'
import { api } from '@/util/api'
import EmptyState from '@/components/EmptyState.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import MedicineFinder from '@/components/MedicineFinder.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

// Browse and search the medicines (spec §7.2): public, identity only, from the public
// medicines endpoint; the search is MedicineFinder's. One row per base medicine; a route entry
// is a section of its base's page.
const isPhone = useIsPhone()
const PAGE = 100
const LETTER_REQUEST = 200 // the endpoint's most in one answer
const BROWSE = [{ key: 'letter', label: 'By name' }, { key: 'group', label: 'By body system' }]

const chips = [{ code: ALL_MARKETS, label: 'All countries' }, ...MARKETS.map((m) => ({ code: m.code, label: countryLabel(m.code) }))]
const number = (n) => (n ?? 0).toLocaleString('en-US')

// The reader's country when MedGuard covers it, else every country.
const country = ref(defaultMarket())
// One way in shows at a time, and its filter is the only one sent: a letter the reader can no
// longer see must never narrow the list.
const browseBy = ref('letter')
const letter = ref('A')
const group = ref('')
const rows = ref([])
const total = ref(0)
const counts = ref({})
const loading = ref(false)
const failure = ref(null)
let seq = 0

const page = ref(1)
const listTop = ref(null)

// A whole letter, however many requests it takes (C has 209), or one page of a body system; a
// filter change asks for page 1. A newer request wins: an older answer that arrives last never
// replaces the rows for what is chosen now.
async function fetchRows(pageNo = 1) {
  const mine = ++seq
  loading.value = true
  failure.value = null
  const byLetter = browseBy.value === 'letter'
  const filters = [
    country.value !== ALL_MARKETS && `country=${country.value}`,
    byLetter ? `letter=${letter.value}` : group.value && `group=${group.value}`,
  ].filter(Boolean)
  const get = (limit, offset) => api.get(`/api/public/medicines?${[...filters, `limit=${limit}`, `offset=${offset}`].join('&')}`)
  try {
    let res = await get(byLetter ? LETTER_REQUEST : PAGE, (pageNo - 1) * PAGE)
    if (mine !== seq) return
    let found = res.data
    while (byLetter && res.data.length && found.length < res.total) {
      res = await get(LETTER_REQUEST, found.length)
      if (mine !== seq) return
      found = [...found, ...res.data]
    }
    rows.value = found
    total.value = res.total
    counts.value = res.counts
    page.value = pageNo
  } catch (e) {
    if (mine !== seq) return
    // The rows on screen answer the choice before this one, under a heading that no longer says so.
    rows.value = []
    failure.value = e
  } finally {
    if (mine === seq) loading.value = false
  }
}

const setCountry = (c) => { country.value = c; void fetchRows() }
const setLetter = (l) => { letter.value = l; void fetchRows() }
const setGroup = (g) => { group.value = g; void fetchRows() }
void fetchRows()

function setBrowseBy(b) {
  if (b === browseBy.value) return
  browseBy.value = b
  group.value = ''
  void fetchRows()
}

const heading = computed(() => (browseBy.value === 'letter' ? letter.value : ATC_GROUPS[group.value] ?? 'All body systems'))
// The endpoint's count answers only the letter asked for, so an empty one says so when opened.
const emptyLine = computed(() => {
  const where = country.value === ALL_MARKETS ? '' : ` in ${countryName(country.value)}`
  return browseBy.value === 'letter' ? `No medicines under ${letter.value}${where}.` : `No medicines in this body system${where}.`
})

// Pages: the first, the last, this one and its neighbours; a single page left out is shown
// rather than a gap standing for it.
const GAP = '…'
const pageCount = computed(() => (browseBy.value === 'letter' ? 1 : Math.ceil(total.value / PAGE)))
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
.meds-finder { margin-top: var(--space-6); }
.meds-controls { display: flex; flex-wrap: wrap; gap: var(--space-3) var(--space-5); margin-top: var(--space-6); }
.chip-count { margin-left: var(--space-1); font-size: var(--step-caption); font-weight: 400; }
.meds-jump { margin-top: var(--space-4); }
.meds-groups > button { padding: 0 var(--space-2); text-align: left; }

.meds-heading { margin: var(--space-6) 0 var(--space-1); scroll-margin-top: var(--space-9); font-family: var(--font-body); font-size: var(--step-section); font-weight: 800; color: var(--ink); }
.meds-total { margin: 0 0 var(--space-3); font-size: var(--step-small); color: var(--ink-muted); }
.meds-state { margin-top: var(--space-3); }

.med-list { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--rule); transition: opacity var(--dur-fast) var(--ease-out); }
.med-list:empty { border-top: none; }
/* As Check's re-check: the list being replaced stays readable but reads as old. */
.med-list.is-updating { opacity: 0.55; }
.med-row {
  display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 4fr) minmax(0, 3fr); gap: var(--space-1) var(--space-4);
  align-items: baseline; padding: var(--space-3) 0; border-bottom: 1px solid var(--rule); font-size: var(--step-small);
}
.med-row p { margin: 0; }
.med-row-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); }
.med-name { font-size: var(--step-body); font-weight: 700; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; overflow-wrap: anywhere; }
.pndf-mark { padding: 0 var(--space-1); border: 1px solid var(--rule-strong); border-radius: var(--radius-sm); font-size: var(--step-caption); font-weight: 700; color: var(--ink-muted); }
.med-aka, .med-class { color: var(--ink-muted); overflow-wrap: anywhere; }
.class-code { margin-left: var(--space-1); white-space: nowrap; }
.med-counts { grid-column: 3; color: var(--ink); }
@media (max-width: 720px) {
  .med-row { grid-template-columns: minmax(0, 1fr); }
  .med-counts { grid-column: auto; }
}

.pager { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1); margin-top: var(--space-5); }
.page-item {
  min-width: 2rem; min-height: 2rem; padding: var(--space-1) var(--space-2); background: none; border: 1px solid transparent; border-radius: var(--radius-sm); cursor: pointer;
  font-family: var(--font-body); font-size: var(--step-small); font-weight: 700; color: var(--ink);
}
.page-item[aria-current="page"] { background: var(--mark-soft); border-color: var(--mark); }
@media (hover: hover) and (pointer: fine) {
  .page-item:not([aria-current="page"]):not(.page-gap):hover { background: var(--mark-hover); }
  .page-item[aria-current="page"]:hover { background: var(--mark-tint); }
}
.page-gap { cursor: default; color: var(--ink-muted); text-align: center; }
/* A phone: the list begins on the first screen. The strip of letters says which one is shown. */
@media (max-width: 599.98px) {
  .meds-finder { margin-top: var(--space-3); }
  .meds-controls { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2); margin-top: var(--space-2); }
  .meds-country { padding-right: var(--space-6); }
  .meds-controls .seg { flex-wrap: nowrap; }
  .browse-by { padding-inline: var(--space-2); white-space: nowrap; }
  .meds-jump { margin-top: var(--space-2); }
  .meds-heading { margin: var(--space-3) 0 0; }
  .meds-heading.is-letter { display: none; }
  .meds-total { margin: var(--space-2) 0; font-size: var(--step-caption); }
  .med-list { margin-inline: calc(-1*var(--space-4)); }
  .med-row { gap: 0; padding: var(--space-2) var(--space-4); }
  .med-class { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .med-counts { font-size: var(--step-caption); color: var(--ink-muted); }
}
</style>
