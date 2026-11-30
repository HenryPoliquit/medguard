<template>
  <div class="page-wide">
    <PageHeader
      title="My list"
      description="The medicines you take, and what the reference data records about them together."
      :phone-description="false"
    />
    <ReferenceNote variant="block" :text="PATIENT_DISCLAIMER" class="page-note" />

    <div class="dash-worktable">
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
          <!-- The same rules as /check; only the wording differs. -->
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

const printSheet = () => window.print()

const store = useMedicationsStore()

// The public endpoint: a patient account is refused /api/drugs with 403.
const { items, loading: searching, failed: searchFailed, onSearch, loadInitial, labelFor } = useDrugSearch({
  endpoint: '/api/public/drugs',
  limit: 20,
})

const picked = ref(null)
const pickName = (v) => (typeof v === 'object' ? v?.value : v)
const pickedLabel = ref(null)
watch(picked, (v) => { pickedLabel.value = labelFor(pickName(v)) })

const headOf = (m) => m.label || m.brand || m.name || m.drug_name
function refName(m) {
  if (m.kind === 'product' || m.kind === 'combination') return (m.ingredients || []).map(phName).join(' + ') || null
  const head = headOf(m).toLowerCase()
  return [m.drug_name, m.generic_name].find((n) => n && n.toLowerCase() !== head) || null
}
const shelfLabels = computed(() => Object.fromEntries(
  store.medications.filter((m) => m.kind === 'drug' && m.label).map((m) => [m.drug_name, m.label])))
const adding = ref(false)
const addError = ref('')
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
