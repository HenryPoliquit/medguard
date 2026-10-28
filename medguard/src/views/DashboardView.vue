<template>
  <div class="editorial-container">
    <EditorialHeader
      eyebrow="My list"
      title="Your shelf"
      :meta="`As of ${today}`"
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

        <!-- Professional access, for doctors, nurses and pharmacists. Most have no
             institutional email, so the PRC licence number and the administrator's check
             are the route in; an allowlisted domain would already have granted the tier
             before this card ever rendered. -->
        <div class="access-block paper-card">
          <span class="label-eyebrow">Professional access</span>

          <template v-if="authStore.pharmacistStatus === 'pending'">
            <p class="editorial-prose">
              Your application is with us. We check the PRC licence number against the
              Commission's roster by hand, so this is not instant. You keep full use of
              this page in the meantime.
            </p>
          </template>

          <template v-else-if="!authStore.isPasswordAccount">
            <p class="editorial-prose">
              Professional access needs an account with an email address and password.
              You are signed in with Google, which is the general-public route. Create
              an email and password account and apply from there.
            </p>
          </template>

          <template v-else-if="authStore.pharmacistStatus === 'rejected' && !applyOpen">
            <p class="editorial-prose">Your application was not approved.</p>
            <p v-if="authStore.decisionReason" class="editorial-prose decision-reason">{{ authStore.decisionReason }}</p>
            <v-btn class="btn-ghost mt-3" size="large" block @click="applyOpen = true">
              Apply again
            </v-btn>
          </template>

          <template v-else-if="!applyOpen">
            <p class="editorial-prose">
              Doctor, nurse or pharmacist? Apply for the interaction checker and the
              enquiry tools. You will need your PRC licence number.
            </p>
            <v-btn class="btn-ghost mt-3" size="large" block @click="applyOpen = true">
              Apply for access
            </v-btn>
          </template>

          <template v-else>
            <div class="field-block mt-3">
              <label class="field-label" for="apply-profession">Profession</label>
              <select id="apply-profession" v-model="applyProfession" class="apply-select">
                <option value="" disabled>Choose one</option>
                <option value="doctor">Doctor</option>
                <option value="nurse">Nurse</option>
                <option value="pharmacist">Pharmacist</option>
              </select>
            </div>
            <div class="field-block">
              <label class="field-label" for="apply-name">Name, exactly as on your PRC licence</label>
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
                            class="editorial-input" placeholder="Hospital, clinic or pharmacy" />
            </div>
            <p v-if="applyError" class="error-strip">{{ applyError }}</p>
            <div class="apply-actions">
              <v-btn class="btn-ghost" @click="applyOpen = false">Cancel</v-btn>
              <v-btn class="btn-ink" :loading="applying"
                     :disabled="!applyProfession || !applyName || !applyLicence" @click="submitApplication">
                Submit
              </v-btn>
            </div>
          </template>
        </div>

        <div class="danger-zone">
          <button class="delete-link" @click="deleteError = ''; confirmDelete = true">Delete my account and data</button>
        </div>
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

    <v-dialog v-model="confirmDelete" max-width="520">
      <div class="paper-card confirm-card">
        <span class="label-eyebrow">Delete everything</span>
        <p class="editorial-prose">
          This erases your account, your sign-in and every medicine you have recorded. It
          cannot be undone.
        </p>
        <div v-if="authStore.isPasswordAccount" class="mt-4">
          <label class="field-label" for="delete-password">Your password, to confirm it is you</label>
          <v-text-field id="delete-password" v-model="deletePassword" type="password"
                        autocomplete="current-password" hide-details class="editorial-input" />
        </div>
        <p v-else class="editorial-prose">Google will ask you to confirm it is you.</p>
        <p v-if="deleteError" class="error-strip mt-4">{{ deleteError }}</p>
        <div class="confirm-actions">
          <v-btn class="btn-ghost" @click="confirmDelete = false">Keep my account</v-btn>
          <v-btn class="btn-ink" :loading="deleting"
                 :disabled="authStore.isPasswordAccount && !deletePassword"
                 @click="deleteAccount">Delete it all</v-btn>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { mdiClose } from '@mdi/js'
import EditorialHeader from '@/components/EditorialHeader.vue'
import ReferenceNote from '@/components/ReferenceNote.vue'
import EditorialEmptyState from '@/components/EditorialEmptyState.vue'
import DrugSearchField from '@/components/DrugSearchField.vue'
import InteractionReadout from '@/components/InteractionReadout.vue'
import { useAuthStore, useMedicationsStore } from '@/stores/store'
import { useDrugSearch } from '@/composables/useDrugSearch'
import { useEditorialDate } from '@/composables/useEditorialDate'
import { PATIENT_DISCLAIMER } from '@/config/site'
import { loneCombination } from '@/config/severity'
import { POPUP_CANCELLED } from '@/util/firebase'

// window.print() is not a template global in Vue, so it needs a real handler.
// The browser's print-to-PDF is the export; no PDF library is involved.
const printSheet = () => window.print()

const store = useMedicationsStore()
const authStore = useAuthStore()
const router = useRouter()
const { long: today } = useEditorialDate()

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
const confirmDelete = ref(false)
const deleting = ref(false)
const deletePassword = ref('')
const deleteError = ref('')
const applyOpen = ref(false)
const applyName = ref('')
const applyLicence = ref('')
const applyInstitution = ref('')
const applyProfession = ref('')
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
      profession: applyProfession.value,
    })
    applyOpen.value = false
  } catch (e) {
    applyError.value = e.message || 'Could not submit the application.'
  } finally {
    applying.value = false
  }
}


async function addPicked() {
  const name = pickName(picked.value)
  if (!name) return
  adding.value = true
  addError.value = await store.add(name, pickedLabel.value) || ''
  adding.value = false
  if (!addError.value) picked.value = null
}

const DELETE_ERRORS = {
  'auth/invalid-credential': 'That password is not right.',
  'auth/wrong-password': 'That password is not right.',
  'auth/user-mismatch': 'That is a different Google account from the one signed in here.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
  'auth/popup-blocked': 'Your browser blocked the confirmation popup. Allow popups for this site and try again.',
}

// The message must say whether anything was erased: "it failed" alone leaves someone
// who asked for their health data to be deleted not knowing whether it was.
async function deleteAccount() {
  deleting.value = true
  deleteError.value = ''
  try {
    await authStore.deleteAccount(deletePassword.value)
    // The page is kept alive, so an open dialog would follow the reader home.
    confirmDelete.value = false
    store.clear()
    router.push('/')
  } catch (e) {
    if (POPUP_CANCELLED.has(e.code)) return
    deleteError.value = e.dataDeleted
      ? 'Your medicines and account details are erased, but the sign-in itself could not be removed. Try again to finish.'
      : `Nothing was deleted. ${DELETE_ERRORS[e.code] || e.message}`
  } finally {
    deleting.value = false
    deletePassword.value = ''
  }
}

onMounted(() => store.load().catch(() => {}))
</script>

<style scoped>
.apply-select { width: 100%; padding: 10px 12px; border: 1px solid var(--rule-strong); background: var(--surface-card); color: var(--ink); font-family: var(--font-body); font-size: 1rem; }
.decision-reason { color: var(--ink-muted); }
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
.shelf-name { font-family: var(--font-body); font-size: 1.05rem; font-weight: 600; color: var(--ink); }
.shelf-generic { font-size: var(--step-small); color: var(--ink-muted); font-style: italic; }
.shelf-class { font-size: var(--step-mono); color: var(--ink-muted); }
.shelf-remove {
  background: none; border: none; cursor: pointer;
  color: var(--ink-muted); line-height: 1;
}
.shelf-remove:hover { color: var(--error); }

.access-block { padding: 18px 20px; margin-top: 32px; }
.access-block .editorial-prose { margin: 10px 0 0; font-size: var(--step-small); }
.apply-actions { display: flex; gap: 10px; justify-content: flex-end; }

.danger-zone { margin-top: 36px; border-top: 1px solid var(--rule); padding-top: 14px; }
.delete-link {
  background: none; border: none; padding: 0;
  font-family: var(--font-body); font-size: var(--step-small);
  color: var(--error); cursor: pointer;
  text-decoration: underline; text-underline-offset: 3px;
}

.confirm-card { padding: 24px 26px; }
.confirm-actions { display: flex; gap: 12px; justify-content: flex-end; margin-top: 20px; }
</style>
