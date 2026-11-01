<template>
  <div class="editorial-container">
    <EditorialHeader
      eyebrow="My list"
      title="Your shelf"
      size="heading"
      rule
      lede="The medicines you take, and what the reference data records about them together."
    />

    <div class="dash-worktable">
      <!-- Left: the shelf itself -->
      <section class="dash-bench">
        <ReferenceNote variant="block" :text="PATIENT_DISCLAIMER" />

        <div class="add-block">
          <label class="field-label" for="add-medicine">Add a medicine</label>
          <DrugSearchField
            id="add-medicine"
            v-model="picked"
            :items="items"
            :loading="searching"
            placeholder="Brand or generic name"
            aria-label="Add a medicine to your list"
            @search="onSearch"
            @focus="loadInitial"
          />
          <v-btn
            class="btn-ink mt-3"
            block
            size="large"
            :disabled="!picked"
            :loading="adding"
            @click="addPicked"
          >
            Add to my list
          </v-btn>
        </div>

        <p v-if="addError" class="error-strip mt-3">{{ addError }}</p>

        <ul v-if="store.medications.length" class="shelf">
          <li v-for="m in store.medications" :key="`${m.kind}:${m.product_id ?? m.drug_id ?? m.name}`" class="shelf-item paper-card">
            <div class="shelf-main">
              <span class="shelf-name">{{ headOf(m) }}</span>
              <span v-if="refName(m)" class="shelf-generic">{{ refName(m) }}</span>
              <span v-if="m.class_atc" class="data-token shelf-class">{{ m.class_atc }}</span>
            </div>
            <button
              class="shelf-remove"
              :aria-label="`Remove ${headOf(m)}`"
              @click="store.remove(m)"
            >
              <v-icon size="18">{{ mdiClose }}</v-icon>
            </button>
          </li>
        </ul>

      </section>

      <!-- Right: the findings -->
      <section class="dash-readout">
        <p v-if="store.loading && !store.medications.length" class="mono-line">Checking…</p>

        <EditorialEmptyState v-else-if="!store.medications.length" stamp="Nothing recorded">
          Add the medicines you take and MedGuard will cross-check every pair.
        </EditorialEmptyState>

        <template v-else-if="store.medications.length < 2 && !loneCombination(store.medications)">
          <div class="paper-card single-note">
            <p class="editorial-prose">
              One medicine on the shelf. Add a second and MedGuard will check the pair.
            </p>
          </div>
        </template>

        <template v-else>
          <!-- Same component as the pharmacist checker: the RULES for showing findings
               are shared, only the wording differs. PATIENT_DISCLAIMER stays firmer above
               because this is the one surface a non-clinician reads. -->
          <InteractionReadout
            :interactions="store.interactions"
            :unresolved="store.unresolved"
            :duplications="store.duplications"
            :unpublished="store.unpublished"
            :same-ingredient="store.sameIngredient"
            :ambiguous="store.ambiguous"
            :entries="store.entries"
            :subject-count="store.medications.length"
            :disclaimer="PATIENT_DISCLAIMER"
            :updating="store.loading"
            :labels="shelfLabels"
            tone="patient"
          />

          <button type="button" class="btn-ghost btn-small no-print print-btn" @click="printSheet">
            Print my medicine list
          </button>
        </template>
      </section>
    </div>

  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { mdiClose } from '@mdi/js'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import EditorialEmptyState from '@/components/EditorialEmptyState.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import InteractionReadout from '@/components/InteractionReadout.vue'
import { useMedicationsStore } from '@/stores/store'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { PATIENT_DISCLAIMER } from '@/config/site'
import { loneCombination } from '@/config/severity'

// window.print() is not a template global in Vue, so it needs a real handler.
// The browser's print-to-PDF is the export; no PDF library is involved.
const printSheet = () => window.print()

const store = useMedicationsStore()

// The public endpoint, not /api/drugs: a patient account is refused there with 403.
// Identity-only search is exactly what this field needs anyway.
const { items, loading: searching, onSearch, loadInitial, labelFor } = useDrugSearch({
  endpoint: '/api/public/drugs',
  limit: 20,
})

const picked = ref(null)
const pickName = (v) => (typeof v === 'object' ? v?.value : v)
// The name it was picked by (Biogesic), read as the pick happens: the shelf shows it, with
// the reference name beneath, because that is the name on the patient's box.
const pickedLabel = ref(null)
watch(picked, (v) => { pickedLabel.value = labelFor(pickName(v)) })

// The headline: the name it was picked by, a product's brand or a combination's name, else the
// reference name.
const headOf = (m) => m.label || m.brand || m.name || m.drug_name
// Beneath the headline: what a product or a combination name contains; for a drug, the
// reference name when it was picked by another, else the generic. Nothing when it would only
// repeat the headline.
function refName(m) {
  if (m.kind === 'product' || m.kind === 'combination') return (m.ingredients || []).join(' + ') || null
  const head = headOf(m).toLowerCase()
  return [m.drug_name, m.generic_name].find((n) => n && n.toLowerCase() !== head) || null
}
// A drug's reference name -> the name it was picked by. Products and combination names are named by the readout
// itself, beside each pair they bring.
const shelfLabels = computed(() => Object.fromEntries(
  store.medications.filter((m) => m.kind === 'drug' && m.label).map((m) => [m.drug_name, m.label])))
const adding = ref(false)
const addError = ref('')

async function addPicked() {
  const name = pickName(picked.value)
  if (!name) return
  adding.value = true
  addError.value = await store.add(name, pickedLabel.value) || ''
  adding.value = false
  if (!addError.value) picked.value = null
}

onMounted(() => store.load().catch(() => {}))
</script>

<style scoped>
/* Same worktable proportions and breakpoint as /check and /compare — three views
   sharing one shape rather than three near-misses. */
.dash-worktable {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr;
  gap: var(--space-7);
  margin-top: var(--space-7);
}
@media (max-width: 900px) { .dash-worktable { grid-template-columns: 1fr; gap: var(--space-6); } }

.add-block { margin-top: var(--space-5); }

.shelf { list-style: none; padding: 0; margin: var(--space-6) 0 0; }
.single-note { padding: var(--space-4) var(--space-5); }
.single-note .editorial-prose { margin: 0; }
.shelf-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  margin-bottom: var(--space-3);
}
.shelf-main { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; }
.shelf-name { font-family: var(--font-body); font-size: 1.05rem; font-weight: 600; color: var(--ink); }
.shelf-generic { font-size: var(--step-small); color: var(--ink-muted); font-style: italic; }
.shelf-class { font-size: var(--step-caption); color: var(--ink-muted); }
.shelf-remove {
  background: none; border: none; cursor: pointer;
  color: var(--ink-muted); line-height: 1;
}
.shelf-remove:hover { color: var(--error); }

</style>
