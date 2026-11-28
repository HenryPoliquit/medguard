<template>
  <div class="page-narrow">
    <PageHeader title="Your account" />

    <dl class="facts account-facts">
      <div v-if="authStore.user?.email">
        <dt>Signed in as</dt>
        <dd>{{ authStore.user.email }}</dd>
      </div>

      <!-- Professional access, for doctors, nurses and pharmacists. Most have no
           institutional email, so the PRC licence number and the administrator's check
           are the route in; an allowlisted domain grants the tier without an application. -->
      <div class="access-block">
        <dt>Professional access</dt>
        <dd>
          <p v-if="authStore.isPharmacist">
            You have professional access{{ authStore.profession ? ` as a ${authStore.profession}` : '' }}:
            the interaction checker and Reference chat.
          </p>

          <p v-else-if="authStore.pharmacistStatus === 'pending'">
            Your application is with us. We check the PRC licence number against the
            Commission's roster by hand, so this is not instant. You keep full use of
            your account in the meantime.
          </p>

          <p v-else-if="!authStore.isPasswordAccount">
            Professional access needs an account with an email address and password.
            You are signed in with Google, which is the general-public route. Create
            an email and password account and apply from there.
          </p>

          <div v-else-if="authStore.pharmacistStatus === 'rejected' && !applyOpen" class="row-with-action">
            <div class="row-text">
              <p>Your application was not approved.</p>
              <p v-if="authStore.decisionReason" class="decision-reason">{{ authStore.decisionReason }}</p>
            </div>
            <v-btn class="btn-secondary" @click="applyOpen = true">Apply again</v-btn>
          </div>

          <div v-else-if="!applyOpen" class="row-with-action">
            <p class="row-text">
              Doctor, nurse or pharmacist? Apply for the interaction checker and
              Reference chat. You will need your PRC licence number.
            </p>
            <v-btn class="btn-secondary" @click="applyOpen = true">Apply for access</v-btn>
          </div>

          <template v-else>
            <div class="field-block">
              <label class="field-label" for="apply-profession">Profession</label>
              <select
                id="apply-profession" v-model="applyProfession" class="search-input apply-select"
                aria-describedby="apply-profession-error" :aria-invalid="applySaid.profession ? 'true' : undefined"
              >
                <option value="" disabled>Choose one</option>
                <option value="doctor">Doctor</option>
                <option value="nurse">Nurse</option>
                <option value="pharmacist">Pharmacist</option>
              </select>
              <p v-if="applySaid.profession" id="apply-profession-error" class="field-error" role="alert">{{ applySaid.profession }}</p>
            </div>
            <div class="field-block">
              <label class="field-label" for="apply-name">Name, exactly as on your PRC licence</label>
              <v-text-field id="apply-name" v-model="applyName" hide-details="auto"
                            aria-describedby="apply-name-messages" :error-messages="applySaid.name"
                            class="field-input" placeholder="Juan dela Cruz" />
            </div>
            <div class="field-block">
              <label class="field-label" for="apply-licence">PRC licence number</label>
              <v-text-field id="apply-licence" v-model="applyLicence" hide-details="auto"
                            aria-describedby="apply-licence-messages" :error-messages="applySaid.licence"
                            class="field-input" placeholder="0000000" />
            </div>
            <div class="field-block">
              <label class="field-label" for="apply-inst">Workplace (optional)</label>
              <v-text-field id="apply-inst" v-model="applyInstitution" hide-details="auto"
                            aria-describedby="apply-inst-messages" :error-messages="applySaid.institution"
                            class="field-input" placeholder="Hospital, clinic or pharmacy" />
            </div>
            <p v-if="applyError" class="error-strip" role="alert">{{ applyError }}</p>
            <div class="form-actions">
              <v-btn class="btn-secondary" @click="applyOpen = false; applyTried = false; applyRefused = {}">Cancel</v-btn>
              <v-btn class="btn-primary" :loading="applying" @click="submitApplication">
                Submit
              </v-btn>
            </div>
          </template>
        </dd>
      </div>

      <!-- Box photos this account has sent, and what became of each. Only for someone who has sent one. -->
      <div v-if="sentPhotos.length || withdrawn" class="sent-block">
        <dt>Photos you have sent</dt>
        <dd>
          <!-- Kept after the last photo goes, so what it says is still there to be read. -->
          <p ref="noteEl" class="sent-note" role="status" aria-live="polite" tabindex="-1">{{ withdrawn }}</p>
          <ul v-if="sentPhotos.length" class="sent-list">
            <li v-for="p in sentPhotos" :key="p.submissionId" class="sent-photo">
              <p><strong>{{ boxName(p) || 'No longer on the register' }}</strong> <span class="data-token">{{ p.ref }}</span></p>
              <p class="caption">Sent {{ dateOf(p.submittedAt) }}</p>
              <p class="sent-status">{{ SENT_STATUS[p.status] }}</p>
              <p v-if="p.reason" class="decision-reason">{{ p.reason }}</p>
              <template v-if="p.status === 'pending'">
                <button :id="`withdraw-${p.submissionId}`" type="button" class="btn-danger-ghost withdraw" @click="askWithdraw(p)">
                  <v-icon :icon="mdiTrashCanOutline" size="18" aria-hidden="true" />Withdraw<span class="d-sr-only"> the photo of {{ boxName(p) }} {{ p.ref }}</span>
                </button>
                <div v-if="asking === p.submissionId" class="withdraw-confirm">
                  <span>Withdraw this photo? It is deleted at once.</span>
                  <button type="button" class="btn-danger" :disabled="withdrawing === p.submissionId" @click="withdraw(p)">Withdraw photo</button>
                  <button type="button" class="btn-secondary" @click="cancelWithdraw(p)">Cancel</button>
                  <p v-if="withdrawError" class="error-strip" role="alert">{{ withdrawError }}</p>
                </div>
              </template>
            </li>
          </ul>
        </dd>
      </div>

      <!-- A phone has no account menu and a short footer, so what they hold is here. -->
      <div v-if="isPhone" class="account-more">
        <dt class="d-sr-only">More</dt>
        <dd>
          <nav class="account-rows" aria-label="More">
            <RouterLink v-if="authStore.isAdmin" to="/admin" class="account-row tap-row">
              Admin<span v-if="authStore.pendingApplications" class="account-row-count">{{ authStore.pendingApplications }} waiting</span>
            </RouterLink>
            <RouterLink v-for="l in phoneLinks" :key="l.to" :to="l.to" class="account-row tap-row">{{ l.label }}</RouterLink>
          </nav>
          <div class="account-out">
            <button type="button" class="btn-secondary account-signout" @click="signOut">Sign out</button>
          </div>
        </dd>
      </div>

      <div>
        <dt>Delete your account</dt>
        <dd class="row-with-action">
          <p class="row-text">This erases your account, your sign-in and every medicine on your list. It cannot be undone.</p>
          <v-btn class="btn-danger-ghost delete-trigger" @click="deleteError = ''; confirmDelete = true">
            <v-icon :icon="mdiTrashCanOutline" size="18" aria-hidden="true" />
            Delete my account and data
          </v-btn>
        </dd>
      </div>
    </dl>

    <v-dialog v-model="confirmDelete" max-width="520">
      <div class="paper-card confirm-card">
        <h2 class="confirm-title">Delete everything</h2>
        <p class="confirm-text">
          This erases your account, your sign-in and every medicine on your list. It cannot be
          undone.
        </p>
        <div v-if="authStore.isPasswordAccount" class="confirm-field">
          <label class="field-label" for="delete-password">Your password, to confirm it is you</label>
          <PasswordField id="delete-password" v-model="deletePassword" autocomplete="current-password" />
        </div>
        <p v-else class="confirm-text">Google will ask you to confirm it is you.</p>
        <p v-if="deleteError" class="error-strip confirm-field" role="alert">{{ deleteError }}</p>
        <div class="form-actions">
          <v-btn class="btn-secondary" @click="confirmDelete = false">Keep my account</v-btn>
          <v-btn class="btn-danger" :loading="deleting"
                 :disabled="authStore.isPasswordAccount && !deletePassword"
                 @click="deleteAccount"><v-icon :icon="mdiTrashCanOutline" size="18" aria-hidden="true" />Delete it all</v-btn>
        </div>
      </div>
    </v-dialog>
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, ref, watch } from 'vue'
import { mdiTrashCanOutline } from '@mdi/js'
import { RouterLink, useRouter } from 'vue-router'
import { phoneLinks } from '@/config/site'
import { useIsPhone } from '@/composables/useMedia'
import PageHeader from '@/components/PageHeader.vue'
import PasswordField from '@/components/PasswordField.vue'
import { useAuthStore, useMedicationsStore } from '@/stores/store'
import { api } from '@/util/api'
import { POPUP_CANCELLED } from '@/util/firebase'
import { focusFirstError } from '@/util/forms'
import { asWritten } from '@/util/presentation'
import { failureWords } from '@/util/states'

const authStore = useAuthStore()
const meds = useMedicationsStore()
const router = useRouter()
const isPhone = useIsPhone()

// The box photos this account has sent, newest first. An extra: if the list cannot be read the
// section is simply not there, which claims nothing. The page is kept alive, so it reads the list
// each time it is shown, and lets go of it at sign-out, so the next account never sees it.
const SENT_STATUS = { pending: 'Waiting for review', approved: 'Approved', rejected: 'Not approved' }
const sentPhotos = ref([])
const dateOf = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const boxName = (p) => [p.brand, asWritten(p.presentation)].filter(Boolean).join(', ')

// A photo still waiting can be withdrawn. It asks first, in place, as Remove does on Box photos, one
// question at a time; the API's own words are shown when it refuses, and the row stays.
const asking = ref(null)
const withdrawing = ref(null)
const withdrawError = ref('')
const withdrawn = ref('')
const noteEl = ref(null)

function askWithdraw(p) {
  asking.value = asking.value === p.submissionId ? null : p.submissionId
  withdrawError.value = ''
}

async function cancelWithdraw(p) {
  asking.value = null
  await nextTick()
  document.getElementById(`withdraw-${p.submissionId}`)?.focus()
}

async function withdraw(p) {
  const uid = authStore.user?.uid
  withdrawing.value = p.submissionId
  withdrawError.value = ''
  withdrawn.value = ''
  try {
    await api.del(`/api/me/photo-submissions/${p.submissionId}`)
    if (authStore.user?.uid !== uid) return
    sentPhotos.value = sentPhotos.value.filter((s) => s.submissionId !== p.submissionId)
    asking.value = null
    withdrawn.value = 'Photo withdrawn.'
    // The button it was pressed on is gone, so the focus goes to what says it worked.
    await nextTick()
    noteEl.value?.focus()
  } catch (e) {
    // failureWords shows the API's words for a refusal but not for a 502, which here says to try again.
    withdrawError.value = e.status === 502 ? e.message : failureWords(e)
  } finally {
    withdrawing.value = null
  }
}

onActivated(async () => {
  asking.value = null
  withdrawError.value = ''
  withdrawn.value = ''
  // An answer that lands after sign-out is not for whoever is here now, so it is written only for the
  // account the read began for.
  const uid = authStore.user?.uid
  try {
    const { data } = await api.get('/api/me/photo-submissions')
    if (authStore.user?.uid === uid) sentPhotos.value = data
  } catch {
    sentPhotos.value = []
  }
})
watch(() => authStore.isAuthenticated, (on) => {
  if (!on) {
    sentPhotos.value = []
    asking.value = null
    withdrawn.value = ''
  }
})

const signOut = async () => {
  await authStore.logout()
  void router.push('/')
}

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
// Said once the form has been sent, and gone as soon as the field is filled. The workplace is optional.
const applyTried = ref(false)
const applyMissing = computed(() => (applyTried.value ? {
  profession: applyProfession.value ? undefined : 'Choose your profession.',
  name: applyName.value.trim() ? undefined : 'Enter your name as it is on your licence.',
  licence: applyLicence.value.trim() ? undefined : 'Enter your PRC licence number.',
} : {}))
// What the API refused, by its field, and gone once the form changes.
const applyRefused = ref({})
watch([applyProfession, applyName, applyLicence, applyInstitution], () => { applyRefused.value = {} })
const applySaid = computed(() => ({
  profession: applyMissing.value.profession ?? applyRefused.value.profession,
  name: applyMissing.value.name ?? applyRefused.value.fullName,
  licence: applyMissing.value.licence ?? applyRefused.value.licenceNo,
  institution: applyRefused.value.institution,
}))

async function submitApplication() {
  applyTried.value = true
  if (Object.values(applyMissing.value).some(Boolean)) {
    void focusFirstError()
    return
  }
  applying.value = true
  applyError.value = ''
  applyRefused.value = {}
  try {
    await authStore.applyForPharmacist({
      fullName: applyName.value,
      licenceNo: applyLicence.value,
      institution: applyInstitution.value || undefined,
      profession: applyProfession.value,
    })
    applyOpen.value = false
  } catch (e) {
    applyRefused.value = e.fields ?? {}
    applyError.value = e.fields ? '' : failureWords(e)
    void focusFirstError()
  } finally {
    applying.value = false
  }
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
    meds.clear()
    void router.push('/')
  } catch (e) {
    if (POPUP_CANCELLED.has(e.code)) return
    deleteError.value = e.dataDeleted
      ? 'Your medicines and account details are erased, but the sign-in itself could not be removed. Try again to finish.'
      : `Nothing was deleted. ${DELETE_ERRORS[e.code] || failureWords(e)}`
  } finally {
    deleting.value = false
    deletePassword.value = ''
  }
}
</script>

<style scoped>
.account-facts { margin-top: var(--space-6); }
.account-facts p { margin: 0; }
.row-with-action { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: var(--space-3); }
.row-text { flex: 1 1 16rem; display: grid; gap: var(--space-2); }
.decision-reason { color: var(--ink-muted); }
.sent-list { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--space-4); }
.sent-photo { display: grid; gap: var(--space-1); }
.sent-status { font-weight: 700; }
.sent-note:not(:empty) { margin-bottom: var(--space-3); }
.withdraw { justify-self: start; margin-top: var(--space-2); }
.withdraw-confirm { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); font-size: var(--step-small); color: var(--ink); }
.withdraw-confirm .error-strip { flex-basis: 100%; margin: 0; }
.form-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); justify-content: flex-end; margin-top: var(--space-4); }

.confirm-card { padding: var(--space-5); }
.confirm-title { margin: 0; font-family: var(--font-body); font-size: var(--step-section); font-weight: 800; color: var(--ink); }
.confirm-text { margin: var(--space-3) 0 0; font-size: var(--step-small); color: var(--ink); }
.confirm-field { margin-top: var(--space-4); }
@media (max-width: 599.98px) {
  .account-facts { margin-top: var(--space-3); }
  .account-facts > .account-more { padding: 0; }
  .account-row {
    display: flex; align-items: center; justify-content: space-between; gap: var(--space-3);
    min-height: var(--control-height); padding: var(--space-2) var(--space-4); border-bottom: 1px solid var(--rule);
    font-size: var(--step-body); font-weight: 700; color: var(--ink); text-decoration: none;
  }
  .account-row-count { font-size: var(--step-caption); font-weight: 400; color: var(--ink-muted); }
  .account-out { padding: var(--space-3) var(--space-4); }
  .account-signout, .delete-trigger { width: 100%; }
}
</style>
