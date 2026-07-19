<template>
  <div class="paper-bg">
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
            <label class="field-label" for="compare-a">
              <span class="field-no">A</span> Brand or drug name
            </label>
            <v-combobox
              id="compare-a"
              v-model="nameA"
              :items="optionsA"
              :loading="loadingA"
              no-filter
              variant="plain"
              hide-details
              class="editorial-input"
              placeholder="Click to browse, or type e.g. Panadol"
              :item-props="(item) => ({ subtitle: item.subtitle })"
              @update:search="onSearchA"
              @update:focused="(f) => f && loadInitialA()"
            ></v-combobox>
          </div>

          <div class="cmp-vs" aria-hidden="true">vs</div>

          <div class="cmp-field">
            <label class="field-label" for="compare-b">
              <span class="field-no">B</span> Another brand or drug name <span class="opt">(optional)</span>
            </label>
            <v-combobox
              id="compare-b"
              v-model="nameB"
              :items="optionsB"
              :loading="loadingB"
              no-filter
              variant="plain"
              hide-details
              class="editorial-input"
              placeholder="Click to browse, or type e.g. Biogesic"
              :item-props="(item) => ({ subtitle: item.subtitle })"
              @update:search="onSearchB"
              @update:focused="(f) => f && loadInitialB()"
            ></v-combobox>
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
          <div v-if="verdict" class="verdict" :class="verdict.blockClass" role="status">
            <span class="verdict-glyph" aria-hidden="true">{{ verdict.glyph }}</span>
            <div>
              <div class="verdict-label">{{ verdict.label }}</div>
              <div class="verdict-detail">{{ verdict.detail }}</div>
            </div>
          </div>

          <!-- Identity cards -->
          <div v-if="profiles.length" class="cmp-results">
            <article v-for="(p, i) in profiles" :key="i" class="med-card">
              <div class="med-card-head">
                <span class="label-eyebrow">You looked up</span>
                <h2 class="med-name">{{ p.drugName }}</h2>
                <span v-if="p.className" class="class-badge mono-line">{{ p.className }}</span>
              </div>

              <!-- The answer: what this brand actually is. -->
              <div class="med-ingredient">
                <span class="ingredient-label mono-line">Active ingredient</span>
                <div class="ingredient-name">{{ p.genericName || 'Not recorded' }}</div>
              </div>

              <div class="med-brands">
                <span class="brands-label mono-line">Also sold as</span>
                <div class="brand-list">
                  <template v-if="p.brandNames && p.brandNames.length">
                    <span v-for="b in p.brandNames" :key="b" class="brand-chip mono-line">{{ b }}</span>
                  </template>
                  <span v-else class="muted">No other brands on record</span>
                </div>
              </div>
            </article>
          </div>

          <!-- Placeholder so the readout reads as a waiting specimen tray, not dead space -->
          <div v-else class="readout-empty">
            <div class="readout-stamp">No medicine yet</div>
            <div class="readout-glyph" aria-hidden="true">℞</div>
            <p class="readout-text">
              Enter a medicine on the left to see its <em>active ingredient</em>,
              its drug class, and the other brands it’s sold under.
            </p>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { api } from '@/util/api'
import { PUBLIC_DISCLAIMER } from '@/config/site'
import { usePublicDrugSearch } from '@/composables/usePublicDrugSearch'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'

// The combobox model is a suggestion object when one is picked, or a plain string
// when the user types freely. Resolve either to a name to look up.
const nameOf = (v) => (v && typeof v === 'object' ? v.value : v)

// Per-input state: the suggestion search plus the resolved profile. The lookup is
// debounced off the typed/selected value, so free text resolves on a brief pause
// without pressing Enter, and a sequence guard stops a slow earlier response (e.g. a
// half-typed name) from clobbering a newer one.
function useDrugLookup() {
  const { items, onSearch, loadInitial } = usePublicDrugSearch()
  const value = ref(null)
  const profile = ref(null)
  const loading = ref(false)
  const error = ref('')
  let timer = null
  let seq = 0

  watch(value, (v) => {
    clearTimeout(timer)
    error.value = ''
    const name = nameOf(v)
    if (!name) {
      profile.value = null
      return
    }
    timer = setTimeout(() => lookup(name), 300)
  })

  async function lookup(name) {
    const mine = ++seq
    loading.value = true
    try {
      const { data } = await api.get(`/api/public/drugs/${encodeURIComponent(name)}`)
      if (mine === seq) { profile.value = data; error.value = '' }
    } catch {
      if (mine === seq) {
        profile.value = null
        error.value = 'We couldn’t find that medicine. Check the spelling, or pick one from the list.'
      }
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  return { value, profile, loading, error, items, onSearch, loadInitial }
}

const {
  value: nameA, profile: profileA, loading: loadingA, error: errorA,
  items: itemsA, onSearch: onSearchA, loadInitial: loadInitialA,
} = useDrugLookup()
const {
  value: nameB, profile: profileB, loading: loadingB, error: errorB,
  items: itemsB, onSearch: onSearchB, loadInitial: loadInitialB,
} = useDrugLookup()

// Hide the medicine chosen in the other field so the same one can't be picked twice.
const optionsA = computed(() => itemsA.value.filter((i) => i.value !== nameOf(nameB.value)))
const optionsB = computed(() => itemsB.value.filter((i) => i.value !== nameOf(nameA.value)))

// Recognisable brand names (confirmed to resolve) so a first-time visitor can see
// the tool work with one click instead of guessing what to type.
const examples = ['Panadol', 'Advil', 'Zovirax', 'Lipitor', 'Glucophage']

// Fill the first box from an example chip; the watcher does the lookup.
function tryExample(name) {
  nameA.value = name
}

const profiles = computed(() => [profileA.value, profileB.value].filter(Boolean))

// Same active ingredient = same medicine; else same class = related; else different.
// Glyph + text carry the answer so it reads without relying on colour.
const verdict = computed(() => {
  const a = profileA.value
  const b = profileB.value
  if (!a || !b) return null
  const genA = (a.genericName || '').toLowerCase()
  const genB = (b.genericName || '').toLowerCase()
  if (genA && genB && genA === genB) {
    return { blockClass: 'v-same', glyph: '=', label: 'Same medicine', detail: `Both are ${a.genericName}.` }
  }
  const clsA = (a.className || '').toLowerCase()
  const clsB = (b.className || '').toLowerCase()
  if (clsA && clsB && clsA === clsB) {
    return { blockClass: 'v-class', glyph: '≈', label: 'Same drug class', detail: `Different active ingredients, both in ${a.className}.` }
  }
  return { blockClass: 'v-diff', glyph: '≠', label: 'Different medicines', detail: 'Different active ingredients and drug classes.' }
})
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
.cmp-vs {
  display: flex;
  align-items: center;
  gap: 14px;
  font-family: 'Fraunces', serif;
  font-style: italic;
  color: var(--ink-mute);
  margin: 18px 0;
}
.cmp-vs::before, .cmp-vs::after {
  content: "";
  flex: 1;
  height: 1px;
  background: var(--rule);
}
.field-label {
  display: flex; align-items: baseline; gap: 10px;
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.82rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--ink-soft);
  margin-bottom: 4px;
}
.field-no {
  color: var(--amber); border: 1px solid var(--amber);
  padding: 1px 7px; font-size: 0.72rem; font-weight: 600;
}
.opt { color: var(--ink-mute); font-weight: 400; }

.error-strip {
  margin-top: 16px;
  border: 1px solid var(--crimson);
  background: #F6E5E2;
  color: var(--crimson);
  padding: 10px 14px;
  font-size: 0.8rem;
}

/* Readout: keep the first finding flush with the top of the bench. */
.cmp-readout > :first-child { margin-top: 0; }

/* Verdict */
.verdict {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 28px;
  border: 1px solid var(--ink);
  border-left-width: 4px;
  background: var(--paper-warm);
  box-shadow: var(--shadow-soft);
  padding: 22px 26px;
}
.verdict-glyph {
  font-family: 'Fraunces', serif;
  font-size: 2.6rem;
  line-height: 1;
  color: var(--ink);
}
.verdict-label {
  font-family: 'Fraunces', serif;
  font-size: 1.5rem;
  letter-spacing: -0.02em;
  color: var(--ink);
}
.verdict-detail { color: var(--ink-soft); font-size: 0.95rem; margin-top: 2px; }
/* Same 3-tier colour language as interaction severity: green / amber / neutral,
   carried by the = / ≈ / ≠ glyph so it never relies on colour alone. */
.verdict.v-same { border-left-color: var(--moss); background: #EEF3EC; }
.verdict.v-same .verdict-glyph { color: var(--moss); }
.verdict.v-class { border-left-color: var(--amber); background: #FBF1E2; }
.verdict.v-class .verdict-glyph { color: var(--amber); }
.verdict.v-diff { border-left-color: var(--ink-mute); background: var(--paper-deep); }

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
  border-top: 3px solid var(--amber);
  background: var(--paper-warm);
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
  font-family: 'Fraunces', serif;
  font-size: 1.6rem;
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1.05;
  margin: 4px 0 0;
  color: var(--ink);
}
/* Drug-class shown as a category badge, drug-reference style. */
.class-badge {
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.72rem;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--forest);
  border: 1px solid var(--moss);
  background: #EEF3EC;
  padding: 3px 10px;
  align-self: center;
}

/* The active ingredient is the answer, so it reads as the card's hero. */
.med-ingredient { margin-bottom: 18px; }
.ingredient-label,
.brands-label {
  display: block;
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.68rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-mute);
  margin-bottom: 6px;
}
.ingredient-name {
  font-family: 'Fraunces', serif;
  font-size: 1.7rem;
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1.1;
  color: var(--ink);
}
.brand-list { display: flex; flex-wrap: wrap; gap: 6px; }
.brand-chip {
  display: inline-block;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.72rem;
  border: 1px solid var(--ink-mute);
  padding: 2px 8px;
  color: var(--ink-soft);
}
.brand-list .muted {
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.85rem;
  color: var(--ink-mute);
}

.examples {
  margin-top: 28px;
  border-top: 1px solid var(--rule);
  padding-top: 18px;
}
.examples-label { display: block; color: var(--ink-mute); font-size: 0.74rem; margin-bottom: 10px; }
.example-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.example-chip {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.76rem;
  letter-spacing: 0.02em;
  color: var(--ink);
  background: var(--paper-warm);
  border: 1px solid var(--ink);
  padding: 5px 12px;
  cursor: pointer;
  transition: background 0.2s ease, color 0.2s ease;
}
.example-chip:hover { background: var(--ink); color: var(--paper-warm); }

/* Empty readout — a waiting specimen tray rather than blank space */
.readout-empty {
  border: 1px dashed var(--rule-strong);
  background: var(--paper-warm);
  padding: 48px 32px;
  text-align: center;
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  position: relative;
}
@media (max-width: 900px) { .readout-empty { min-height: 200px; padding: 36px 24px; } }
.readout-stamp {
  position: absolute;
  top: 18px; left: 18px;
  font-family: 'Inter Tight', sans-serif;
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--amber);
  border: 1px solid var(--amber);
  padding: 3px 9px;
  transform: rotate(-3deg);
}
.readout-glyph {
  font-family: 'Fraunces', serif;
  font-size: 3.4rem;
  line-height: 1;
  color: var(--ink);
}
.readout-text {
  font-family: 'Fraunces', serif;
  font-style: italic;
  font-size: 1.05rem;
  line-height: 1.5;
  color: var(--ink-soft);
  max-width: 40ch;
  margin: 0;
}
.readout-text em { color: var(--amber); font-style: italic; }
</style>
