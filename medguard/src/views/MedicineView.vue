<template>
  <div>
    <div class="editorial-container med-page">
      <nav class="med-crumb" aria-label="Breadcrumb">
        <RouterLink to="/medicines">Medicines</RouterLink>
      </nav>

      <p v-if="loading" class="mono-line" role="status">Loading…</p>

      <div v-else-if="notFound" class="paper-card med-missing" role="status">
        <p class="editorial-prose">We could not find that medicine.</p>
        <RouterLink to="/medicines">Browse all medicines</RouterLink>
      </div>

      <div v-else-if="error" class="error-strip mono-line" role="alert">⚠ {{ error }}</div>

      <template v-else-if="medicine">
        <EditorialHeader eyebrow="Medicine" :title="titleOf(medicine)" size="heading" rule />
        <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
        <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

        <div class="med-identity">
          <p v-if="otherNamesOf(medicine).length" class="med-aka">Also known as {{ otherNamesOf(medicine).join(', ') }}</p>
          <!-- One class, the display class (the API sends it first); the rest on request. -->
          <ul v-if="medicine.classes.length" class="med-classes">
            <li v-for="c in shownClasses" :key="c.atc_code ?? c.class_name">
              {{ c.class_name }} <span v-if="c.atc_code" class="class-code data-token">{{ c.atc_code }}</span>
            </li>
            <li v-if="shownClasses.length < medicine.classes.length">
              <button type="button" class="classes-more" @click="allClasses = true">+{{ medicine.classes.length - shownClasses.length }} more</button>
            </li>
          </ul>
          <!-- What the documents show about the listing: a dated circular, both editions, or the plain line. -->
          <p v-if="formularyAtTop" class="formulary-line">
            <template v-if="formularyAtTop.kind === 'added'">Added to the <RouterLink to="/formulary" class="med-link">Philippine National Drug Formulary</RouterLink> by <a :href="formularyAtTop.url" target="_blank" rel="noopener noreferrer" class="med-link">DOH Department Circular {{ formularyAtTop.circular }}</a>, dated {{ formularyAtTop.date }}.</template>
            <template v-else>Listed in the <RouterLink to="/formulary" class="med-link">Philippine National Drug Formulary</RouterLink>{{ formularyAtTop.kind === 'editions' ? ` ${formularyAtTop.text}.` : '' }}</template>
          </p>
          <!-- The latest US label's boxed warning among its single-ingredient US products, for
               every country tab: it is labelled as the US label wherever it is read. -->
          <UsLabelNote
            v-if="medicine.usBoxedWarning" class="med-boxed"
            :text="medicine.usBoxedWarning.text" :set-id="medicine.usBoxedWarning.setId" :effective="medicine.usBoxedWarning.effective"
          />
        </div>

        <!-- Toggles, not a tab list: there is one page beneath them, re-read for the country. -->
        <div class="med-tabs" role="group" aria-label="Country">
          <button
            v-for="c in COUNTRIES" :key="c"
            type="button" class="country-tab" :aria-pressed="country === c"
            @click="pick(c)"
          >{{ countryLabel(c) }}</button>
        </div>

        <!-- Once per country, for the whole medicine: the registers record a supply class per
             drug, and their importers file a route's class under the plain drug, so a line per
             section would put a gel's OTC beside the tablets (review, 2026-10-27). -->
        <p v-if="supplyLine" class="med-supply">Supply class: {{ supplyLine }}</p>

        <!-- Jumps down the page: a medicine's lists, or its route sections when it has them. -->
        <nav v-if="jumps.length" class="med-jump" aria-label="On this page">
          <a v-for="j in jumps" :key="j.href" :href="j.href">{{ j.label }}</a>
        </nav>

        <section
          v-for="s in medicine.sections" :key="s.section ?? 'plain'"
          :id="s.section ?? (single ? undefined : 'other-forms')" class="med-section"
        >
          <h2 v-if="sectionTitle(s)" class="section-title">{{ sectionTitle(s) }}</h2>
          <p v-if="s.section && s.formulary" class="formulary-line">Listed in the Philippine National Drug Formulary</p>

          <template v-for="e in [entryOf(s)]" :key="e.country">
            <p v-if="!e.singles && !e.combinations" class="med-none">{{ noneText(country) }}</p>

            <template v-else>
              <dl class="med-counts">
                <div><dt>With this medicine alone</dt><dd>{{ e.singles }}</dd></div>
                <div><dt>Combinations containing it</dt><dd>{{ e.combinations }}</dd></div>
              </dl>

              <div v-if="tableOf(e).length" :id="single ? 'forms' : undefined" class="med-forms med-anchor">
                <span class="ingredient-label mono-line">Forms and strengths</span>
                <ul class="form-list">
                  <li v-for="f in tableOf(e)" :key="`${f.dosageForm}|${f.route}`" class="form-row">
                    <span class="form-name">{{ formLabel(f.dosageForm, f.route) }}</span>
                    <span v-for="st in f.strengths" :key="st" class="form-strength">{{ st }}</span>
                    <span class="form-count">{{ f.products }} {{ f.products === 1 ? 'brand' : 'brands' }}</span>
                  </li>
                </ul>
              </div>

              <div v-if="e.brands.length" :id="single ? 'brands' : undefined" class="med-brands med-anchor">
                <span class="ingredient-label mono-line">{{ brandHeading(country) }}</span>
                <input
                  v-if="e.brands.length > PAGE" v-model="filters[keyOf(s)]" type="search" class="brand-filter"
                  aria-label="Filter brands by name" placeholder="Filter brands"
                >
                <p v-if="filters[keyOf(s)]?.trim() && !matching(e.brands, s).length" class="brand-none">
                  No brand matches “{{ filters[keyOf(s)].trim() }}”.
                </p>
                <ul class="brand-list">
                  <li v-for="b in shown(matching(e.brands, s), `${keyOf(s)}|brands`)" :key="b.product_id" class="brand-row">
                    <RouterLink :to="`/brands/${b.product_id}`" class="brand-name">{{ b.brand }}</RouterLink>
                    <span class="brand-forms">{{ formsLine(forCountry(b), { brand: b.brand }) }}</span>
                    <RouterLink :to="`/compare?a=${productToken(b.product_id)}`" class="brand-compare">Compare</RouterLink>
                  </li>
                </ul>
                <button
                  v-if="more(matching(e.brands, s), `${keyOf(s)}|brands`)" type="button" class="brand-more"
                  @click="all[`${keyOf(s)}|brands`] = true"
                >Show all {{ matching(e.brands, s).length }}</button>
              </div>

              <div v-if="e.combos.length" :id="single ? 'combinations' : undefined" class="med-combos med-anchor">
                <span class="ingredient-label mono-line">Combinations containing it</span>
                <ul class="brand-list">
                  <li v-for="c in shown(e.combos, `${keyOf(s)}|combos`)" :key="c.product_id" class="combo-row">
                    <span class="brand-name">{{ c.brand }}</span>
                    <span class="brand-forms">with
                      <template v-for="(o, i) in c.others" :key="o">
                        <RouterLink :to="medicineLink(o)">{{ o }}</RouterLink><template v-if="i < c.others.length - 1">, </template>
                      </template>
                    </span>
                  </li>
                </ul>
                <button
                  v-if="more(e.combos, `${keyOf(s)}|combos`)" type="button" class="brand-more"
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
          <p class="med-sources mono-line">
            Names and classes: DDInter 2.0, RxNorm and RxClass. Products: the US from RxNorm, Singapore from the
            HSA register (data.gov.sg), the Philippines from the FDA register. Formulary: the Philippine National
            Drug Formulary (DOH). <RouterLink to="/about">Sources and licences</RouterLink>.
          </p>
        </footer>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { PUBLIC_DISCLAIMER, countryLabel, countryName, defaultMarket, site } from '@/config/site'
import { brandHeading, otherNamesOf, supplyLabel, titleOf } from '@/composables/usePublicDrugProfile'
import { useAuthStore } from '@/stores/store'
import { api } from '@/util/api'
import { formLabel, formsLine, formsTable } from '@/util/presentation'
import { medicineLink } from '@/util/medicineLink'
import { formularyLine } from '@/util/formulary'
import { productToken } from '@/util/selection'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import UsLabelNote from '@/components/UsLabelNote.vue'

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
const error = ref('')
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
const nameTab = () => { if (medicine.value) document.title = `${titleOf(medicine.value)} · ${site.name}` }
onActivated(nameTab)
// A jump down the page changes only the hash, and the router renames the tab on every navigation.
// Only while this page is the one shown: it is kept alive, and leaving changes the hash too.
watch(() => route.hash, () => { if (route.params.key) nameTab() })

async function load(key) {
  if (medicine.value?.slug === key) { nameTab(); return } // the address was just made canonical
  const mine = ++seq
  loading.value = true
  notFound.value = false
  error.value = ''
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
    document.title = `${titleOf(data)} · ${site.name}`
  } catch (e) {
    if (mine !== seq) return
    if (e.status === 404) notFound.value = true
    else error.value = e.message || 'Could not load this medicine.'
  } finally {
    if (mine === seq) loading.value = false
  }
  if (mine !== seq) return
  await nextTick()
  const id = medicine.value?.requested ?? route.hash.replace(/^#/, '')
  if (id) document.getElementById(id)?.scrollIntoView?.()
}

watch(() => route.params.key, (key) => { if (key) load(key) }, { immediate: true })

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

// The jump row: a medicine's route sections when it has them, else the lists this country has.
const jumps = computed(() => {
  const { sections } = medicine.value
  if (!single.value) {
    return sections.map((s) => ({ label: sectionTitle(s), href: `#${s.section ?? 'other-forms'}` }))
  }
  const e = entryOf(sections[0])
  if (!e) return []
  return [
    tableOf(e).length && { label: 'Forms and strengths', href: '#forms' },
    e.brands.length && { label: `Brands (${e.brands.length})`, href: '#brands' },
    e.combos.length && { label: `Combinations (${e.combos.length})`, href: '#combinations' },
  ].filter(Boolean)
})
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
.med-page { padding-bottom: var(--space-8); }
.med-crumb { margin: var(--space-6) 0 var(--space-4); font-size: 0.86rem; }
.med-missing { padding: var(--space-5); }
.med-missing .editorial-prose { margin: 0 0 var(--space-2); }
.med-crumb a, .med-missing a, .med-patient a, .med-sources a { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }

.med-identity { margin: var(--space-4) 0 var(--space-2); display: grid; gap: var(--space-2); }
.med-aka { margin: 0; font-size: 1.02rem; color: var(--ink); }
.med-classes { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; font-size: 0.95rem; color: var(--ink-muted); }
.class-code { margin-left: 6px; font-size: 0.78rem; white-space: nowrap; }
.formulary-line { margin: 0; font-size: 0.92rem; color: var(--ink); }
.med-boxed { margin-top: var(--space-3); }
.classes-more {
  padding: 0; border: none; background: none; cursor: pointer;
  font-family: var(--font-body); font-size: 0.9rem; color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}
.med-jump { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-5); margin: var(--space-4) 0 0; font-size: 0.92rem; }
.med-jump a { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.med-anchor { scroll-margin-top: 100px; }

.med-tabs { display: flex; gap: var(--space-5); border-bottom: 1px solid var(--rule); margin: var(--space-6) 0 var(--space-2); }
.med-tabs .country-tab {
  background: none; border: none; cursor: pointer;
  font-family: var(--font-body); font-size: 0.92rem; font-weight: 600; color: var(--ink-muted);
  padding: 0 0 var(--space-3); margin-bottom: -1px; border-bottom: 2px solid transparent;
  transition: color var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out);
}
.med-tabs .country-tab:hover { color: var(--ink); }
.med-tabs .country-tab[aria-pressed="true"] { color: var(--brand); border-bottom-color: var(--brand); }
.med-supply { margin: var(--space-4) 0 0; font-size: 0.95rem; color: var(--ink); }

.med-section { padding: var(--space-5) 0 6px; scroll-margin-top: 100px; }
.med-section + .med-section { border-top: 1px solid var(--rule); }
.section-title { font-family: var(--font-display); font-size: 1.5rem; font-weight: 500; margin: 0 0 var(--space-3); color: var(--ink); }
.med-none { margin: 6px 0; color: var(--ink-muted); }

.med-counts { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-6); margin: 6px 0 var(--space-4); }
.med-counts dt { font-size: 0.78rem; color: var(--ink-muted); }
.med-counts dd { margin: 0; font-size: 1.15rem; font-weight: 600; color: var(--ink); }

.ingredient-label { display: block; margin: var(--space-4) 0 var(--space-2); text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.72rem; }
.form-list, .brand-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.form-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--space-3); font-size: 0.95rem; color: var(--ink); }
.form-name { font-weight: 700; }
.form-name::first-letter { text-transform: uppercase; }
.form-strength + .form-strength::before { content: "· "; color: var(--ink-muted); }
.form-count { margin-left: auto; font-size: 0.8rem; color: var(--ink-muted); }

.brand-filter {
  width: 100%; max-width: 320px; margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-3);
  border: 1px solid var(--rule-strong); background: var(--surface-card);
  font-family: var(--font-body); font-size: 0.92rem; color: var(--ink);
}
.brand-row, .combo-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--space-3); padding: 6px 0; border-bottom: 1px solid var(--rule); font-size: 0.95rem; }
.brand-name { font-weight: 600; color: var(--ink); }
a.brand-name { text-decoration: underline; text-underline-offset: 3px; }
.brand-forms { color: var(--ink-muted); font-size: 0.9rem; }
.brand-forms a { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
.brand-compare { margin-left: auto; font-size: 0.84rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.brand-none { margin: 0 0 var(--space-2); font-size: 0.9rem; color: var(--ink-muted); }
.brand-more {
  margin-top: var(--space-3); background: none; border: 1px dashed var(--rule-strong); cursor: pointer;
  padding: var(--space-2) var(--space-4); font-family: var(--font-body); font-size: 0.88rem; font-weight: 600; color: var(--brand);
}

.med-foot { margin-top: var(--space-7); display: grid; gap: var(--space-4); }
.med-patient { margin: 0; font-size: 0.92rem; }
.med-sources { margin: 0; line-height: 1.6; }
</style>
