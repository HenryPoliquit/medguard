<template>
  <div class="page-wide">
    <PageHeader :title="medicine ? titleOf(medicine) : notFound ? 'Medicine not found' : 'Medicine'">
      <template #crumb><nav aria-label="Breadcrumb"><RouterLink to="/medicines">Medicines</RouterLink></nav></template>
    </PageHeader>

    <LoadingLine v-if="loading" what="this medicine" class="med-state" />

    <EmptyState v-else-if="notFound" class="med-state">
      We could not find that medicine.
      <template #action><RouterLink to="/medicines" class="btn-quiet">Browse all medicines</RouterLink></template>
    </EmptyState>

    <FailedState v-else-if="failure" :error="failure" class="med-state" @retry="load(route.params.key)" />

    <template v-else-if="medicine">
      <p v-if="otherNamesOf(medicine).length" class="med-aka">Also known as {{ otherNamesOf(medicine).join(', ') }}</p>
      <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
      <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

      <div class="with-contents">
        <!-- Jumps down the page: a medicine's lists, or its route sections when it has them. -->
        <nav v-if="jumps.length" ref="strip" class="med-jump" aria-label="On this page">
          <a
            v-for="j in jumps" :key="j.href" :href="j.href"
            :class="{ 'is-here': here === j.href }" :aria-current="here === j.href ? 'true' : undefined"
          >{{ j.label }}</a>
        </nav>

        <div class="contents-main">
          <section id="summary" class="med-identity med-anchor">
            <!-- Toggles, not a tab list: there is one page beneath them, re-read for the country.
                 Above the facts, since the supply class and what is on record are the country's. -->
            <div class="seg med-countries is-wide-on-phone" role="group" aria-label="Country">
              <button
                v-for="c in COUNTRIES" :key="c"
                type="button" class="country-tab" :aria-pressed="country === c"
                @click="pick(c)"
              >{{ countryLabel(c) }}</button>
            </div>

            <dl class="facts">
              <div v-if="medicine.classes.length">
                <dt>Class</dt>
                <dd>
                  <!-- One class, the display class (the API sends it first); the rest on request. -->
                  <ul class="med-classes">
                    <li v-for="c in shownClasses" :key="c.atc_code ?? c.class_name">
                      {{ c.class_name }} <span v-if="c.atc_code" class="class-code data-token">{{ c.atc_code }}</span>
                    </li>
                    <li v-if="shownClasses.length < medicine.classes.length">
                      <button type="button" class="classes-more btn-quiet" @click="allClasses = true">+{{ medicine.classes.length - shownClasses.length }} more</button>
                    </li>
                  </ul>
                </dd>
              </div>
              <!-- What the documents show about the listing: a dated circular, both editions, or the plain line. -->
              <div v-if="formularyAtTop">
                <dt>Formulary</dt>
                <dd class="formulary-line">
                  <template v-if="formularyAtTop.kind === 'added'">Added to the <RouterLink to="/formulary" class="med-link">Philippine National Drug Formulary</RouterLink> by <a :href="formularyAtTop.url" target="_blank" rel="noopener noreferrer" class="med-link">DOH Department Circular {{ formularyAtTop.circular }}</a>, dated {{ formularyAtTop.date }}.</template>
                  <template v-else>Listed in the <RouterLink to="/formulary" class="med-link">Philippine National Drug Formulary</RouterLink>{{ formularyAtTop.kind === 'editions' ? ` ${formularyAtTop.text}.` : '' }}</template>
                </dd>
              </div>
              <!-- Once per country, for the whole medicine: the registers record a supply class per
                   drug, and their importers file a route's class under the plain drug, so a line per
                   section would put a gel's OTC beside the tablets (review, 2026-10-27). -->
              <div v-if="supplyLine" class="med-supply">
                <dt>Supply class</dt>
                <dd>{{ supplyLine }}</dd>
              </div>
              <!-- A medicine DDInter lists by route says this per section instead. -->
              <div v-if="single">
                <dt>On record</dt>
                <dd>{{ onRecord }}</dd>
              </div>
            </dl>

            <!-- The latest US label's boxed warning among its single-ingredient US products, for
                 every country: it is labelled as the US label wherever it is read. -->
            <div v-if="medicine.usBoxedWarning" id="us-label" class="med-anchor">
              <UsLabelNote
                :text="medicine.usBoxedWarning.text" :set-id="medicine.usBoxedWarning.setId" :effective="medicine.usBoxedWarning.effective"
              />
            </div>
          </section>

          <section
            v-for="s in medicine.sections" :key="s.section ?? 'plain'"
            :id="s.section ?? (single ? undefined : 'other-forms')" class="med-section"
          >
            <h2 v-if="sectionTitle(s)" class="section-title">{{ sectionTitle(s) }}</h2>
            <p v-if="s.section && s.formulary" class="formulary-line">Listed in the Philippine National Drug Formulary</p>

            <template v-for="e in [entryOf(s)]" :key="e.country">
              <p v-if="nothing(e) && !single" class="med-none">{{ noneText(country) }}</p>

              <template v-else-if="!nothing(e)">
                <dl v-if="!single" class="facts med-counts">
                  <div><dt>With this medicine alone</dt><dd>{{ e.singles }}</dd></div>
                  <div><dt>Combinations containing it</dt><dd>{{ e.combinations }}</dd></div>
                </dl>

                <div v-if="tableOf(e).length" :id="single ? 'forms' : undefined" class="med-list med-anchor">
                  <component :is="listHeading" class="list-title">Forms and strengths</component>
                  <ul class="form-list">
                    <li v-for="f in tableOf(e)" :key="`${f.dosageForm}|${f.route}`" class="form-row">
                      <span class="form-name">{{ formLabel(f.dosageForm, f.route) }}</span>
                      <span v-for="st in f.strengths" :key="st" class="form-strength">{{ st }}</span>
                      <span class="form-count">{{ f.products }} {{ f.products === 1 ? 'brand' : 'brands' }}</span>
                    </li>
                  </ul>
                </div>

                <div v-if="e.brands.length" :id="single ? 'brands' : undefined" class="med-list med-anchor">
                  <component :is="listHeading" class="list-title">{{ brandHeading(country) }}</component>
                  <input
                    v-if="e.brands.length > PAGE" v-model="filters[keyOf(s)]" type="search" class="search-input brand-filter"
                    aria-label="Filter brands by name" placeholder="Filter brands"
                  >
                  <p v-if="filters[keyOf(s)]?.trim() && !matching(e.brands, s).length" class="brand-none">
                    No brand matches “{{ filters[keyOf(s)].trim() }}”.
                  </p>
                  <ul class="brand-list">
                    <li v-for="b in shown(matching(e.brands, s), `${keyOf(s)}|brands`)" :key="b.product_id" class="brand-row tap-row">
                      <RouterLink :to="`/brands/${b.product_id}`" class="brand-name tap-link">{{ b.brand }}</RouterLink>
                      <span class="brand-forms">{{ formsLine(forCountry(b), { brand: b.brand }) }}</span>
                      <RouterLink :to="`/compare?a=${productToken(b.product_id)}`" class="brand-compare">Compare</RouterLink>
                    </li>
                  </ul>
                  <button
                    v-if="more(matching(e.brands, s), `${keyOf(s)}|brands`)" type="button" class="brand-more btn-quiet"
                    @click="all[`${keyOf(s)}|brands`] = true"
                  >Show all {{ matching(e.brands, s).length }}</button>
                </div>

                <div v-if="e.combos.length" :id="single ? 'combinations' : undefined" class="med-list med-anchor">
                  <component :is="listHeading" class="list-title">Combinations containing it</component>
                  <ul class="brand-list">
                    <li v-for="c in shown(e.combos, `${keyOf(s)}|combos`)" :key="c.product_id" class="combo-row">
                      <span class="brand-name">{{ c.brand }}</span>
                      <span class="brand-forms">with
                        <template v-for="(o, i) in c.others" :key="o">
                          <RouterLink :to="medicineLink(o)">{{ phName(o) }}</RouterLink><template v-if="i < c.others.length - 1">, </template>
                        </template>
                      </span>
                    </li>
                  </ul>
                  <button
                    v-if="more(e.combos, `${keyOf(s)}|combos`)" type="button" class="brand-more btn-quiet"
                    @click="all[`${keyOf(s)}|combos`] = true"
                  >Show all {{ e.combos.length }}</button>
                </div>
              </template>
            </template>
          </section>

          <footer class="med-foot">
            <p v-if="auth.isAuthenticated && !auth.isPharmacist" class="med-patient">
              <RouterLink to="/dashboard">My list</RouterLink> checks the medicines you take.
            </p>
            <p class="med-sources">
              Names and classes: DDInter 2.0, RxNorm and RxClass. Products: the US from RxNorm, Singapore from the
              HSA register (data.gov.sg), the Philippines from the FDA register. Formulary: the Philippine National
              Drug Formulary (DOH). <RouterLink to="/about">Sources and licences</RouterLink>.
            </p>
          </footer>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { PUBLIC_DISCLAIMER, countryLabel, countryName, defaultMarket, site } from '@/config/site'
import { brandHeading, otherNamesOf, supplyLabel, titleOf } from '@/composables/usePublicDrugProfile'
import { useSectionSpy } from '@/composables/useSectionSpy'
import { useAuthStore } from '@/stores/store'
import { api } from '@/util/api'
import { formLabel, formsLine, formsTable } from '@/util/presentation'
import { medicineLink } from '@/util/medicineLink'
import { phName } from '@/util/phNames'
import { formularyLine } from '@/util/formulary'
import { productToken } from '@/util/selection'
import EmptyState from '@/components/EmptyState.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import UsLabelNote from '@/components/UsLabelNote.vue'
import { describePage, hideFromSearch } from '@/util/pageMeta'

// One medicine's page (spec §7.3): identity only, from the public medicines endpoint, which
// never touches the interaction table. A route entry's address ("Hydrocortisone (topical)")
// is replaced by its base medicine's, at the route's section.
const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const COUNTRIES = ['PH', 'SG', 'US']
const PAGE = 24 // brands shown before "Show all"

// The words of each route's section, in the reader's terms.
const SECTION_TITLES = {
  topical: 'On the skin',
  ophthalmic: 'In the eye',
  nasal: 'In the nose',
  otic: 'In the ear',
  intramuscular: 'Into a muscle',
  intravenous: 'Into a vein',
  subcutaneous: 'Under the skin',
  'intravenous-and-subcutaneous': 'Into a vein or under the skin',
}

const medicine = ref(null)
const loading = ref(false)
const notFound = ref(false)
const failure = ref(null)
const country = ref(COUNTRIES[0])
// Each section keeps its own brand filter and its own "Show all", for brands and combinations.
const filters = reactive({})
const all = reactive({})
const keyOf = (s) => s.section ?? 'plain'
let seq = 0

const hasProducts = (c) => medicine.value.sections.some((s) => {
  const e = s.countries.find((x) => x.country === c)
  return e && (e.singles || e.combinations)
})

// The reader's country when the medicine has products there, else the first country that does,
// else the reader's country (so the page says there is nothing on file where they are).
function openCountry() {
  const mine = defaultMarket()
  if (COUNTRIES.includes(mine) && hasProducts(mine)) return mine
  return COUNTRIES.find(hasProducts) ?? (COUNTRIES.includes(mine) ? mine : COUNTRIES[0])
}

// The newest address wins: an earlier medicine's answer that arrives last is dropped before it
// touches the page or the address (review, 2026-10-27: Back before a page loaded could land on
// the page left behind).
// The router retitles the tab on every navigation; the page names the medicine again whenever
// it is shown, including from the cache (review, 2026-10-27).
const nameTab = () => {
  if (!medicine.value) return
  const name = titleOf(medicine.value)
  document.title = `${name} · ${site.name}`
  describePage(`What MedGuard has on record for ${name}: its class, brands, forms and strengths by country.`)
}
onActivated(nameTab)
// A jump down the page changes only the hash, and the router renames the tab on every navigation.
// Only while this page is the one shown: it is kept alive, and leaving changes the hash too.
watch(() => route.hash, () => { if (route.params.key && route.params.key === medicine.value?.slug) nameTab() })

async function load(key) {
  if (medicine.value?.slug === key) { nameTab(); return } // the address was just made canonical
  const mine = ++seq
  loading.value = true
  notFound.value = false
  failure.value = null
  medicine.value = null
  try {
    const { data } = await api.get(`/api/public/medicines/${encodeURIComponent(key)}`)
    if (mine !== seq) return
    medicine.value = data
    country.value = openCountry()
    if (data.slug !== key) {
      await router.replace({ path: `/medicines/${data.slug}`, hash: data.requested ? `#${data.requested}` : route.hash })
    }
    // After the replace: the router sets the title from the route whenever it navigates.
    nameTab()
  } catch (e) {
    if (mine !== seq) return
    if (e.kind === 'not-found') { notFound.value = true; hideFromSearch() }
    else failure.value = e
  } finally {
    if (mine === seq) loading.value = false
  }
  if (mine !== seq) return
  await nextTick()
  const id = medicine.value?.requested ?? route.hash.replace(/^#/, '')
  if (id) document.getElementById(id)?.scrollIntoView?.()
}

watch(() => route.params.key, (key) => { if (key) void load(key) }, { immediate: true })

function pick(c) {
  country.value = c
  for (const k of Object.keys(filters)) delete filters[k]
  for (const k of Object.keys(all)) delete all[k]
}

// The plain section's own heading only when there are route sections beside it. Never the page's
// title again, and never a route: the data does not say which route its products take.
const PLAIN_TITLE = 'Other forms'
const single = computed(() => medicine.value.sections.length === 1)
const sectionTitle = (s) => (s.section ? SECTION_TITLES[s.section] : single.value ? '' : PLAIN_TITLE)

// One class shown until the reader asks for the rest; a new medicine starts folded again.
const allClasses = ref(false)
watch(medicine, () => { allClasses.value = false })
const shownClasses = computed(() => (allClasses.value ? medicine.value.classes : medicine.value.classes.slice(0, 1)))

// The contents: a medicine's route sections when it has them, else the lists this country has.
// With neither, the page is its summary and there is nothing to jump to.
const strip = ref(null)
const here = useSectionSpy(computed(() => (medicine.value ? jumps.value.map((j) => j.href) : [])), strip)
const jumps = computed(() => {
  const { sections, usBoxedWarning } = medicine.value
  const e = entryOf(sections[0])
  const rest = single.value
    ? e && [
      tableOf(e).length && { label: 'Forms and strengths', href: '#forms' },
      e.brands.length && { label: `Brands (${e.brands.length})`, href: '#brands' },
      e.combos.length && { label: `Combinations (${e.combos.length})`, href: '#combinations' },
    ].filter(Boolean)
    : sections.map((s) => ({ label: sectionTitle(s), href: `#${s.section ?? 'other-forms'}` }))
  if (!rest?.length) return []
  return [
    { label: 'Summary', href: '#summary' },
    ...(usBoxedWarning ? [{ label: 'US label', href: '#us-label' }] : []),
    ...rest,
  ]
})
// A route section's lists sit under its heading; a plain medicine's are the page's own sections.
const listHeading = computed(() => (single.value ? 'h2' : 'h3'))
const formularyAtTop = computed(() => formularyLine(medicine.value))
const entryOf = (s) => s.countries.find((x) => x.country === country.value)
const tableOf = (e) => formsTable(e.brands, country.value)
const forCountry = (b) => b.presentations.filter((p) => p.country === country.value)

// The country's supply codes across every section of the medicine, in its regulator's words.
const supplyLine = computed(() => {
  const codes = [...new Set(medicine.value.sections.flatMap((s) => entryOf(s)?.supply ?? []))].sort()
  const label = supplyLabel(country.value, codes)
  if (!label || codes.length < 2) return label
  return `${label}: ${codes.map((code) => supplyLabel(country.value, [code])).filter(Boolean).join(', ')}`
})

const nothing = (e) => !e.singles && !e.combinations
// One line for a plain medicine's summary; a route medicine counts in each section.
const onRecord = computed(() => {
  const e = entryOf(medicine.value.sections[0])
  if (!e || nothing(e)) return noneText(country.value)
  return `${e.singles} with this medicine alone, ${e.combinations} ${e.combinations === 1 ? 'combination' : 'combinations'} containing it`
})

// A US product is a record of a product sold, not a registration: brands are national.
const noneText = (c) => (c === 'US'
  ? `No products on file in ${countryName(c)}.`
  : `No registered products on file in ${countryName(c)}.`)

// A section's brands under its own filter. Combinations are not filtered: the box says brands.
const matching = (list, s) => {
  const q = (filters[keyOf(s)] ?? '').trim().toLowerCase()
  return q ? list.filter((x) => x.brand.toLowerCase().includes(q)) : list
}
const shown = (list, which) => (all[which] ? list : list.slice(0, PAGE))
const more = (list, which) => !all[which] && list.length > PAGE
</script>

<style scoped>
.med-state { margin-top: var(--space-6); }
.med-aka { margin: var(--space-2) 0 0; font-size: var(--step-body); color: var(--ink); overflow-wrap: anywhere; }
.med-patient a, .med-sources a, .formulary-line a, .brand-forms a, .brand-compare, a.brand-name {
  text-decoration: underline; text-underline-offset: 3px;
}
.med-patient a, .med-sources a, .formulary-line a, .brand-compare { color: var(--brand); }

.med-identity { display: grid; gap: var(--space-4); }
.med-countries { justify-self: start; }
.med-classes { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
.class-code { margin-left: var(--space-1); white-space: nowrap; }

.med-section { padding-top: var(--space-6); scroll-margin-top: var(--space-9); }
.med-section + .med-section { margin-top: var(--space-6); border-top: 1px solid var(--rule); }
.section-title, .list-title { margin: 0 0 var(--space-3); font-family: var(--font-body); font-weight: 700; color: var(--ink); }
h2.section-title, h2.list-title { font-size: var(--step-section); }
h3.list-title { font-size: var(--step-body); }
.med-section > .formulary-line { margin: 0 0 var(--space-3); font-size: var(--step-small); color: var(--ink); }
.med-none { margin: 0; font-size: var(--step-small); color: var(--ink-muted); }
.med-counts { margin-bottom: var(--space-5); }
.med-list + .med-list { margin-top: var(--space-6); }

.form-list, .brand-list { list-style: none; margin: 0; padding: 0; display: grid; border-top: 1px solid var(--rule); }
.form-row, .brand-row, .combo-row {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3);
  padding: var(--space-2) 0; border-bottom: 1px solid var(--rule); font-size: var(--step-small); color: var(--ink);
}
.form-name { font-weight: 700; }
.form-name::first-letter { text-transform: capitalize; }
.form-strength:has(+ .form-strength)::after { content: ","; }
.form-count { margin-left: auto; font-size: var(--step-caption); color: var(--ink-muted); }

.brand-filter { max-width: 320px; margin-bottom: var(--space-3); }
.brand-name { font-weight: 700; color: var(--ink); }
.brand-forms { color: var(--ink-muted); }
.brand-forms a { color: var(--ink); }
.brand-compare { margin-left: auto; font-weight: 700; }
.brand-none { margin: 0 0 var(--space-2); font-size: var(--step-small); color: var(--ink-muted); }
.brand-more { margin-top: var(--space-3); }

.med-foot { margin-top: var(--space-7); display: grid; gap: var(--space-4); }
.med-patient { margin: 0; font-size: var(--step-small); }
.med-sources { margin: 0; max-width: 64ch; font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
/* A phone: the facts and lists run to the edges, each form its name and count above its strengths,
   and a brand a row that opens its page, which has Compare. */
@media (max-width: 599.98px) {
  .med-aka { margin-top: 0; font-size: var(--step-small); color: var(--ink-muted); }
  .med-identity { gap: var(--space-3); padding-top: var(--space-3); }
  .med-countries { justify-self: stretch; }
  .med-section { padding-top: var(--space-5); }
  .med-section + .med-section { margin-top: var(--space-5); }
  .med-list + .med-list { margin-top: var(--space-5); }
  .section-title, .list-title { margin-bottom: var(--space-2); }
  .form-list, .brand-list { margin-inline: calc(-1*var(--space-4)); }
  .form-row, .brand-row, .combo-row { padding: var(--space-2) var(--space-4); }
  .form-row { row-gap: 0; }
  .form-name { flex: 1 1 60%; }
  .form-count { order: 1; margin-left: 0; }
  /* Ends the first line, so the strengths always start the next. */
  .form-row::after { content: ''; order: 1; flex-basis: 100%; }
  .form-strength { order: 2; }
  .brand-filter { max-width: none; }
  .brand-row { display: grid; gap: 0; }
  .brand-compare { display: none; }
  .brand-forms { font-size: var(--step-caption); }
  .brand-more {
    display: flex; align-items: center; justify-content: center; width: 100%; min-height: var(--control-height);
    border: 1px solid var(--rule-strong); border-radius: var(--radius); text-decoration: none;
  }
  .med-foot { margin-top: var(--space-6); }
}
</style>
