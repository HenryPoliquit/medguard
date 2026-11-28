<template>
  <div class="page-wide">
    <PageHeader
      title="Is it the same medicine?"
      description="Different brands can hold the same medicine. Enter two to see whether they’re the same, and what each one contains."
      :phone-description="false"
    />
    <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="page-note" />

    <div class="cmp-fields">
      <div>
        <label class="field-label" :class="{ 'd-sr-only': isPhone }" for="compare-a">Brand or drug name</label>
        <DrugSearchField
          id="compare-a"
          v-model="nameA"
          :items="optionsA"
          :loading="loadingA"
          free-text
          :placeholder="isPhone ? 'Brand or drug name' : 'Click to browse, or type e.g. Panadol'"
          @search="onSearchA"
          @focus="loadInitialA"
        />
      </div>
      <div>
        <label class="field-label" :class="{ 'd-sr-only': isPhone }" for="compare-b">Another brand or drug name</label>
        <DrugSearchField
          id="compare-b"
          v-model="nameB"
          :items="optionsB"
          :loading="loadingB"
          free-text
          :placeholder="isPhone ? 'Another brand or drug name' : 'Click to browse, or type e.g. Biogesic'"
          @search="onSearchB"
          @focus="loadInitialB"
        />
      </div>
    </div>

    <!-- Amber when the name was not looked up (several products, or none on file); a failed
         lookup says so in red, and is never worded as "couldn't find". -->
    <div v-if="warning" class="warn-strip cmp-state" role="alert">
      <p class="cmp-warn-say">{{ warning.text }}</p>
      <ul v-if="warning.choices.length" class="cmp-choices">
        <li v-for="c in warning.choices" :key="c.productId">
          <button type="button" class="cmp-choice" @click="pick(c)">
            <span class="cmp-choice-what">{{ c.ingredients.map(phName).join(' + ') }}</span> {{ registeredIn(c.countryCodes) }}
          </button>
        </li>
      </ul>
    </div>
    <FailedState v-if="failure" :error="failure" class="cmp-state" @retry="retryFailed" />

    <!-- The answer in words, above the table it comes from. About identity, not safety, so it
         never borrows a severity colour. -->
    <div v-if="verdict" class="verdict" role="status">
      <p class="verdict-label">{{ verdict.label }}</p>
      <p class="verdict-detail">{{ verdict.detail }}</p>
      <p v-if="verdict.sources" class="verdict-sources">{{ verdict.sources }}</p>
      <!-- Omitted when either was looked up by name: a drug has no forms of its own to compare. -->
      <p v-if="strengthLine" class="verdict-detail strength-line">{{ strengthLine }}</p>
    </div>

    <LoadingLine v-if="loadingA || loadingB" what="the medicine" class="cmp-state" />
    <!-- Compare is for two: one medicine alone is half a comparison. -->
    <p v-else-if="askForSecond" class="cmp-ask" role="status">Add a second medicine to compare them.</p>

    <template v-if="columns.length">
      <!-- The roles keep it a table for a screen reader once a phone's CSS stacks its rows. -->
      <table class="cmp-table" :class="{ 'is-one': columns.length === 1 }" role="table" aria-label="The medicines compared">
        <thead role="rowgroup">
          <tr role="row">
            <td class="cmp-corner" role="cell"></td>
            <th v-for="({ p }, i) in columns" :key="i" class="cmp-col" scope="col" role="columnheader">
              <span class="cmp-name">{{ p.lookedUp || p.brand || p.name || p.drugName }}</span>
              <RouterLink v-if="p.productId" :to="`/brands/${p.productId}`" class="cmp-link">Brand details</RouterLink>
              <!-- A medicine looked up by its own name has a page of its own too. -->
              <RouterLink v-else-if="p.drugName && !p.brand && p.kind !== 'combination'" :to="medicineLink(p.drugName)" class="cmp-link">Medicine details</RouterLink>
            </th>
          </tr>
        </thead>
        <tbody role="rowgroup">
          <tr v-if="filled((p) => p.countryCodes?.length)" role="row">
            <th scope="row" role="rowheader">Where on record</th>
            <td v-for="({ p }, i) in columns" :key="i" role="cell">{{ p.countryCodes?.length ? registeredIn(p.countryCodes) : '' }}</td>
          </tr>

          <!-- The answer: what each one actually is. A combination lists each active ingredient
               with the class it belongs to, and so does a combination name (Co-amoxiclav). -->
          <tr role="row">
            <th scope="row" role="rowheader">{{ filled(isCombination) ? 'Active ingredients' : 'Active ingredient' }}</th>
            <td v-for="({ p, shared }, i) in columns" :key="i" role="cell">
              <ul class="ingredient-list">
                <li v-for="part in partsOf(p)" :key="part.genericName ?? part.drugName" class="ingredient-item">
                  <component :is="shared(part) ? 'mark' : 'span'" class="ingredient-part" :class="{ hl: shared(part) }">
                    <MedicineLink v-if="part.drugName && genericOf(part)" :name="part.drugName">{{ genericOf(part) }}</MedicineLink>
                    <template v-else>{{ genericOf(part) || 'Not recorded' }}</template>
                  </component>
                  <span v-if="isCombination(p) && part.className" class="class-name">{{ part.className }}</span>
                </li>
              </ul>
            </td>
          </tr>

          <tr v-if="filled((p) => !isCombination(p) && p.className)" role="row">
            <th scope="row" role="rowheader">Class</th>
            <td v-for="({ p }, i) in columns" :key="i" role="cell">{{ isCombination(p) ? '' : p.className }}</td>
          </tr>

          <!-- What each product comes as, by country then form. The mark is the strength match's
               own finding, never a comparison of the two columns' text. -->
          <tr v-if="columns.some((c) => c.groups.length)" role="row">
            <th scope="row" role="rowheader">Forms and strengths</th>
            <td v-for="({ p, groups, mark }, i) in columns" :key="i" role="cell">
              <div v-for="g in groups" :key="g.country" class="forms-country">
                <span v-if="p.countryCodes?.length > 1" class="forms-country-name">{{ countryLabel(g.country) }}</span>
                <ul class="form-list">
                  <li v-for="f in g.forms" :key="`${f.dosageForm}|${f.route}`" class="form-row">
                    <span class="form-name">{{ formLabel(f.dosageForm, f.route) }}</span>
                    <component
                      :is="mark(f, s) ? 'mark' : 'span'" v-for="s in f.strengths" :key="s"
                      class="form-strength" :class="{ hl: mark(f, s) }"
                    >{{ s }}</component>
                  </li>
                </ul>
              </div>
            </td>
          </tr>

          <!-- Only when a listing was matched. A blank is not "unlisted": a formulary name that
               matched no medicine leaves no listing either. -->
          <tr v-if="filled((p) => p.formularies?.includes('pndf'))" role="row">
            <th scope="row" role="rowheader">Formulary</th>
            <td v-for="({ p }, i) in columns" :key="i" role="cell">{{ p.formularies?.includes('pndf') ? 'Listed in the Philippine National Drug Formulary' : '' }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="anyMarked" class="cmp-key"><mark class="hl">Marked</mark> means both have it.</p>
      <p v-if="columns.some(({ p }) => strengthsByPosition(p))" class="cmp-key cmp-order-note">{{ STRENGTHS_BY_POSITION }}</p>
    </template>

    <EmptyState v-else-if="!loadingA && !loadingB" class="cmp-state">
      Enter two medicines to see whether they’re the same, with each one’s active ingredient, drug
      class and, for a brand, the forms it comes in.
      <template #action>
        <span class="examples-label">Not sure where to start? Try</span>
        <div class="example-chips">
          <button
            v-for="ex in examples" :key="ex.join()"
            type="button" class="example-chip btn-secondary btn-small" @click="tryExample(ex)"
          >{{ ex[0] }} and {{ ex[1] }}</button>
        </div>
      </template>
    </EmptyState>
  </div>
</template>

<script setup>
import { useIsPhone } from '@/composables/useMedia'
import { phName } from '@/util/phNames'
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PUBLIC_DISCLAIMER, STRENGTHS_BY_POSITION, countryLabel } from '@/config/site'
import { medicineLink } from '@/util/medicineLink'
import {
  usePublicDrugProfile, nameOf, verdictFor, registeredIn, genericOf, partsOf, sharedWith,
} from '@/composables/usePublicDrugProfile'
import { api } from '@/util/api'
import { formLabel, groupForms, inBoth, strengthMatch, strengthsByPosition } from '@/util/presentation'
import { productIdOf, productToken } from '@/util/selection'
import EmptyState from '@/components/EmptyState.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import MedicineLink from '@/components/MedicineLink.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'

const {
  value: nameA, profile: profileA, loading: loadingA, error: errorA, choices: choicesA, failure: failureA, retry: retryA,
  items: itemsA, onSearch: onSearchA, loadInitial: loadInitialA,
} = usePublicDrugProfile()
const {
  value: nameB, profile: profileB, loading: loadingB, error: errorB, choices: choicesB, failure: failureB, retry: retryB,
  items: itemsB, onSearch: onSearchB, loadInitial: loadInitialB,
} = usePublicDrugProfile()

const warning = computed(() => (errorA.value ? { text: errorA.value, choices: choicesA.value, field: nameA }
  : errorB.value ? { text: errorB.value, choices: choicesB.value, field: nameB } : null))
// A name that matches several products: the one chosen is looked up by its id.
const pick = (c) => { warning.value.field.value = { title: c.brand, value: productToken(c.productId) } }

// A link's product that could not be read for an outage, as against one that is not found.
const preselectFailure = ref(null)
const failure = computed(() => failureA.value ?? failureB.value ?? preselectFailure.value)
function retryFailed() {
  if (failureA.value) void retryA()
  if (failureB.value) void retryB()
  if (preselectFailure.value) preselectBoth(route.query.a, route.query.b)
}

// The medicine pages link here with what to start from: /compare?a=product:28928&b=Warfarin.
// A product token is picked under its brand (the field shows the brand, as a pick from the
// list does); a plain name is typed as it is. A product that is not found leaves the field empty.
const route = useRoute()
// The brand arrives after a request; a reader who typed or picked in the meantime keeps it.
async function preselect(token, field) {
  if (typeof token !== 'string' || !token.trim()) return
  const id = productIdOf(token)
  if (id === null) { field.value = token.trim(); return }
  const before = field.value
  try {
    const { data } = await api.get(`/api/public/products/${id}`)
    if (field.value === before) field.value = { title: data.brand ?? token, value: token }
  } catch (e) {
    // Not found leaves the pick empty; anything else is a failure, said as one, never a missing medicine.
    if (e.kind !== 'not-found') preselectFailure.value = e
  }
}
function preselectBoth(a, b) {
  preselectFailure.value = null
  void preselect(a, nameA)
  void preselect(b, nameB)
}
// Watched, not read once: the page is kept alive between visits, so a second Compare link from
// a medicine page reuses it with a new address (review, 2026-10-27).
watch(() => [route.query.a, route.query.b], ([a, b]) => preselectBoth(a, b), { immediate: true })

// Hide the medicine chosen in the other field so the same one can't be picked twice.
const optionsA = computed(() => itemsA.value.filter((i) => i.value !== nameOf(nameB.value)))
const optionsB = computed(() => itemsB.value.filter((i) => i.value !== nameOf(nameA.value)))

// Pairs of recognisable brands (confirmed to resolve) so a first-time visitor sees a comparison
// with one click: the same medicine, the same drug class, and a shared ingredient (ibuprofen).
// Each must be one product everywhere: Zovirax stopped being one when its cream became the
// topical form of acyclovir (route-aware matching, 2026-10-25). Checked on 2026-10-31.
const examples = [['Panadol', 'Biogesic'], ['Lipitor', 'Crestor'], ['Alaxan', 'Medicol']]

// Fill both boxes from an example pair; the watchers do the lookups.
function tryExample([a, b]) {
  nameA.value = a
  nameB.value = b
}

// One medicine on its own, with the other field empty: ask for the second.
const askForSecond = computed(() => columns.value.length === 1 && !(nameOf(nameA.value) && nameOf(nameB.value)))

// One column per loaded pick: its forms by country, and which of its strengths and ingredients
// the other pick also has (none while only one is loaded).
const columns = computed(() => {
  const both = [profileA.value, profileB.value]
  return both.flatMap((p, i) => (p
    ? [{ p, groups: groupForms(p.presentations, { brand: p.brand }), mark: inBoth(p, both[1 - i]), shared: sharedWith(both[1 - i]) }]
    : []))
})
// A brand of one medicine carries a one-item ingredient list, so a combination is more than one.
const isCombination = (p) => p.ingredients?.length > 1
// A row shows when at least one column has something for it.
const filled = (has) => columns.value.some(({ p }) => has(p))
// Colour never says it alone: anything marked gets the key beneath the table.
const anyMarked = computed(() => columns.value.length === 2 && (
  columns.value.some(({ p, shared }) => partsOf(p).some(shared))
  || strengthMatch(profileA.value, profileB.value).shared.length > 0))

// Same active ingredient = same medicine; else same class = related; else different.
// The decision itself lives in verdictFor (pure, unit-tested); this only reacts to it.
const verdict = computed(() => verdictFor(profileA.value, profileB.value))
const strengthLine = computed(() => (verdict.value ? strengthMatch(profileA.value, profileB.value).line : null))

const isPhone = useIsPhone()
</script>

<style scoped>
.cmp-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-5); margin-top: var(--space-6); }
.cmp-state { margin-top: var(--space-5); }

.cmp-warn-say { margin: 0; }
.cmp-choices { list-style: none; margin: var(--space-2) 0 0; padding: 0; display: grid; gap: var(--space-1); }
.cmp-choice {
  padding: var(--space-1) 0; background: none; border: none; cursor: pointer; text-align: left;
  font: inherit; color: inherit; text-decoration: underline; text-underline-offset: 3px;
}
.cmp-choice-what { font-weight: 700; }

.verdict { display: grid; gap: var(--space-1); margin-top: var(--space-6); }
.verdict p { margin: 0; color: var(--ink); }
.verdict-label { font-size: var(--step-section); font-weight: 800; line-height: 1.2; }
.verdict-detail { font-size: var(--step-body); }
.verdict-sources { font-size: var(--step-body); font-weight: 700; }
.cmp-ask { margin: var(--space-5) 0 0; font-size: var(--step-small); color: var(--ink); }

.cmp-table { width: 100%; margin-top: var(--space-5); border-collapse: collapse; table-layout: fixed; font-size: var(--step-small); }
.cmp-table th, .cmp-table td {
  padding: var(--space-3) var(--space-4) var(--space-3) 0; border-bottom: 1px solid var(--rule);
  text-align: left; vertical-align: top; font-weight: 400; color: var(--ink); overflow-wrap: anywhere;
}
.cmp-table thead th, .cmp-table thead td { border-bottom: 1px solid var(--rule-strong); }
.cmp-corner, .cmp-table tbody th { width: 11rem; }
.cmp-table tbody th { color: var(--ink-muted); }
.cmp-name { display: block; font-size: var(--step-section); font-weight: 800; line-height: 1.2; }
.cmp-link { color: var(--brand); font-weight: 700; text-decoration: underline; text-underline-offset: 3px; }

.ingredient-list, .form-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
.ingredient-item, .form-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-2); }
.ingredient-part { font-size: var(--step-body); font-weight: 700; }
.class-name { color: var(--ink-muted); }
.forms-country + .forms-country { margin-top: var(--space-3); }
.forms-country-name { display: block; margin-bottom: var(--space-1); font-weight: 700; color: var(--ink-muted); }
.form-name { font-weight: 700; }
.form-name::first-letter { text-transform: capitalize; }
.form-strength:has(+ .form-strength)::after { content: ","; }

.cmp-key { margin: var(--space-2) 0 0; font-size: var(--step-caption); color: var(--ink-muted); }

.examples-label { display: block; margin-bottom: var(--space-2); font-size: var(--step-small); color: var(--ink-muted); }
.example-chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }

/* A finger needs more than the words' own height, below the desktop. */
@media (max-width: 959.98px) {
  .cmp-link, .ingredient-part :deep(.med-link) { display: inline-flex; align-items: center; min-height: 1.5rem; }
}
/* A phone: the answer first, in a band. Below it two columns under names that stay in view, each
   row's label above its values, and the name itself the link to its details. */
@media (max-width: 599.98px) {
  .cmp-fields { grid-template-columns: minmax(0, 1fr); gap: var(--space-2); margin-top: var(--space-3); }
  .verdict {
    margin: var(--space-3) calc(-1*var(--space-4)) 0; padding: var(--space-3) var(--space-4);
    background: var(--surface-card); border-block: 1px solid var(--rule);
  }
  .verdict-detail, .verdict-sources { font-size: var(--step-small); line-height: 1.45; }

  .cmp-table, .cmp-table thead, .cmp-table tbody { display: block; }
  .cmp-table { width: auto; margin: 0 calc(-1*var(--space-4)); }
  .cmp-table thead {
    position: sticky; top: var(--v-layout-top); z-index: 2;
    background: var(--surface-card); border-bottom: 1px solid var(--rule-strong);
  }
  .cmp-table tr {
    display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--space-3);
    padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule);
  }
  .cmp-table thead tr { border-bottom: none; }
  .cmp-table.is-one tr { grid-template-columns: minmax(0, 1fr); }
  .cmp-corner { display: none; }
  .cmp-table th, .cmp-table td, .cmp-table thead th, .cmp-table thead td { padding: 0; border-bottom: none; }
  .cmp-table tbody th { grid-column: 1 / -1; width: auto; font-size: var(--step-caption); }
  .cmp-col { position: relative; }
  .cmp-name { font-size: var(--step-body); }
  .cmp-name:has(+ .cmp-link) { color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
  .cmp-link { position: absolute; inset: calc(-1*var(--space-2)) 0; overflow: hidden; color: transparent; text-decoration: none; }
  .ingredient-item { display: grid; gap: 0; }
  .ingredient-part { justify-self: start; font-size: var(--step-small); }
  .class-name { font-size: var(--step-caption); }
  .form-name { flex-basis: 100%; }
  .forms-country-name { font-size: var(--step-caption); }
}
</style>
