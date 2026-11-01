<template>
  <div>
    <div class="editorial-container cmp-page">
      <EditorialHeader
        eyebrow="For everyone"
        title="Is it the same medicine?"
        size="display"
        rule
        lede="Different brands can hold the same medicine. Enter two to see whether they’re the
              same, and what each one contains."
      />

      <div class="cmp-worktable">
        <!-- Bench: the controls -->
        <div class="cmp-bench">
          <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="cmp-note" />

          <div class="cmp-field">
            <label class="field-label" for="compare-a">
              <span class="field-no">A</span> Brand or drug name
            </label>
            <DrugSearchField
              id="compare-a"
              v-model="nameA"
              :items="optionsA"
              :loading="loadingA"
              free-text
              placeholder="Click to browse, or type e.g. Panadol"
              @search="onSearchA"
              @focus="loadInitialA"
            />
          </div>

          <div class="cmp-vs" aria-hidden="true">vs</div>

          <div class="cmp-field">
            <label class="field-label" for="compare-b">
              <span class="field-no">B</span> Another brand or drug name
            </label>
            <DrugSearchField
              id="compare-b"
              v-model="nameB"
              :items="optionsB"
              :loading="loadingB"
              free-text
              placeholder="Click to browse, or type e.g. Biogesic"
              @search="onSearchB"
              @focus="loadInitialB"
            />
          </div>

          <!-- Amber when the name was not looked up (several products, or none on file); red only
               when the lookup itself failed. -->
          <div v-if="strip" :class="strip.failed ? 'error-strip' : 'warn-strip'" class="mono-line" role="alert">
            ⚠ {{ strip.text }}
          </div>

          <!-- Examples so it's obvious there's data and how to start -->
          <div class="examples">
            <span class="mono-line examples-label">Not sure where to start? Try</span>
            <div class="example-chips">
              <button
                v-for="ex in examples"
                :key="ex.join()"
                type="button"
                class="example-chip"
                @click="tryExample(ex)"
              >{{ ex[0] }} and {{ ex[1] }}</button>
            </div>
          </div>
        </div>

        <!-- Readout: the findings -->
        <div class="cmp-readout">
          <!-- Verdict (only when two medicines are chosen) -->
          <div v-if="verdict" class="verdict paper-card" :class="verdict.blockClass" role="status">
            <span class="verdict-glyph" aria-hidden="true">{{ verdict.glyph }}</span>
            <div>
              <div class="verdict-label">{{ verdict.label }}</div>
              <div class="verdict-detail">{{ verdict.detail }}</div>
              <div v-if="verdict.sources" class="verdict-sources">{{ verdict.sources }}</div>
              <!-- What the two come as. Omitted when either was looked up by name: a drug
                   has no forms of its own to compare. -->
              <div v-if="strengthLine" class="verdict-detail strength-line">{{ strengthLine }}</div>
            </div>
          </div>

          <!-- Compare is for two: one medicine alone is half a comparison. -->
          <p v-if="askForSecond" class="cmp-ask mono-line" role="status">Add a second medicine to compare them.</p>

          <!-- Identity cards -->
          <div v-if="cards.length" class="cmp-results">
            <article v-for="({ p, groups, mark }, i) in cards" :key="i" class="med-card">
              <div class="med-card-head">
                <span class="label-eyebrow">You looked up</span>
                <h2 class="med-name">{{ p.lookedUp || p.brand || p.name || p.drugName }}</h2>
                <span v-if="p.className" class="class-badge mono-line">{{ p.className }}</span>
                <p v-if="p.countryCodes?.length" class="med-registered mono-line">
                  {{ registeredIn(p.countryCodes) }}
                </p>
                <RouterLink v-if="p.productId" :to="`/brands/${p.productId}`" class="med-brand-link">Brand details</RouterLink>
                <!-- A medicine looked up by its own name has a page of its own too. -->
                <RouterLink v-else-if="p.drugName && !p.brand && p.kind !== 'combination'" :to="medicineLink(p.drugName)" class="med-brand-link">Medicine details</RouterLink>
              </div>

              <!-- The answer: what this brand actually is. A combination lists each of its
                   active ingredients, with the class each belongs to; so does a combination
                   name (Co-amoxiclav), which has no countries or forms of its own. -->
              <div class="med-ingredient">
                <template v-if="p.kind === 'product' || p.kind === 'combination'">
                  <span class="ingredient-label mono-line">Active ingredients</span>
                  <ul class="ingredient-list">
                    <li v-for="i in p.ingredients" :key="i.genericName" class="ingredient-item">
                      <span class="ingredient-part">
                        <MedicineLink v-if="i.drugName" :name="i.drugName">{{ genericOf(i) }}</MedicineLink>
                        <template v-else>{{ genericOf(i) }}</template>
                      </span>
                      <span v-if="i.className" class="class-badge mono-line">{{ i.className }}</span>
                    </li>
                  </ul>
                </template>
                <template v-else>
                  <span class="ingredient-label mono-line">Active ingredient</span>
                  <div class="ingredient-name">
                    <MedicineLink v-if="p.drugName && p.genericName" :name="p.drugName">{{ genericOf(p) }}</MedicineLink>
                    <template v-else>{{ p.genericName || 'Not recorded' }}</template>
                  </div>
                </template>
                <!-- Shown only when a listing was matched. No line is not "unlisted": a
                     formulary name that matched no medicine leaves no listing either. -->
                <p v-if="p.formularies?.includes('pndf')" class="formulary-line">
                  Listed in the Philippine National Drug Formulary
                </p>
              </div>

              <!-- What this product comes as, by country then form. "In both" is the
                   strength match's own finding, never a comparison of the two cards' text. -->
              <div v-if="groups.length" class="med-forms">
                <span class="ingredient-label mono-line">Forms and strengths</span>
                <div v-for="g in groups" :key="g.country" class="forms-country">
                  <span v-if="p.countryCodes?.length > 1" class="forms-country-name">{{ countryName(g.country) }}</span>
                  <ul class="form-list">
                    <li v-for="f in g.forms" :key="`${f.dosageForm}|${f.route}`" class="form-row">
                      <span class="form-name">{{ formLabel(f.dosageForm, f.route) }}</span>
                      <span v-for="s in f.strengths" :key="s" class="form-strength">{{ s }} <span
                        v-if="mark(f, s)" class="in-both">in both</span></span>
                    </li>
                  </ul>
                </div>
              </div>
            </article>
          </div>

          <!-- Placeholder so the readout reads as a waiting specimen tray, not dead space -->
          <EditorialEmptyState v-else stamp="No medicine yet">
            Enter two medicines to see whether they’re the same, with each one’s
            <em>active ingredient</em>, drug class and, for a brand, the forms it comes in.
          </EditorialEmptyState>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PUBLIC_DISCLAIMER } from '@/config/site'
import { medicineLink } from '@/util/medicineLink'
import {
  usePublicDrugProfile, nameOf, verdictFor, countryName, registeredIn, genericOf,
} from '@/composables/usePublicDrugProfile'
import { api } from '@/util/api'
import { formLabel, groupForms, inBoth, strengthMatch } from '@/util/presentation'
import { productIdOf } from '@/util/selection'
import EditorialHeader from '@/components/EditorialHeader.vue'
import MedicineLink from '@/components/MedicineLink.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import EditorialEmptyState from '@/components/EditorialEmptyState.vue'

const {
  value: nameA, profile: profileA, loading: loadingA, error: errorA, failed: failedA,
  items: itemsA, onSearch: onSearchA, loadInitial: loadInitialA,
} = usePublicDrugProfile()
const {
  value: nameB, profile: profileB, loading: loadingB, error: errorB, failed: failedB,
  items: itemsB, onSearch: onSearchB, loadInitial: loadInitialB,
} = usePublicDrugProfile()

const strip = computed(() => (errorA.value ? { text: errorA.value, failed: failedA.value }
  : errorB.value ? { text: errorB.value, failed: failedB.value } : null))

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
  } catch { /* not found: leave the pick empty */ }
}
// Watched, not read once: the page is kept alive between visits, so a second Compare link from
// a medicine page reuses it with a new address (review, 2026-10-27).
watch(() => [route.query.a, route.query.b], ([a, b]) => {
  preselect(a, nameA)
  preselect(b, nameB)
}, { immediate: true })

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
const askForSecond = computed(() => cards.value.length === 1 && !(nameOf(nameA.value) && nameOf(nameB.value)))

// One card per loaded pick: its forms by country, and which of them the other pick also
// comes as (none while only one is loaded).
const cards = computed(() => {
  const both = [profileA.value, profileB.value]
  return both.flatMap((p, i) => (p
    ? [{ p, groups: groupForms(p.presentations, { brand: p.brand }), mark: inBoth(p, both[1 - i]) }]
    : []))
})

// Same active ingredient = same medicine; else same class = related; else different.
// The decision itself lives in verdictFor (pure, unit-tested); this only reacts to it.
const verdict = computed(() => verdictFor(profileA.value, profileB.value))
const strengthLine = computed(() => (verdict.value ? strengthMatch(profileA.value, profileB.value).line : null))
</script>

<style scoped>
/* Worktable: controls on the bench (left), findings on the readout (right).
   Collapses to a single stacked column on narrow screens. */
.cmp-worktable {
  display: grid;
  grid-template-columns: minmax(300px, 380px) 1fr;
  gap: var(--space-8);
  margin-top: var(--space-7);
  align-items: start;
}
@media (max-width: 900px) {
  .cmp-worktable { grid-template-columns: 1fr; gap: var(--space-6); margin-top: var(--space-6); }
}

.cmp-bench { display: flex; flex-direction: column; }
.cmp-note { margin-bottom: var(--space-6); }
.cmp-field { margin-bottom: var(--space-1); }

.cmp-vs {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  font-family: var(--font-display);
  font-style: italic;
  color: var(--ink-muted);
  margin: var(--space-4) 0;
}
.cmp-vs::before, .cmp-vs::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--rule);
}
.field-no {
  color: var(--brand); border: 1px solid var(--brand);
  padding: 1px 7px; font-size: 0.72rem; font-weight: 600;
}

.error-strip, .warn-strip {
  margin-top: var(--space-4);
}
.cmp-ask { margin: 0 0 var(--space-4); font-size: 0.86rem; color: var(--ink); }

/* Readout: keep the first finding flush with the top of the bench. */
.cmp-readout > :first-child { margin-top: 0; }

/* Verdict */
.verdict {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  margin-top: var(--space-6);
  border-left-width: 4px;
  padding: var(--space-5) var(--space-5);
}
.verdict-glyph {
  font-family: var(--font-display);
  font-size: 2.6rem;
  line-height: 1;
  color: var(--ink);
}
.verdict-label {
  font-family: var(--font-display);
  font-size: 1.5rem;
  letter-spacing: -0.02em;
  color: var(--ink);
}
.verdict-detail { color: var(--ink-muted); font-size: 0.95rem; margin-top: 2px; }
.verdict-sources { color: var(--ink); font-size: 0.95rem; font-weight: 700; margin-top: 6px; }
.strength-line { margin-top: 6px; }
/* The verdict is about identity, not safety, so it never borrows a severity colour.
   The = / ∩ / ≈ / ≠ glyph and the label carry it. */
.verdict.v-same,
.verdict.v-shared,
.verdict.v-class { border-left-color: var(--brand); background: var(--brand-tint); }
.verdict.v-same .verdict-glyph,
.verdict.v-shared .verdict-glyph,
.verdict.v-class .verdict-glyph { color: var(--brand); }
.verdict.v-diff { border-left-color: var(--ink-muted); background: var(--surface-panel); }

/* Cards — one result fills the readout, two split it evenly (auto-fit collapses
   the empty track so a single card never floats at half width). */
.cmp-results {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: var(--space-5);
  margin-top: var(--space-6);
}
.med-card {
  border: 1px solid var(--rule-strong);
  border-top: 3px solid var(--brand);
  background: var(--surface-card);
  box-shadow: var(--shadow-soft);
  padding: var(--space-5) var(--space-5) var(--space-5);
}
.med-card-head {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--rule);
  padding-bottom: var(--space-4);
  margin-bottom: var(--space-4);
}
.med-card-head .label-eyebrow { flex-basis: 100%; }
.med-registered { flex-basis: 100%; margin: 0; color: var(--ink-muted); }
.med-brand-link { flex-basis: 100%; font-size: 0.86rem; font-weight: 600; color: var(--brand); text-decoration: underline; text-underline-offset: 3px; }
.med-name {
  font-family: var(--font-body);
  font-size: 1.6rem;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.05;
  margin: var(--space-1) 0 0;
  color: var(--ink);
}
/* Drug-class shown as a category badge, drug-reference style. */
.class-badge {
  font-family: var(--font-body);
  font-size: 0.72rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--brand-strong);
  border: 1px solid var(--brand);
  background: var(--brand-tint);
  padding: 3px var(--space-3);
  align-self: center;
}

/* The active ingredient is the answer, so it reads as the card's hero. */
.med-ingredient { margin-bottom: var(--space-4); }
.ingredient-label {
  display: block;
  font-family: var(--font-body);
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-muted);
  margin-bottom: 6px;
}
.ingredient-name {
  font-family: var(--font-body);
  font-size: 1.7rem;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.1;
  color: var(--ink);
}
.ingredient-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-2); }
.ingredient-item { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); }
.ingredient-part {
  font-family: var(--font-body);
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.15;
  color: var(--ink);
}
/* A fact about a government list, not about safety: quiet. */
.formulary-line {
  margin: var(--space-2) 0 0;
  font-size: 0.85rem;
  color: var(--ink-muted);
}

/* Forms and strengths: one block per country, a line per form. */
.forms-country + .forms-country {
  margin-top: var(--space-3);
  padding-top: var(--space-3);
  border-top: 1px solid var(--rule);
}
.forms-country-name {
  display: block;
  font-size: 0.72rem;
  font-weight: 600;
  color: var(--ink-muted);
  margin-bottom: var(--space-1);
}
.forms-country-name::first-letter { text-transform: uppercase; }
.form-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-1); }
.form-row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--space-2); font-size: 0.92rem; color: var(--ink); }
.form-name { display: inline-block; font-weight: 700; }
.form-name::first-letter { text-transform: uppercase; }
.form-strength + .form-strength::before { content: "· "; color: var(--ink-muted); }
/* Identity, not safety: the brand's own tint, like the class badge, never a severity colour. */
.in-both {
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--brand-strong);
  border: 1px solid var(--brand);
  background: var(--brand-tint);
  padding: 0 6px;
  white-space: nowrap;
}

.examples {
  margin-top: var(--space-6);
  border-top: 1px solid var(--rule);
  padding-top: var(--space-4);
}
.examples-label { display: block; color: var(--ink-muted); font-size: 0.74rem; margin-bottom: var(--space-3); }
.example-chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.example-chip {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  letter-spacing: 0.02em;
  color: var(--ink);
  background: var(--surface-card);
  border: 1px solid var(--ink);
  padding: 5px var(--space-3);
  cursor: pointer;
  transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
}
@media (hover: hover) and (pointer: fine) { .example-chip:hover { background: var(--brand); color: var(--surface-card); } }

</style>
