<template>
  <div class="editorial-container">
    <EditorialHeader
      eyebrow="My medicines"
      title="Your shelf"
      :meta="`As of ${today}`"
      rule
    >
      <template #lede>
        The medicines you have recorded, and what the reference data says about taking
        them together. Severity values are fixed lookups — nothing here is generated.
      </template>
    </EditorialHeader>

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
          <li v-for="m in store.medications" :key="m.drug_id" class="shelf-item paper-card">
            <div class="shelf-main">
              <span class="shelf-name">{{ m.drug_name }}</span>
              <span v-if="m.generic_name && m.generic_name.toLowerCase() !== m.drug_name.toLowerCase()"
                    class="shelf-generic">{{ m.generic_name }}</span>
              <span v-if="m.class_atc" class="data-token shelf-class">{{ m.class_atc }}</span>
            </div>
            <button
              class="shelf-remove"
              :aria-label="`Remove ${m.drug_name}`"
              @click="store.remove(m.drug_id)"
            >
              <v-icon size="18">{{ mdiClose }}</v-icon>
            </button>
          </li>
        </ul>

        <!-- Pharmacist access. Most pharmacists have no institutional email, so the
             licence number and a human check are the route in; an allowlisted domain
             would already have granted the tier before this card ever rendered. -->
        <div class="access-block paper-card">
          <span class="label-eyebrow">Pharmacist access</span>

          <template v-if="authStore.pharmacistStatus === 'pending'">
            <p class="editorial-prose">
              Your application is with us. We check the PRC licence number against the
              Commission's roster by hand, so this is not instant. You keep full use of
              this page in the meantime.
            </p>
          </template>

          <template v-else-if="!authStore.isPasswordAccount">
            <p class="editorial-prose">
              Pharmacist access needs an account with an email address and password.
              You are signed in with Google, which is the general-public route. Create
              an email and password account and apply from there.
            </p>
          </template>

          <template v-else-if="!applyOpen">
            <p class="editorial-prose">
              Practising pharmacist? Apply for the interaction checker and the enquiry
              tools. You will need your PRC licence number.
            </p>
            <v-btn class="btn-ghost mt-3" size="large" block @click="applyOpen = true">
              Apply for access
            </v-btn>
          </template>

          <template v-else>
            <div class="field-block mt-3">
              <label class="field-label" for="apply-name">Full name, as registered</label>
              <v-text-field id="apply-name" v-model="applyName" hide-details
                            class="editorial-input" placeholder="Juan dela Cruz" />
            </div>
            <div class="field-block">
              <label class="field-label" for="apply-licence">PRC licence number</label>
              <v-text-field id="apply-licence" v-model="applyLicence" hide-details
                            class="editorial-input" placeholder="0000000" />
            </div>
            <div class="field-block">
              <label class="field-label" for="apply-inst">Workplace (optional)</label>
              <v-text-field id="apply-inst" v-model="applyInstitution" hide-details
                            class="editorial-input" placeholder="Pharmacy or hospital" />
            </div>
            <p v-if="applyError" class="error-strip">{{ applyError }}</p>
            <div class="apply-actions">
              <v-btn class="btn-ghost" @click="applyOpen = false">Cancel</v-btn>
              <v-btn class="btn-ink" :loading="applying"
                     :disabled="!applyName || !applyLicence" @click="submitApplication">
                Submit
              </v-btn>
            </div>
          </template>
        </div>

        <div class="danger-zone">
          <button class="delete-link" @click="confirmDelete = true">Delete my account and data</button>
        </div>
      </section>

      <!-- Right: the findings -->
      <section class="dash-readout">
        <p v-if="store.loading" class="mono-line">Checking…</p>

        <EditorialEmptyState v-else-if="!store.medications.length" stamp="Nothing recorded">
          Add the medicines you take and MedGuard will cross-check every pair.
        </EditorialEmptyState>

        <template v-else-if="store.medications.length < 2">
          <div class="paper-card single-note">
            <p class="editorial-prose">
              One medicine on the shelf. Add a second and MedGuard will check the pair.
            </p>
          </div>
        </template>

        <template v-else>
          <p v-if="store.unresolved.length" class="warn-strip">
            Not checked, because these are not in the reference data:
            {{ store.unresolved.join(', ') }}. That is not a finding that they are safe.
          </p>

          <div class="results-summary paper-card">
            <span class="label-eyebrow">Findings</span>
            <div class="count-row">
              <span class="count-chip">{{ summary.critical }} critical</span>
              <span class="count-chip">{{ summary.caution }} caution</span>
            </div>
          </div>

          <SeverityBlock
            v-for="(it, i) in ranked"
            :key="`${it.drug_1}-${it.drug_2}-${i}`"
            :interaction="it"
            :left="it.drug_1"
            :right="it.drug_2"
            class="mt-4"
          />

          <div v-if="!store.interactions.length && !store.unresolved.length" class="cleared-panel paper-card">
            <p class="editorial-prose">
              No interaction is recorded between the medicines on your list. That is a
              finding from the data, not a clearance — it does not account for your
              doses, your conditions, or anything you take that is not listed here.
            </p>
          </div>

          <div v-if="store.duplications.length" class="dup-panel paper-card">
            <span class="label-eyebrow">Same drug class</span>
            <p class="editorial-prose">
              Some of your medicines belong to the same class. This is not a severity and
              not a warning — it is worth mentioning to your pharmacist.
            </p>
            <ul>
              <li v-for="d in store.duplications" :key="d.atc_code">
                <span class="data-token">{{ d.atc_code }}</span>
                {{ d.class_name }} — {{ d.drugs.join(', ') }}
              </li>
            </ul>
          </div>
        </template>
      </section>
    </div>

    <v-dialog v-model="confirmDelete" max-width="520">
      <div class="paper-card confirm-card">
        <span class="label-eyebrow">Delete everything</span>
        <p class="editorial-prose">
          This erases your account and every medicine you have recorded. It cannot be
          undone.
        </p>
        <div class="confirm-actions">
          <v-btn class="btn-ghost" @click="confirmDelete = false">Keep my account</v-btn>
          <v-btn class="btn-ink" :loading="deleting" @click="deleteAccount">Delete it all</v-btn>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { mdiClose } from '@mdi/js'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import EditorialEmptyState from '@/components/EditorialEmptyState.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import SeverityBlock from '@/components/SeverityBlock.vue'
import { useAuthStore, useMedicationsStore } from '@/stores/store'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { useEditorialDate } from '@/composables/useEditorialDate'
import { severityRank, severitySummary } from '@/config/severity'
import { PATIENT_DISCLAIMER } from '@/config/site'
import { api } from '@/util/api'

const store = useMedicationsStore()
const authStore = useAuthStore()
const router = useRouter()
const { long: today } = useEditorialDate()

// The public endpoint, not /api/drugs: a patient account is refused there with 403.
// Identity-only search is exactly what this field needs anyway.
const { items, loading: searching, onSearch, loadInitial } = useDrugSearch({
  endpoint: '/api/public/drugs',
  limit: 20,
})

const picked = ref(null)
const adding = ref(false)
const addError = ref('')
const confirmDelete = ref(false)
const deleting = ref(false)
const applyOpen = ref(false)
const applyName = ref('')
const applyLicence = ref('')
const applyInstitution = ref('')
const applying = ref(false)
const applyError = ref('')

async function submitApplication() {
  applying.value = true
  applyError.value = ''
  try {
    await authStore.applyForPharmacist({
      fullName: applyName.value,
      licenceNo: applyLicence.value,
      institution: applyInstitution.value || undefined,
    })
    applyOpen.value = false
  } catch (e) {
    applyError.value = e.message || 'Could not submit the application.'
  } finally {
    applying.value = false
  }
}

// Criticals first. Ordering by severity string would put 'caution' above 'critical'
// alphabetically, which is the same trap the backend documents for ORDER BY severity.
const ranked = computed(() =>
  [...store.interactions].sort((a, b) => severityRank(b.severity) - severityRank(a.severity)),
)
const summary = computed(() => severitySummary(store.interactions))

async function addPicked() {
  const name = typeof picked.value === 'object' ? picked.value?.value : picked.value
  if (!name) return
  adding.value = true
  addError.value = await store.add(name) || ''
  adding.value = false
  if (!addError.value) picked.value = null
}

async function deleteAccount() {
  deleting.value = true
  try {
    await api.del('/api/me')
    store.clear()
    await authStore.logout()
    router.push('/')
  } finally {
    deleting.value = false
  }
}

onMounted(() => store.load().catch(() => {}))
</script>

<style scoped>
/* Same worktable proportions and breakpoint as /check and /compare — three views
   sharing one shape rather than three near-misses. */
.dash-worktable {
  display: grid;
  grid-template-columns: 0.9fr 1.1fr;
  gap: 40px;
  margin-top: 40px;
}
@media (max-width: 900px) { .dash-worktable { grid-template-columns: 1fr; gap: 28px; } }

.add-block { margin-top: 24px; }

.shelf { list-style: none; padding: 0; margin: 28px 0 0; }
.shelf-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  margin-bottom: 10px;
}
.shelf-main { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.shelf-name { font-family: var(--font-display); font-size: 1.05rem; color: var(--ink); }
.shelf-generic { font-size: var(--step-small); color: var(--ink-soft); font-style: italic; }
.shelf-class { font-size: var(--step-mono); color: var(--ink-mute); }
.shelf-remove {
  background: none; border: none; cursor: pointer;
  color: var(--ink-mute); line-height: 1;
}
.shelf-remove:hover { color: var(--crimson); }

.access-block { padding: 18px 20px; margin-top: 32px; }
.access-block .editorial-prose { margin: 10px 0 0; font-size: var(--step-small); }
.apply-actions { display: flex; gap: 10px; justify-content: flex-end; }

.danger-zone { margin-top: 36px; border-top: 1px solid var(--rule); padding-top: 14px; }
.delete-link {
  background: none; border: none; padding: 0;
  font-family: var(--font-body); font-size: var(--step-small);
  color: var(--crimson); cursor: pointer;
  text-decoration: underline; text-underline-offset: 3px;
}

.results-summary { padding: 16px 18px; }
.count-row { display: flex; gap: 10px; margin-top: 8px; flex-wrap: wrap; }
.count-chip {
  font-family: var(--font-mono);
  font-size: var(--step-mono);
  border: 1px solid var(--rule-strong);
  padding: 3px 8px;
  color: var(--ink-soft);
}
.single-note, .cleared-panel, .dup-panel { padding: 18px 20px; margin-top: 20px; }
.cleared-panel { border-left: 3px solid var(--moss); background: var(--tint-moss); }
.dup-panel { border-left: 3px solid var(--amber); background: var(--tint-amber); }
.dup-panel ul { margin: 10px 0 0; padding-left: 18px; color: var(--ink-soft); font-size: var(--step-small); }
.dup-panel .editorial-prose { margin: 8px 0 0; }

.confirm-card { padding: 24px 26px; }
.confirm-actions { display: flex; gap: 12px; justify-content: flex-end; margin-top: 20px; }
</style>
