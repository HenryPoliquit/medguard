<template>
  <div class="paper-bg">
    <div class="editorial-container editorial-container--narrow">
      <EditorialHeader
        eyebrow="§ For everyone"
        title="Is it the same medicine?"
        size="display"
        rule
        lede="Brands can look different but hold the same medicine. Type one name to see what’s
              in it, or two to check whether they’re the same thing."
      />

      <ReferenceNote variant="block" :text="PUBLIC_DISCLAIMER" class="mt-6" />

      <div class="compare-inputs mt-8">
        <div class="cmp-field">
          <label class="field-label" for="compare-a">
            <span class="field-no">A</span> A medicine
          </label>
          <v-autocomplete
            id="compare-a"
            v-model="nameA"
            :items="itemsA"
            :loading="loadingA"
            no-filter
            auto-select-first
            variant="plain"
            hide-details
            class="editorial-input"
            placeholder="e.g. Panadol, or paracetamol"
            @update:search="onSearchA"
          ></v-autocomplete>
        </div>

        <div class="cmp-vs" aria-hidden="true">vs</div>

        <div class="cmp-field">
          <label class="field-label" for="compare-b">
            <span class="field-no">B</span> Another medicine <span class="opt">(optional)</span>
          </label>
          <v-autocomplete
            id="compare-b"
            v-model="nameB"
            :items="itemsB"
            :loading="loadingB"
            no-filter
            auto-select-first
            variant="plain"
            hide-details
            class="editorial-input"
            placeholder="e.g. Biogesic"
            @update:search="onSearchB"
          ></v-autocomplete>
        </div>
      </div>

      <div v-if="errorA || errorB" class="error-strip mono-line" role="alert">
        ⚠ {{ errorA || errorB }}
      </div>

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
        <article v-for="p in profiles" :key="p.drugName" class="med-card">
          <div class="med-card-head">
            <span class="label-eyebrow">You looked up</span>
            <h2 class="med-name">{{ p.drugName }}</h2>
          </div>
          <dl class="med-dl">
            <div><dt>Active ingredient</dt><dd>{{ p.genericName || 'Not recorded' }}</dd></div>
            <div><dt>Drug class</dt><dd>{{ p.className || 'Not recorded' }}</dd></div>
            <div>
              <dt>Also sold as</dt>
              <dd>
                <template v-if="p.brandNames && p.brandNames.length">
                  <span v-for="b in p.brandNames" :key="b" class="brand-chip mono-line">{{ b }}</span>
                </template>
                <span v-else class="muted">No other brands on record</span>
              </dd>
            </div>
          </dl>
        </article>
      </div>

      <p v-if="!profiles.length" class="empty-hint mono-line">
        Start typing a medicine name above to see what it is.
      </p>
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

// One typeahead per input; each keeps its own suggestion list.
const { items: itemsA, onSearch: onSearchA } = usePublicDrugSearch()
const { items: itemsB, onSearch: onSearchB } = usePublicDrugSearch()

const nameA = ref(null)
const nameB = ref(null)
const profileA = ref(null)
const profileB = ref(null)
const loadingA = ref(false)
const loadingB = ref(false)
const errorA = ref('')
const errorB = ref('')

async function loadProfile(name, profileRef, loadingRef, errorRef) {
  errorRef.value = ''
  if (!name) {
    profileRef.value = null
    return
  }
  loadingRef.value = true
  try {
    const { data } = await api.get(`/api/public/drugs/${encodeURIComponent(name)}`)
    profileRef.value = data
  } catch (e) {
    profileRef.value = null
    errorRef.value = e.message || 'Could not look that up.'
  } finally {
    loadingRef.value = false
  }
}

watch(nameA, (n) => loadProfile(n, profileA, loadingA, errorA))
watch(nameB, (n) => loadProfile(n, profileB, loadingB, errorB))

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
.compare-inputs {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  gap: 20px;
  align-items: end;
}
@media (max-width: 620px) { .compare-inputs { grid-template-columns: 1fr; } }
.cmp-vs {
  font-family: 'Fraunces', serif;
  font-style: italic;
  color: var(--ink-mute);
  padding-bottom: 8px;
}
@media (max-width: 620px) { .cmp-vs { justify-self: center; padding: 4px 0; } }
.field-label {
  display: flex; align-items: baseline; gap: 10px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
  margin-bottom: 4px;
}
.field-no {
  color: var(--amber); border: 1px solid var(--amber);
  padding: 1px 6px; font-size: 0.62rem;
}
.opt { text-transform: none; letter-spacing: 0.02em; color: var(--ink-mute); }

.error-strip {
  margin-top: 16px;
  border: 1px solid var(--crimson);
  background: #F6E5E2;
  color: var(--crimson);
  padding: 10px 14px;
  font-size: 0.8rem;
}

/* Verdict */
.verdict {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 28px;
  border: 1px solid var(--ink);
  border-left-width: 4px;
  background: var(--paper-warm);
  padding: 20px 24px;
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
.verdict.v-same { border-left-color: var(--moss); }
.verdict.v-same .verdict-glyph { color: var(--moss); }
.verdict.v-class { border-left-color: var(--amber); }
.verdict.v-class .verdict-glyph { color: var(--amber); }
.verdict.v-diff { border-left-color: var(--ink-mute); }

/* Cards */
.cmp-results {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px;
  margin-top: 28px;
}
@media (max-width: 620px) { .cmp-results { grid-template-columns: 1fr; } }
.med-card {
  border: 1px solid var(--ink);
  background: var(--paper-warm);
  padding: 22px 24px;
}
.med-card-head { border-bottom: 1px solid var(--rule); padding-bottom: 12px; margin-bottom: 12px; }
.med-name {
  font-family: 'Fraunces', serif;
  font-size: 1.6rem;
  font-weight: 400;
  letter-spacing: -0.02em;
  line-height: 1.05;
  margin: 4px 0 0;
  color: var(--ink);
}
.med-dl { margin: 0; display: grid; gap: 14px; }
.med-dl > div { display: grid; gap: 4px; }
.med-dl dt {
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.64rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
}
.med-dl dd {
  margin: 0;
  font-family: 'Fraunces', serif;
  font-size: 1.1rem;
  color: var(--ink);
}
.med-dl dd.muted, .brand-chip { font-family: 'JetBrains Mono', monospace; }
.brand-chip {
  display: inline-block;
  font-size: 0.72rem;
  border: 1px solid var(--ink-mute);
  padding: 2px 8px;
  margin: 0 6px 6px 0;
  color: var(--ink-soft);
}
.med-dl dd.muted { font-size: 0.8rem; color: var(--ink-mute); }

.empty-hint { margin-top: 28px; color: var(--ink-mute); font-size: 0.8rem; }
</style>
