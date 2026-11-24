<template>
  <div class="page-wide">
    <PageHeader
      title="My list"
      description="The medicines you take, and what the reference data records about them together."
      :phone-description="false"
    />
    <ReferenceNote variant="block" :text="PATIENT_DISCLAIMER" class="page-note" />

    <div class="dash-worktable">
      <!-- The medicines -->
      <section class="dash-bench">
        <div class="add-block">
          <label class="field-label" for="add-medicine">Add a medicine</label>
          <DrugSearchField
            id="add-medicine"
            v-model="picked"
            :items="items"
            :loading="searching"
            :failed="searchFailed"
            placeholder="Brand or generic name"
            aria-label="Add a medicine to your list"
            @search="onSearch"
            @focus="loadInitial"
          />
          <v-btn
            class="btn-primary add-button"
            :disabled="!picked"
            :loading="adding"
            @click="addPicked"
          >
            <v-icon :icon="mdiPlus" size="18" aria-hidden="true" />
            Add to my list
          </v-btn>
        </div>

        <p v-if="addError" class="error-strip dash-strip" role="alert">{{ addError }}</p>
        <p v-if="added" class="shelf-added" role="status">Added {{ added }} to My list.</p>

        <ul v-if="store.medications.length" class="shelf">
          <li v-for="m in store.medications" :key="`${m.kind}:${m.product_id ?? m.drug_id ?? m.name}`" class="shelf-item">
            <div class="shelf-main">
              <span class="shelf-name">{{ headOf(m) }}</span>
              <span v-if="refName(m)" class="shelf-generic">{{ refName(m) }}</span>
              <span v-if="m.class_atc" class="data-token shelf-class">{{ m.class_atc }}</span>
            </div>
            <IconButton class="shelf-remove" :icon="mdiClose" :label="`Remove ${headOf(m)}`" tip="Remove" @click="remove(m)" />
          </li>
        </ul>
      </section>

      <!-- What the reference data records about them -->
      <section class="dash-readout">
        <!-- A list that could not be read is never an empty one. -->
        <FailedState v-if="loadFailure" :error="loadFailure" :message="failureWords(loadFailure)" @retry="loadList" />

        <LoadingLine v-else-if="store.loading && !store.medications.length" what="your list" />

        <EmptyState v-else-if="!store.medications.length">
          Add the medicines you take and MedGuard will cross-check every pair.
        </EmptyState>

        <EmptyState v-else-if="store.medications.length < 2 && !loneCombination(store.medications)">
          One medicine on your list. Add a second and MedGuard will check the pair.
        </EmptyState>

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

          <button type="button" class="btn-secondary no-print print-btn" @click="printSheet">
            <v-icon :icon="mdiPrinterOutline" size="18" aria-hidden="true" />
            Print my medicine list
          </button>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
import { mdiClose, mdiPlus, mdiPrinterOutline } from '@mdi/js'
import IconButton from '@/components/IconButton.vue'
import { computed, onMounted, ref, watch } from 'vue'
import EmptyState from '@/components/EmptyState.vue'
import FailedState from '@/components/FailedState.vue'
import LoadingLine from '@/components/LoadingLine.vue'
import PageHeader from '@/components/PageHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import InteractionReadout from '@/components/InteractionReadout.vue'
import { useMedicationsStore } from '@/stores/store'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { PATIENT_DISCLAIMER } from '@/config/site'
import { loneCombination } from '@/config/severity'
import { failureWords } from '@/util/states'
import { phName } from '@/util/phNames'

// window.print() is not a template global in Vue, so it needs a real handler.
// The browser's print-to-PDF is the export; no PDF library is involved.
const printSheet = () => window.print()

const store = useMedicationsStore()

// The public endpoint, not /api/drugs: a patient account is refused there with 403.
// Identity-only search is exactly what this field needs anyway.
const { items, loading: searching, failed: searchFailed, onSearch, loadInitial, labelFor } = useDrugSearch({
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
  if (m.kind === 'product' || m.kind === 'combination') return (m.ingredients || []).map(phName).join(' + ') || null
  const head = headOf(m).toLowerCase()
  return [m.drug_name, m.generic_name].find((n) => n && n.toLowerCase() !== head) || null
}
// A drug's reference name -> the name it was picked by. Products and combination names are named by the readout
// itself, beside each pair they bring.
const shelfLabels = computed(() => Object.fromEntries(
  store.medications.filter((m) => m.kind === 'drug' && m.label).map((m) => [m.drug_name, m.label])))
const adding = ref(false)
const addError = ref('')
// Said once beside what changed, in the button's words; a later change takes it away.
const added = ref('')

async function addPicked() {
  const name = pickName(picked.value)
  if (!name) return
  adding.value = true
  added.value = ''
  addError.value = await store.add(name, pickedLabel.value) || ''
  adding.value = false
  if (addError.value) return
  added.value = pickedLabel.value || picked.value?.title || name
  picked.value = null
}
async function remove(m) {
  added.value = ''
  addError.value = ''
  try {
    await store.remove(m)
  } catch (e) {
    addError.value = failureWords(e)
  }
}

const loadFailure = ref(null)
async function loadList() {
  loadFailure.value = null
  try {
    await store.load()
  } catch (e) {
    loadFailure.value = e
  }
}
onMounted(loadList)
</script>

<style scoped>
/* The same two columns as /check. */
.dash-worktable { display: grid; grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr); gap: var(--space-7); margin-top: var(--space-6); }
@media (max-width: 959.98px) { .dash-worktable { gap: var(--space-5); margin-top: var(--space-5); } }
@media (max-width: 719.98px) { .dash-worktable { grid-template-columns: minmax(0, 1fr); gap: var(--space-6); } }

.add-button { margin-top: var(--space-4); }
.dash-strip { margin-top: var(--space-3); }
.shelf-added { margin: var(--space-3) 0 0; font-size: var(--step-small); color: var(--ink); }

.shelf { list-style: none; padding: 0; margin: var(--space-5) 0 0; border-top: 1px solid var(--rule); }
.shelf-item {
  display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-4);
  padding: var(--space-2) 0; border-bottom: 1px solid var(--rule);
}
.shelf-main { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-3); min-width: 0; overflow-wrap: anywhere; }
.shelf-name { font-size: var(--step-body); font-weight: 700; color: var(--ink); }
.shelf-generic { font-size: var(--step-small); color: var(--ink-muted); }
.shelf-class { color: var(--ink-muted); }
/* A phone: the button waits until something is picked, and the list runs to the edges. */
@media (max-width: 599.98px) {
  .dash-worktable { gap: var(--space-5); margin-top: var(--space-3); }
  .add-button { width: 100%; margin-top: var(--space-2); }
  .add-button.v-btn--disabled { display: none; }
  .shelf { margin: var(--space-3) calc(-1*var(--space-4)) 0; }
  .shelf-item { align-items: center; padding: var(--space-1) var(--space-4); }
  .shelf-main { display: grid; gap: 0; }
  .shelf-class { display: none; }
}
</style>
