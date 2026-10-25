<template>
  <div>
    <div class="editorial-container cmp-page">
      <EditorialHeader
        eyebrow="For everyone"
        title="Is it the same medicine?"
        size="display"
        rule
        lede="Different brands can hold the same medicine. Enter a brand name such as Panadol or
              Advil to see what’s really in it, or enter two to check whether they’re the same."
      />

      <div class="cmp-worktable">
        <!-- Bench: the controls -->
        <div class="cmp-bench">
          <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="cmp-note" />

          <div class="cmp-field">
            <label class="field-label" for="market-select">
              Show brands from
            </label>
            <select id="market-select" v-model="market" class="market-select">
              <option v-for="m in MARKETS" :key="m.code" :value="m.code">{{ m.label }}</option>
              <option :value="ALL_MARKETS">All countries</option>
            </select>
            <p class="market-hint mono-line">
              Brand names differ by country. You can still search for a brand from anywhere —
              this only changes which names are shown.
            </p>
          </div>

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
              <span class="field-no">B</span> Another brand or drug name <span class="opt">(optional)</span>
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

          <div v-if="errorA || errorB" class="error-strip mono-line" role="alert">
            ⚠ {{ errorA || errorB }}
          </div>

          <!-- Examples so it's obvious there's data and how to start -->
          <div class="examples">
            <span class="mono-line examples-label">Not sure where to start? Try</span>
            <div class="example-chips">
              <button
                v-for="ex in examples"
                :key="ex"
                type="button"
                class="example-chip"
                @click="tryExample(ex)"
              >{{ ex }}</button>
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
            </div>
          </div>

          <!-- Identity cards -->
          <div v-if="profiles.length" class="cmp-results">
            <article v-for="(p, i) in profiles" :key="i" class="med-card">
              <div class="med-card-head">
                <span class="label-eyebrow">You looked up</span>
                <h2 class="med-name">{{ p.lookedUp || p.brand || p.drugName }}</h2>
                <span v-if="p.className" class="class-badge mono-line">{{ p.className }}</span>
              </div>

              <!-- The answer: what this brand actually is. A combination lists each of its
                   active ingredients, with the class each belongs to. -->
              <div class="med-ingredient">
                <template v-if="p.kind === 'product'">
                  <span class="ingredient-label mono-line">Active ingredients</span>
                  <ul class="ingredient-list">
                    <li v-for="i in p.ingredients" :key="i.genericName" class="ingredient-item">
                      <span class="ingredient-part">{{ i.genericName }}</span>
                      <span v-if="i.className" class="class-badge mono-line">{{ i.className }}</span>
                    </li>
                  </ul>
                </template>
                <template v-else>
                  <span class="ingredient-label mono-line">Active ingredient</span>
                  <div class="ingredient-name">{{ p.genericName || 'Not recorded' }}</div>
                </template>
                <!-- Shown only when a listing was matched. No line is not "unlisted": a
                     formulary name that matched no medicine leaves no listing either. -->
                <p v-if="p.formularies?.includes('pndf')" class="formulary-line">
                  Listed in the Philippine National Drug Formulary
                </p>
              </div>

              <!-- Brands for the country the reader chose. A brand is only a fact about a
                   country, and the US list comes from RxNorm — showing it to a reader in
                   Singapore names boxes they cannot buy. -->
              <div class="med-brands">
                <template v-if="marketsFor(p, market).length">
                  <div v-for="m in marketsFor(p, market)" :key="m.country" class="market">
                    <div class="market-head">
                      <span class="brands-label mono-line">{{ brandHeading(m.country) }}</span>
                      <span v-if="supplyLabel(m.country, m.legalStatuses)" class="supply-chip mono-line">
                        {{ supplyLabel(m.country, m.legalStatuses) }}
                      </span>
                    </div>
                    <div class="brand-list">
                      <span v-for="b in m.brands.slice(0, BRAND_PREVIEW)" :key="b" class="brand-chip mono-line">{{ b }}</span>
                      <span v-if="!m.brands.length" class="muted">No brands on record</span>
                    </div>
                    <!-- Philippine paracetamol has hundreds of registered brands; the rest
                         wait behind a native fold so the card stays readable. -->
                    <details v-if="m.brands.length > BRAND_PREVIEW" class="brand-more">
                      <summary class="mono-line">All {{ m.brands.length }} brands</summary>
                      <div class="brand-list">
                        <span v-for="b in m.brands.slice(BRAND_PREVIEW)" :key="b" class="brand-chip mono-line">{{ b }}</span>
                      </div>
                    </details>
                  </div>
                </template>

                <!-- Naming the country matters: "no brands here" is a statement about our
                     data, not about the medicine. -->
                <template v-else>
                  <span class="brands-label mono-line">
                    {{ market === ALL_MARKETS ? 'Brands in any country we cover' : brandHeading(market) }}
                  </span>
                  <div class="brand-list">
                    <span class="muted">
                      {{ market === ALL_MARKETS
                        ? 'No brands recorded for this medicine.'
                        : `No brands recorded in ${countryName(market)} for this medicine.` }}
                    </span>
                  </div>
                </template>
              </div>
            </article>
          </div>

          <!-- Placeholder so the readout reads as a waiting specimen tray, not dead space -->
          <EditorialEmptyState v-else stamp="No medicine yet">
            Enter a medicine on the left to see its <em>active ingredient</em>,
            its drug class, and the other brands it goes by.
          </EditorialEmptyState>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { PUBLIC_DISCLAIMER, MARKETS, ALL_MARKETS, defaultMarket } from '@/config/site'
import {
  usePublicDrugProfile, nameOf, verdictFor, countryName, supplyLabel, brandHeading, marketsFor,
} from '@/composables/usePublicDrugProfile'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import EditorialEmptyState from '@/components/EditorialEmptyState.vue'

// Chips shown before the rest of a country's brands fold away.
const BRAND_PREVIEW = 24

// Which country's brands to show. Remembered per browser, because a reader's country
// does not change between visits and asking again every time is noise.
//
// localStorage can throw (private mode, blocked site data), and a remembered value can
// name a country that has since been removed from MARKETS, so both are handled: fall back
// to the default rather than rendering a filter that matches nothing.
const STORAGE_KEY = 'medguard.market'
const isValid = (v) => v === ALL_MARKETS || MARKETS.some((m) => m.code === v)

function storedMarket() {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return isValid(v) ? v : defaultMarket()
  } catch {
    return defaultMarket()
  }
}
const market = ref(storedMarket())
watch(market, (v) => {
  try {
    localStorage.setItem(STORAGE_KEY, v)
  } catch {
    // Remembering is a convenience, not a requirement. A browser that refuses to store
    // it still filters correctly for this visit.
  }
})

const {
  value: nameA, profile: profileA, loading: loadingA, error: errorA,
  items: itemsA, onSearch: onSearchA, loadInitial: loadInitialA,
} = usePublicDrugProfile()
const {
  value: nameB, profile: profileB, loading: loadingB, error: errorB,
  items: itemsB, onSearch: onSearchB, loadInitial: loadInitialB,
} = usePublicDrugProfile()

// Hide the medicine chosen in the other field so the same one can't be picked twice.
const optionsA = computed(() => itemsA.value.filter((i) => i.value !== nameOf(nameB.value)))
const optionsB = computed(() => itemsB.value.filter((i) => i.value !== nameOf(nameA.value)))

// Recognisable brand names (confirmed to resolve) so a first-time visitor can see
// the tool work with one click instead of guessing what to type.
// Each must be one product everywhere: Zovirax stopped being one when its cream became the
// topical form of acyclovir (route-aware matching, 2026-10-25).
const examples = ['Panadol', 'Advil', 'Ventolin', 'Lipitor', 'Glucophage']

// Fill the first box from an example chip; the watcher does the lookup.
function tryExample(name) {
  nameA.value = name
}

const profiles = computed(() => [profileA.value, profileB.value].filter(Boolean))

// Same active ingredient = same medicine; else same class = related; else different.
// The decision itself lives in verdictFor (pure, unit-tested); this only reacts to it.
const verdict = computed(() => verdictFor(profileA.value, profileB.value))
</script>

<style scoped>
/* Worktable: controls on the bench (left), findings on the readout (right).
   Collapses to a single stacked column on narrow screens. */
.cmp-worktable {
  display: grid;
  grid-template-columns: minmax(300px, 380px) 1fr;
  gap: 56px;
  margin-top: 40px;
  align-items: start;
}
@media (max-width: 900px) {
  .cmp-worktable { grid-template-columns: 1fr; gap: 36px; margin-top: 32px; }
}

.cmp-bench { display: flex; flex-direction: column; }
.cmp-note { margin-bottom: 28px; }
.cmp-field { margin-bottom: 4px; }
/* Plain <select>: the platform already ships a country picker that is keyboard
   accessible, screen-reader correct and native on mobile. Styled to the editorial rule,
   not replaced. */
.market-select {
  width: 100%;
  font-family: var(--font-body);
  font-size: 0.95rem;
  color: var(--ink);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--ink);
  border-radius: 0;
  padding: 10px 2px;
  cursor: pointer;
}
.market-select:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.market-hint {
  font-size: 0.72rem;
  color: var(--ink-muted);
  margin: 6px 0 0;
  line-height: 1.45;
}

.cmp-vs {
  display: flex;
  align-items: center;
  gap: 14px;
  font-family: var(--font-display);
  font-style: italic;
  color: var(--ink-muted);
  margin: 18px 0;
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
.opt { color: var(--ink-muted); font-weight: 400; }

.error-strip {
  margin-top: 16px;
}

/* Readout: keep the first finding flush with the top of the bench. */
.cmp-readout > :first-child { margin-top: 0; }

/* Verdict */
.verdict {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 28px;
  border-left-width: 4px;
  padding: 22px 26px;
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
  gap: 20px;
  margin-top: 28px;
}
.med-card {
  border: 1px solid var(--rule-strong);
  border-top: 3px solid var(--brand);
  background: var(--surface-card);
  box-shadow: var(--shadow-soft);
  padding: 24px 26px 26px;
}
.med-card-head {
  display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 12px;
  border-bottom: 1px solid var(--rule);
  padding-bottom: 14px;
  margin-bottom: 18px;
}
.med-card-head .label-eyebrow { flex-basis: 100%; }
.med-name {
  font-family: var(--font-body);
  font-size: 1.6rem;
  font-weight: 700;
  letter-spacing: 0;
  line-height: 1.05;
  margin: 4px 0 0;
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
  padding: 3px 10px;
  align-self: center;
}

/* The active ingredient is the answer, so it reads as the card's hero. */
.med-ingredient { margin-bottom: 18px; }
/* One block per country. The rule between them keeps two markets from reading as one
   long list of brands, which is exactly the confusion this feature exists to remove. */
.market + .market {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--rule);
}
.market-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
/* Supply status is a fact about availability, not a severity — deliberately quiet, and
   never coloured like a warning. */
.supply-chip {
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-muted);
  border: 1px solid var(--rule);
  padding: 1px 7px;
  white-space: nowrap;
  margin-bottom: 6px;
}
.ingredient-label,
.brands-label {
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
.ingredient-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.ingredient-item { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
.ingredient-part {
  font-family: var(--font-body);
  font-size: 1.3rem;
  font-weight: 700;
  line-height: 1.15;
  color: var(--ink);
}
/* A fact about a government list, not about safety: quiet, like the supply chip. */
.formulary-line {
  margin: 8px 0 0;
  font-size: 0.85rem;
  color: var(--ink-muted);
}
.brand-list { display: flex; flex-wrap: wrap; gap: 6px; }
.brand-chip {
  display: inline-block;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  border: 1px solid var(--ink-muted);
  padding: 2px 8px;
  color: var(--ink-muted);
}
.brand-more { margin-top: 8px; }
.brand-more summary {
  cursor: pointer;
  font-size: 0.72rem;
  color: var(--ink-muted);
  margin-bottom: 6px;
}
.brand-more summary:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.brand-list .muted {
  font-family: var(--font-body);
  font-size: 0.85rem;
  color: var(--ink-muted);
}

.examples {
  margin-top: 28px;
  border-top: 1px solid var(--rule);
  padding-top: 18px;
}
.examples-label { display: block; color: var(--ink-muted); font-size: 0.74rem; margin-bottom: 10px; }
.example-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.example-chip {
  font-family: var(--font-mono);
  font-size: 0.76rem;
  letter-spacing: 0.02em;
  color: var(--ink);
  background: var(--surface-card);
  border: 1px solid var(--ink);
  padding: 5px 12px;
  cursor: pointer;
  transition: background var(--dur-fast) var(--ease-out), color var(--dur-fast) var(--ease-out);
}
@media (hover: hover) and (pointer: fine) { .example-chip:hover { background: var(--brand); color: var(--surface-card); } }

</style>
