<template>
  <div class="page-wide">
    <PageHeader :title="product ? product.brand : notFound ? 'Product not found' : 'Brand'">
      <template #crumb><nav aria-label="Breadcrumb"><RouterLink to="/medicines">Medicines</RouterLink></nav></template>
    </PageHeader>

    <LoadingLine v-if="loading" what="this product" class="brand-state" />

    <EmptyState v-else-if="notFound" class="brand-state">
      We could not find that product.
      <template #action><RouterLink to="/medicines" class="btn-quiet">Browse all medicines</RouterLink></template>
    </EmptyState>

    <FailedState v-else-if="failure" :error="failure" class="brand-state" @retry="load(route.params.id)" />

    <template v-else-if="product">
      <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
      <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

      <div class="with-contents">
        <nav v-if="jumps.length" ref="strip" class="med-jump" aria-label="On this page">
          <a
            v-for="j in jumps" :key="j.href" :href="j.href"
            :class="{ 'is-here': here === j.href }" :aria-current="here === j.href ? 'true' : undefined"
          >{{ j.label }}</a>
        </nav>

        <div class="contents-main">
          <section id="summary" class="brand-summary med-anchor">
            <dl class="facts">
              <div v-if="product.countryCodes?.length">
                <dt>Where on record</dt>
                <dd class="brand-where">{{ registeredIn(product.countryCodes) }}</dd>
              </div>
              <div>
                <dt>{{ ingredients.length > 1 ? 'Active ingredients' : 'Active ingredient' }}</dt>
                <dd>
                  <ul class="ingredient-list">
                    <li v-for="i in ingredients" :key="i.drugName" class="ingredient-row">
                      <MedicineLink :name="i.drugName">{{ genericOf(i) || i.drugName }}</MedicineLink>
                      <span v-if="i.className" class="class-name">{{ i.className }}</span>
                    </li>
                  </ul>
                </dd>
              </div>
              <!-- Shown only when a listing was matched: no line is not "unlisted". -->
              <div v-if="product.formularies?.includes('pndf')">
                <dt>Formulary</dt>
                <dd class="formulary-line">Listed in the Philippine National Drug Formulary</dd>
              </div>
            </dl>

            <!-- A US product's own label, as published. The API sends one only for a US product,
                 never for a box registered elsewhere. -->
            <div v-if="usLabel?.boxedWarning" id="us-label" class="med-anchor">
              <UsLabelNote :text="usLabel.boxedWarning" :set-id="usLabel.setId" :effective="usLabel.effective" />
            </div>
          </section>

          <section v-if="groups.length" id="forms" class="brand-section med-anchor">
            <h2 class="section-title">Forms and strengths</h2>
            <div v-for="g in groups" :key="g.country" class="forms-country">
              <h3 v-if="groups.length > 1" class="forms-country-name">{{ countryLabel(g.country) }}</h3>
              <ul class="form-list">
                <li v-for="f in g.forms" :key="`${f.dosageForm}|${f.route}`" class="form-row">
                  <span class="form-name">{{ formLabel(f.dosageForm, f.route) }}</span>
                  <span v-for="s in f.strengths" :key="s" class="form-strength">{{ s }}</span>
                </li>
              </ul>
            </div>
            <p v-if="strengthsByPosition(product)" class="caption forms-note">{{ STRENGTHS_BY_POSITION }}</p>
          </section>

          <section v-if="usLabel?.storage" id="storage" class="brand-section us-storage med-anchor">
            <h2 class="section-title">Storage (US label)</h2>
            <FoldedText :text="usLabel.storage" more="Show all of it" class="us-storage-text" />
            <p class="reg-caption">
              {{ US_LABEL_NOTE }}
              <!-- The box links the label; with no box, the storage line does. -->
              <a v-if="!usLabel.boxedWarning" :href="dailyMedUrl(usLabel.setId)" target="_blank" rel="noopener noreferrer">The label of {{ inWords(usLabel.effective) }} on DailyMed</a>
            </p>
          </section>

          <!-- Each register's own record, as it wrote it; a field it does not state is left out.
               "On record", not "registered": a US product is a record of a product sold. -->
          <section v-if="registers.length || rxnorm.length" id="on-record" class="brand-section med-anchor">
            <h2 class="section-title">On record</h2>
            <div v-for="r in registers" :key="r.ref" class="reg">
              <!-- Which box it is, then its number, so a registration matches the box in hand. -->
              <p class="reg-head"><strong v-if="r.presentation" class="reg-what">{{ asWritten(r.presentation) }}</strong> <span class="reg-ref">{{ REF_LABEL[r.kind] }} <span class="data-token">{{ r.ref }}</span></span></p>
              <BoxPhoto v-if="photos.has(r.ref)" v-bind="photos.get(r.ref)" :name="boxName(r)" class="reg-photo" />
              <!-- Where its photo would be, for a professional the administrator has approved. Not
                   before the photo list is read: a box that has a photo is not offered one. -->
              <SendBoxPhoto v-else-if="auth.canSendPhotos && photosRead" :reference="r.ref" :name="boxName(r)" />
              <!-- The FDA's own documents for this registration, linked, never read. -->
              <ul v-if="documentsOf(r).length" class="reg-docs">
                <li v-for="d in documentsOf(r)" :key="d.link">
                  <a :href="d.link" target="_blank" rel="noopener noreferrer">{{ d.text }}</a>
                </li>
              </ul>
              <!-- The rest of its record, folded when the brand has several registrations. -->
              <button
                v-if="folded" type="button" class="reg-more btn-quiet"
                :aria-expanded="String(opened.has(r.ref))" @click="toggle(r.ref)"
              >{{ opened.has(r.ref) ? 'Hide details' : 'Show details' }}</button>
              <dl v-show="!folded || opened.has(r.ref)" class="facts reg-fields">
                <div v-for="f in rowsOf(r)" :key="f.label"><dt>{{ f.label }}</dt><dd>{{ f.value }}</dd></div>
              </dl>
            </div>
            <dl v-if="rxnorm.length" class="reg facts reg-fields">
              <div><dt>RxNorm product</dt><dd><span class="data-token">{{ rxnorm.join(', ') }}</span></dd></div>
            </dl>
            <p v-if="product.registerDate" class="reg-caption">FDA register as of {{ inWords(product.registerDate) }}</p>
          </section>

          <section v-if="product.sameBrand?.length" id="same-name" class="brand-section med-anchor">
            <h2 class="section-title">Also on record under this name</h2>
            <ul class="same-list">
              <li v-for="s in product.sameBrand" :key="s.productId" class="same-row">
                <RouterLink :to="`/brands/${s.productId}`">{{ s.ingredients.map(phName).join(' + ') }}</RouterLink>
                <span class="same-where">{{ registeredIn(s.countryCodes) }}</span>
              </li>
            </ul>
          </section>

          <p class="brand-compare">
            <RouterLink :to="`/compare?a=${productToken(route.params.id)}`">Compare with another medicine</RouterLink>
          </p>

          <footer class="brand-foot">
            <p class="brand-sources">
              Products: the Philippines from the FDA register, with the package inserts and leaflets the FDA
              publishes linked as it publishes them; Singapore from the HSA register (data.gov.sg); the US from
              RxNorm, with a US product’s label from openFDA. <RouterLink to="/about">Sources and licences</RouterLink>.
            </p>
          </footer>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onActivated, reactive, ref, watch } from 'vue'
import { useSectionSpy } from '@/composables/useSectionSpy'
import { RouterLink, useRoute } from 'vue-router'
import { PUBLIC_DISCLAIMER, STRENGTHS_BY_POSITION, US_LABEL_NOTE, countryLabel, dailyMedUrl, site } from '@/config/site'
import { genericOf, registeredIn } from '@/composables/usePublicDrugProfile'
import { phName } from '@/util/phNames'
import { api } from '@/util/api'
import { asWritten, formLabel, groupForms, strengthsByPosition } from '@/util/presentation'
import { productToken } from '@/util/selection'
import { inWords } from '@/util/dates'
import EmptyState from '@/components/EmptyState.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import MedicineLink from '@/components/MedicineLink.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import FoldedText from '@/components/FoldedText.vue'
import UsLabelNote from '@/components/UsLabelNote.vue'
import BoxPhoto from '@/components/BoxPhoto.vue'
import SendBoxPhoto from '@/components/SendBoxPhoto.vue'
import { useAuthStore } from '@/stores/store'
import { describePage, hideFromSearch } from '@/util/pageMeta'

// One product's page (docs/audit/2026-10-29-brand-page-and-history-spec.md): identity only, from
// the public product endpoint, which never touches the interaction table.
const route = useRoute()
const auth = useAuthStore()

const product = ref(null)
const loading = ref(false)
const notFound = ref(false)
const failure = ref(null)
let seq = 0

// The router retitles the tab on every navigation; the page names the brand whenever it is shown.
const nameTab = () => {
  if (!product.value) return
  document.title = `${product.value.brand} · ${site.name}`
  describePage(`What MedGuard has on record for ${product.value.brand}: its active ingredients, forms and strengths by country.`)
}
onActivated(() => {
  nameTab()
  // Kept alive: a page come back to reads the list again, so a photo just changed shows.
  if (product.value) void loadPhotos()
})

// Which boxes have a photo. An extra, so it is never waited for and a failure says nothing.
const photos = ref(new Map())
const photosRead = ref(false)
async function loadPhotos() {
  try {
    const { data } = await api.get('/api/public/photos')
    photos.value = new Map(data.map(({ ref, url, credit }) => [ref, { url, credit }]))
    photosRead.value = true
  } catch { /* the page reads as it does with no photos */ }
}
const boxName = (r) => [product.value.brand, asWritten(r.presentation)].filter(Boolean).join(', ')

// The newest address wins: an earlier product's answer that arrives last is dropped.
async function load(id) {
  const mine = ++seq
  product.value = null
  notFound.value = false
  failure.value = null
  if (!/^[1-9]\d*$/.test(id)) { notFound.value = true; hideFromSearch(); return }
  loading.value = true
  void loadPhotos()
  try {
    const { data } = await api.get(`/api/public/products/${id}`)
    if (mine !== seq) return
    product.value = data
    nameTab()
  } catch (e) {
    if (mine !== seq) return
    if (e.kind === 'not-found') { notFound.value = true; hideFromSearch() }
    else failure.value = e
  } finally {
    if (mine === seq) loading.value = false
  }
}

watch(() => route.params.id, (id) => { if (id) void load(id) }, { immediate: true })

// A one-ingredient product's profile is its drug's; a combination's lists its ingredients.
const ingredients = computed(() => (product.value.kind === 'drug'
  ? [{ drugName: product.value.drugName, genericName: product.value.genericName, phName: product.value.phName, className: product.value.className }]
  : product.value.ingredients))
const groups = computed(() => groupForms(product.value.presentations, { brand: product.value.brand }))
const usLabel = computed(() => product.value.usLabel)

// The contents, when the page has more than its summary.
const strip = ref(null)
const here = useSectionSpy(computed(() => (product.value ? jumps.value.map((j) => j.href) : [])), strip)
const jumps = computed(() => {
  const rest = [
    usLabel.value?.boxedWarning && { label: 'US label', href: '#us-label' },
    groups.value.length && { label: 'Forms and strengths', href: '#forms' },
    usLabel.value?.storage && { label: 'Storage', href: '#storage' },
    (registers.value.length || rxnorm.value.length) && { label: 'On record', href: '#on-record' },
    product.value.sameBrand?.length && { label: 'Also under this name', href: '#same-name' },
  ].filter(Boolean)
  return rest.length ? [{ label: 'Summary', href: '#summary' }, ...rest] : []
})

// Each register's fields in its own words, in the order a reader looks for them.
const REF_LABEL = { 'fda-ph': 'FDA registration number', hsa: 'Licence number' }
const FIELDS = {
  'fda-ph': [['issued', 'Issued'], ['expires', 'Valid until'],
    ['application', 'Application'], ['manufacturer', 'Manufacturer'], ['manufacturerCountry', 'Made in'],
    ['importer', 'Importer'], ['distributor', 'Distributor'], ['trader', 'Trader'], ['packaging', 'Packaging']],
  hsa: [['holder', 'Licence holder'], ['manufacturer', 'Manufacturer'],
    ['manufacturerCountry', 'Made in'], ['issued', 'Approved']],
}
const DATES = new Set(['issued', 'expires'])
const rowsOf = (r) => FIELDS[r.kind].filter(([k]) => r[k])
  .map(([k, label]) => ({ label, value: DATES.has(k) ? inWords(r[k]) : r[k] }))

// The Philippines first, then Singapore; the US is one line of RxNorm codes.
const registers = computed(() => ['fda-ph', 'hsa']
  .flatMap((kind) => (product.value.registrations ?? []).filter((r) => r.kind === kind)))
// Several registrations read as a list of boxes, each record opened on request; one is shown whole.
const folded = computed(() => registers.value.length > 1)
const opened = reactive(new Set())
const toggle = (ref) => (opened.has(ref) ? opened.delete(ref) : opened.add(ref))
const rxnorm = computed(() => (product.value.registrations ?? []).filter((r) => r.kind === 'rxnorm').map((r) => r.ref))

// A registration's documents, https only (they come from an outside feed), numbered within a
// kind when it has several: "Package insert", "Package insert 2".
function documentsOf(r) {
  const seen = {}
  return (r.leaflets ?? []).filter((l) => typeof l.link === 'string' && l.link.startsWith('https://')).map((l) => {
    const kind = l.version?.startsWith('PIL_') ? 'Patient information leaflet'
      : l.version?.startsWith('PI_') ? 'Package insert' : 'Document'
    seen[kind] = (seen[kind] ?? 0) + 1
    return { link: l.link, text: `${kind}${seen[kind] > 1 ? ` ${seen[kind]}` : ''} (Philippine FDA)` }
  })
}
</script>

<style scoped>
.brand-state { margin-top: var(--space-6); }
.brand-sources a, .brand-compare a, .same-row a, .reg-docs a, .us-storage a {
  color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}

.brand-summary { display: grid; gap: var(--space-4); }
.brand-section { padding-top: var(--space-6); }
.section-title { margin: 0 0 var(--space-3); font-family: var(--font-body); font-size: var(--step-section); font-weight: 700; color: var(--ink); }

.forms-note { margin: var(--space-2) 0 0; }
.ingredient-list, .form-list, .same-list, .reg-docs { list-style: none; margin: 0; padding: 0; display: grid; }
.ingredient-list, .reg-docs { gap: var(--space-1); }
.ingredient-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); }
.class-name { color: var(--ink-muted); }

.forms-country + .forms-country { margin-top: var(--space-5); }
.forms-country-name { margin: 0 0 var(--space-2); font-family: var(--font-body); font-size: var(--step-body); font-weight: 700; color: var(--ink); }
.form-list, .same-list { border-top: 1px solid var(--rule); }
.form-row, .same-row {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3);
  padding: var(--space-2) 0; border-bottom: 1px solid var(--rule); font-size: var(--step-small); color: var(--ink);
}
.form-name { font-weight: 700; }
.form-name::first-letter { text-transform: capitalize; }
.form-strength:has(+ .form-strength)::after { content: ","; }

.reg { margin: 0 0 var(--space-5); }
.reg-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); margin: 0 0 var(--space-2); font-size: var(--step-body); color: var(--ink); }
.reg-ref { font-size: var(--step-small); color: var(--ink-muted); }
/* A brand can have a dozen boxes, so a photo here is smaller than on the admin page, its caption
   beside it. On a wide screen it sits to the right of the record, adding almost no height. */
.reg .reg-photo { --box-photo: 120px; grid-template-columns: var(--box-photo) minmax(0, 1fr); align-items: end; gap: var(--space-3); margin-bottom: var(--space-2); }
@media (min-width: 960px) {
  /* The photo spans every row, and the last, flexible one takes what it adds, so the words keep their spacing. */
  .reg:has(> .reg-photo) { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-rows: auto auto auto 1fr; column-gap: var(--space-5); }
  .reg:has(> .reg-photo) > * { grid-column: 1; }
  .reg:has(> .reg-photo) > .reg-more { justify-self: start; }
  .reg:has(> .reg-photo) > .reg-photo { grid-column: 2; grid-row: 1 / -1; align-self: start; grid-template-columns: var(--box-photo) 10rem; }
}
.reg-docs { margin-bottom: var(--space-2); font-size: var(--step-small); font-weight: 700; }
.reg-more { display: block; margin-bottom: var(--space-2); }
.reg-caption { margin: 0; font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
/* A folded record prints whole. */
@media print {
  .reg-fields { display: grid !important; }
  .reg-more { display: none; }
}

.us-storage-text { margin: 0 0 var(--space-2); }
.same-where { font-size: var(--step-caption); color: var(--ink-muted); }

.brand-compare { margin: var(--space-6) 0 0; font-size: var(--step-small); font-weight: 700; }
.brand-foot { margin-top: var(--space-7); }
.brand-sources { margin: 0; max-width: 64ch; font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
/* A phone: everything runs to the edges, and Compare is in the top bar. */
@media (max-width: 599.98px) {
  .brand-compare { display: none; }
  .form-list, .same-list { margin-inline: calc(-1*var(--space-4)); }
  .form-row, .same-row { padding-inline: var(--space-4); }
  .reg { margin: 0 calc(-1*var(--space-4)); padding: var(--space-2) var(--space-4); border-top: 1px solid var(--rule); }
  .reg-head { margin-bottom: 0; font-size: var(--step-small); }
  .reg-docs a { display: inline-flex; align-items: center; min-height: var(--control-small); }
  .reg-more { display: inline-flex; align-items: center; min-height: var(--control-height); margin-bottom: 0; }
  .reg-caption { margin-top: var(--space-2); }
  .brand-foot { margin-top: var(--space-6); }
}
</style>
