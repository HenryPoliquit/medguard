<template>
  <div class="page-wide">
    <AuthLayout :headline="panel.headline" :mark="panel.mark" :points="panel.points">
      <template v-if="!sent">
        <PageHeader title="Reset your password" description="Enter the email address you sign in with. We'll send a link to choose a new password." />

        <v-form @submit.prevent="send" class="login-form">
          <div class="field-block">
            <label class="field-label" for="reset-email">Email address</label>
            <v-text-field
              id="reset-email"
              v-model="email"
              type="email"
              autocomplete="username"
              hide-details="auto"
              aria-describedby="reset-email-messages"
              class="field-input"
              placeholder="name@institution.org"
              :error-messages="fieldError"
              required
              @update:model-value="fieldError = ''"
            ></v-text-field>
          </div>

          <v-alert v-if="errorMessage" type="error" variant="outlined" density="compact" class="error-note">
            {{ errorMessage }}
          </v-alert>

          <v-btn type="submit" block class="btn-primary" :loading="loading">Send the link</v-btn>

          <div class="form-foot">
            <span>Remembered it?</span>
            <RouterLink to="/login" class="form-link">Sign in</RouterLink>
          </div>
        </v-form>
      </template>

      <!-- The same words whether or not the address has an account, so the page never tells
           anyone which addresses do (spec docs/audit/2026-11-28-sign-in-pages-spec.md). -->
      <template v-else>
        <PageHeader title="Check your inbox" />
        <p class="verify-note">
          If an account exists for <strong>{{ email }}</strong>, a link to reset its password is on
          its way. It can take a few minutes; check spam too.
        </p>
        <div class="form-foot">
          <RouterLink to="/login" class="form-link">Back to sign in</RouterLink>
          <v-btn class="btn-quiet" :loading="loading" @click="send">Send it again</v-btn>
        </div>
      </template>
    </AuthLayout>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { sendPasswordResetEmail } from 'firebase/auth'
import { auth } from '@/util/firebase'
import { validateEmail } from '@/util/validation'
import PageHeader from '@/components/PageHeader.vue'
import AuthLayout from '@/components/AuthLayout.vue'

const route = useRoute()
const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const fieldError = ref('')
const errorMessage = ref('')
const loading = ref(false)
const sent = ref(false)

const panel = {
  headline: 'Back to your list in a minute.',
  mark: 'in a minute',
  points: [
    { lead: 'One link,', text: 'sent to the address you sign in with.' },
    { lead: 'Signed in with Google?', text: 'This adds a password to the same account; Google keeps working.' },
  ],
}

const RESET_ERRORS = {
  'auth/too-many-requests': 'Too many requests. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'MedGuard could not reach the sign-in service. Check your connection.',
}

const send = async () => {
  errorMessage.value = ''
  const valid = validateEmail(email.value.trim())
  if (valid !== true) {
    fieldError.value = valid
    document.getElementById('reset-email')?.focus()
    return
  }
  loading.value = true
  try {
    await sendPasswordResetEmail(auth, email.value.trim())
    sent.value = true
  } catch (error) {
    // No account is answered as a sent link; an address Firebase refuses is marked on the field.
    if (error.code === 'auth/user-not-found') sent.value = true
    else if (error.code === 'auth/invalid-email') fieldError.value = 'That does not look like an email address.'
    else errorMessage.value = RESET_ERRORS[error.code] || 'The link could not be sent. Try again.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-form { margin-top: var(--space-5); }
.error-note { margin: var(--space-3) 0; border-color: var(--error) !important; }
.verify-note { margin: var(--space-5) 0 0; font-size: var(--step-small); line-height: 1.6; color: var(--ink); }
</style>
