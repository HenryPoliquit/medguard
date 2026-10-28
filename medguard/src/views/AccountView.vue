<template>
  <div class="editorial-container editorial-container--narrow">
    <EditorialHeader
      eyebrow="Account"
      title="Your account"
      size="heading"
      rule
      :lede="authStore.user?.email ? `Signed in as ${authStore.user.email}.` : undefined"
    />

    <!-- Professional access, for doctors, nurses and pharmacists. Most have no
         institutional email, so the PRC licence number and the administrator's check
         are the route in; an allowlisted domain grants the tier without an application. -->
    <div class="access-block paper-card">
      <span class="label-eyebrow">Professional access</span>

      <template v-if="authStore.isPharmacist">
        <p class="editorial-prose">
          You have professional access: the interaction checker and Ask.
        </p>
      </template>

      <template v-else-if="authStore.pharmacistStatus === 'pending'">
        <p class="editorial-prose">
          Your application is with us. We check the PRC licence number against the
          Commission's roster by hand, so this is not instant. You keep full use of
          your account in the meantime.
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
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import EditorialHeader from '@/components/EditorialHeader.vue'
import { useAuthStore, useMedicationsStore } from '@/stores/store'
import { POPUP_CANCELLED } from '@/util/firebase'

const authStore = useAuthStore()
const meds = useMedicationsStore()
const router = useRouter()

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
</script>

<style scoped>
.apply-select { width: 100%; padding: 10px 12px; border: 1px solid var(--rule-strong); background: var(--surface-card); color: var(--ink); font-family: var(--font-body); font-size: 1rem; }
.decision-reason { color: var(--ink-muted); }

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
