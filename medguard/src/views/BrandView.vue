<template>
  <div>
    <div class="editorial-container brand-page">
      <nav class="brand-crumb" aria-label="Breadcrumb">
        <RouterLink to="/medicines">Medicines</RouterLink>
      </nav>

      <p v-if="loading" class="mono-line" role="status">Loading…</p>

      <div v-else-if="notFound" class="paper-card brand-missing" role="status">
        <p class="editorial-prose">We could not find that product.</p>
        <RouterLink to="/medicines">Browse all medicines</RouterLink>
      </div>

      <div v-else-if="error" class="error-strip mono-line" role="alert">⚠ {{ error }}</div>

      <template v-else-if="product">
        <EditorialHeader eyebrow="Brand" :title="product.brand" size="heading" rule />
        <p v-if="product.countryCodes?.length" class="brand-where">{{ registeredIn(product.countryCodes) }}</p>
        <!-- The safety note sits under the heading on every page (owner, 2026-11-01). -->
        <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

        <section class="brand-section">
          <span class="brand-label mono-line">{{ ingredients.length > 1 ? 'Active ingredients' : 'Active ingredient' }}</span>
          <ul class="ingredient-list">
            <li v-for="i in ingredients" :key="i.drugName" class="ingredient-row">
              <MedicineLink :name="i.drugName">{{ genericOf(i) || i.drugName }}</MedicineLink>
              <span v-if="i.className" class="class-name">{{ i.className }}</span>
            </li>
          </ul>
          <!-- Shown only when a listing was matched: no line is not "unlisted". -->
          <p v-if="product.formularies?.includes('pndf')" class="formulary-line">
            Listed in the Philippine National Drug Formulary
          </p>
        </section>

        <section v-if="groups.length" class="brand-section">
          <span class="brand-label mono-line">Forms and strengths</span>
          <div v-for="g in groups" :key="g.country" class="forms-country">
            <span v-if="groups.length > 1" class="forms-country-name">{{ countryLabel(g.country) }}</span>
            <ul class="form-list">
              <li v-for="f in g.forms" :key="`${f.dosageForm}|${f.route}`" class="form-row">
                <span class="form-name">{{ formLabel(f.dosageForm, f.route) }}</span>
                <span v-for="s in f.strengths" :key="s" class="form-strength">{{ s }}</span>
              </li>
            </ul>
          </div>
        </section>

        <!-- A US product's own label, as published: its boxed warning, then its storage. The API
             sends one only for a US product, never for a box registered elsewhere. -->
        <section v-if="usLabel && (usLabel.boxedWarning || usLabel.storage)" class="brand-section">
          <UsLabelNote v-if="usLabel.boxedWarning" :text="usLabel.boxedWarning" :set-id="usLabel.setId" :effective="usLabel.effective" />
          <div v-if="usLabel.storage" class="us-storage">
            <span class="brand-label mono-line">Storage (US label)</span>
            <FoldedText :text="usLabel.storage" more="Show all of it" class="us-storage-text" />
            <p class="reg-caption mono-line">
              {{ US_LABEL_NOTE }}
              <!-- The box links the label; with no box, the storage line does. -->
              <a v-if="!usLabel.boxedWarning" :href="dailyMedUrl(usLabel.setId)" target="_blank" rel="noopener noreferrer">The label of {{ inWords(usLabel.effective) }} on DailyMed</a>
            </p>
          </div>
        </section>

        <!-- Each register's own record, as it wrote it; a field it does not state is left out.
             "On record", not "registered": a US product is a record of a product sold. -->
        <section v-if="registers.length || rxnorm.length" class="brand-section">
          <h2 class="section-title">On record</h2>
          <div v-for="r in registers" :key="r.ref" class="reg">
            <!-- Which box it is, then its number, so a registration matches the box in hand. -->
            <p class="reg-head"><strong v-if="r.presentation" class="reg-what">{{ r.presentation }}</strong> <span class="reg-ref">{{ REF_LABEL[r.kind] }} {{ r.ref }}</span></p>
            <!-- The FDA's own documents for this registration, linked, never read. -->
            <ul v-if="documentsOf(r).length" class="reg-docs">
              <li v-for="d in documentsOf(r)" :key="d.link">
                <a :href="d.link" target="_blank" rel="noopener noreferrer">{{ d.text }}</a>
              </li>
            </ul>
            <!-- The rest of its record, folded when the brand has several registrations. -->
            <button
              v-if="folded" type="button" class="reg-more"
              :aria-expanded="String(opened.has(r.ref))" @click="toggle(r.ref)"
            >{{ opened.has(r.ref) ? 'Hide details' : 'Show details' }}</button>
            <dl v-show="!folded || opened.has(r.ref)" class="reg-fields">
              <div v-for="f in rowsOf(r)" :key="f.label" class="reg-field"><dt>{{ f.label }}</dt><dd>{{ f.value }}</dd></div>
            </dl>
          </div>
          <dl v-if="rxnorm.length" class="reg reg-fields">
            <div class="reg-field"><dt>RxNorm product</dt><dd>{{ rxnorm.join(', ') }}</dd></div>
          </dl>
          <p v-if="product.registerDate" class="reg-caption mono-line">FDA register as of {{ inWords(product.registerDate) }}</p>
        </section>

        <section v-if="product.sameBrand?.length" class="brand-section">
          <span class="brand-label mono-line">Also on record under this name</span>
          <ul class="same-list">
            <li v-for="s in product.sameBrand" :key="s.productId" class="same-row">
              <RouterLink :to="`/brands/${s.productId}`">{{ s.ingredients.join(' + ') }}</RouterLink>
              <span class="same-where">{{ registeredIn(s.countryCodes) }}</span>
            </li>
          </ul>
        </section>

        <p class="brand-compare">
          <RouterLink :to="`/compare?a=${productToken(route.params.id)}`">Compare with another medicine</RouterLink>
        </p>

        <footer class="brand-foot">
          <p class="brand-sources mono-line">
            Products: the Philippines from the FDA register, with the package inserts and leaflets the FDA
            publishes linked as it publishes them; Singapore from the HSA register (data.gov.sg); the US from
            RxNorm, with a US product’s label from openFDA. <RouterLink to="/about">Sources and licences</RouterLink>.
          </p>
        </footer>
      </template>
    </div>
  </div>
</template>

<script setup>
import { computed, onActivated, reactive, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PUBLIC_DISCLAIMER, US_LABEL_NOTE, countryLabel, dailyMedUrl, site } from '@/config/site'
import { genericOf, registeredIn } from '@/composables/usePublicDrugProfile'
import { api } from '@/util/api'
import { formLabel, groupForms } from '@/util/presentation'
import { productToken } from '@/util/selection'
import { inWords } from '@/util/dates'
import EditorialHeader from '@/components/EditorialHeader.vue'
import MedicineLink from '@/components/MedicineLink.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import FoldedText from '@/components/FoldedText.vue'
import UsLabelNote from '@/components/UsLabelNote.vue'

// One product's page (docs/audit/2026-10-29-brand-page-and-history-spec.md): identity only, from
// the public product endpoint, which never touches the interaction table.
const route = useRoute()

const product = ref(null)
const loading = ref(false)
const notFound = ref(false)
const error = ref('')
let seq = 0

// The router retitles the tab on every navigation; the page names the brand whenever it is shown.
const nameTab = () => { if (product.value) document.title = `${product.value.brand} · ${site.name}` }
onActivated(nameTab)

// The newest address wins: an earlier product's answer that arrives last is dropped.
async function load(id) {
  const mine = ++seq
  product.value = null
  notFound.value = false
  error.value = ''
  if (!/^[1-9]\d*$/.test(id)) { notFound.value = true; return }
  loading.value = true
  try {
    const { data } = await api.get(`/api/public/products/${id}`)
    if (mine !== seq) return
    product.value = data
    nameTab()
  } catch (e) {
    if (mine !== seq) return
    if (e.status === 404) notFound.value = true
    else error.value = e.message || 'Could not load this product.'
  } finally {
    if (mine === seq) loading.value = false
  }
}

watch(() => route.params.id, (id) => { if (id) load(id) }, { immediate: true })

// A one-ingredient product's profile is its drug's; a combination's lists its ingredients.
const ingredients = computed(() => (product.value.kind === 'drug'
  ? [{ drugName: product.value.drugName, genericName: product.value.genericName, phName: product.value.phName, className: product.value.className }]
  : product.value.ingredients))
const groups = computed(() => groupForms(product.value.presentations, { brand: product.value.brand }))
const usLabel = computed(() => product.value.usLabel)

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
.brand-page { padding-bottom: var(--space-8); }
.brand-crumb { margin: var(--space-6) 0 var(--space-4); font-size: 0.86rem; }
.brand-missing { padding: var(--space-5); }
.brand-missing .editorial-prose { margin: 0 0 var(--space-2); }
.brand-crumb a, .brand-missing a, .brand-sources a, .brand-compare a, .same-row a, .reg-docs a, .us-storage a {
  color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}
.brand-where { margin: var(--space-4) 0 0; font-size: 1.02rem; color: var(--ink); }

.brand-section { padding: var(--space-5) 0 0; }
.brand-label { display: block; margin: 0 0 var(--space-2); text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.72rem; }
.section-title { font-family: var(--font-display); font-size: 1.5rem; font-weight: 500; margin: 0 0 var(--space-3); color: var(--ink); }

.ingredient-list, .form-list, .same-list, .reg-docs { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
.ingredient-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); font-size: 1.02rem; }
.class-name { font-size: 0.9rem; color: var(--ink-muted); }
.formulary-line { margin: var(--space-2) 0 0; font-size: 0.92rem; color: var(--ink); }

.forms-country + .forms-country { margin-top: var(--space-3); }
.forms-country-name { display: block; margin-bottom: var(--space-1); font-size: 0.86rem; font-weight: 600; color: var(--ink-muted); }
.form-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); font-size: 0.95rem; color: var(--ink); }
.form-name { font-weight: 700; }
.form-name::first-letter { text-transform: uppercase; }
.form-strength + .form-strength::before { content: "· "; color: var(--ink-muted); }

.reg { margin: 0 0 var(--space-4); padding: 0 0 var(--space-4); border-bottom: 1px solid var(--rule); }
.reg-fields { display: grid; gap: var(--space-1); margin: 0; }
.reg-field { display: grid; grid-template-columns: minmax(120px, 200px) 1fr; gap: var(--space-3); font-size: 0.95rem; }
.reg-field dt { color: var(--ink-muted); }
.reg-field dd { margin: 0; color: var(--ink); overflow-wrap: anywhere; }
.reg-docs { margin-top: var(--space-3); font-size: 0.92rem; font-weight: 600; }
.reg-caption { margin: 0; }
.reg-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); margin: 0 0 var(--space-2); font-size: 0.98rem; color: var(--ink); }
.reg-ref { font-size: 0.9rem; color: var(--ink-muted); }
.reg-docs + .reg-more, .reg-docs + .reg-fields { margin-top: var(--space-2); }
.reg-more {
  display: block; margin: 0 0 var(--space-2); padding: var(--space-1) 0; background: none; border: none; cursor: pointer;
  font: inherit; font-size: 0.9rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px;
}
/* A folded record prints whole. */
@media print {
  .reg-fields { display: grid !important; }
  .reg-more { display: none; }
}

.us-label-box + .us-storage { margin-top: var(--space-5); }
.us-storage-text { margin: 0 0 var(--space-2); }

.same-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); font-size: 0.95rem; }
.same-where { font-size: 0.86rem; color: var(--ink-muted); }

.brand-compare { margin: var(--space-6) 0 0; font-size: 0.92rem; font-weight: 600; }
.brand-foot { margin-top: var(--space-7); display: grid; gap: var(--space-4); }
.brand-sources { margin: 0; line-height: 1.6; }

@media (max-width: 480px) {
  .reg-field { grid-template-columns: 1fr; gap: 0; }
}
</style>
