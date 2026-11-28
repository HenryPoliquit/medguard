<template>
  <div class="page-wide">
    <AuthLayout :headline="panel.headline" :mark="panel.mark" :points="panel.points">
      <template v-if="!sent">
        <PageHeader title="Create an account" description="Which describes you?" />

        <!-- Who-are-you first (spec docs/audit/2026-11-28-sign-in-pages-spec.md): a Google account
             can never hold professional access, so Google is offered to patients only. The choice
             stores nothing; a new account is a patient either way until access is approved. -->
        <div class="auth-choices" role="group" aria-label="Which describes you?">
          <button
            v-for="c in CHOICES" :key="c.value" type="button" class="auth-choice"
            :aria-pressed="String(who === c.value)" @click="who = c.value"
          >
            <strong>{{ c.title }}</strong>
            <span>{{ c.text }}</span>
          </button>
        </div>

        <v-form @submit.prevent="signup" ref="form" class="login-form" validate-on="invalid-input lazy">
          <div class="field-block">
            <label class="field-label" for="signup-email">Email address</label>
            <v-text-field
              id="signup-email"
              v-model="email"
              type="email"
              autocomplete="email"
              hide-details="auto"
              aria-describedby="signup-email-messages"
              class="field-input"
              placeholder="name@institution.org"
              :rules="[rules.email]"
              required
            ></v-text-field>
          </div>

          <div class="field-block">
            <label class="field-label" for="signup-password">Create a password</label>
            <PasswordField
              id="signup-password"
              v-model="password"
              autocomplete="new-password"
              aria-describedby="signup-password-messages signup-password-rules"
              :rules="[rules.password]"
              required
            />
            <!-- The rules before any mistake (Baymard, GOV.UK), ticked by icon and words, not
                 colour alone. -->
            <ul id="signup-password-rules" class="password-rules">
              <li v-for="c in checks" :key="c.text" :class="{ 'is-met': c.met }">
                <v-icon :icon="c.met ? mdiCheckCircle : mdiCircleOutline" size="16" aria-hidden="true" />
                {{ c.text }}<span class="sr-only">{{ c.met ? ', done' : '' }}</span>
              </li>
            </ul>
          </div>

          <v-alert
            v-if="errorMessage"
            type="error"
            variant="outlined"
            density="compact"
            class="error-note"
          >
            {{ errorMessage }}
          </v-alert>

          <p class="consent-note">
            MedGuard stores your email address and any medicines you add to your list. If you
            apply for professional access, it also keeps your application. You can delete all
            of it at any time from your Account page.
          </p>

          <v-btn type="submit" block class="btn-primary" :loading="loading">
            Create account
          </v-btn>

          <p class="terms-note">
            By creating an account you agree to the <RouterLink to="/terms" class="form-link">Terms</RouterLink>
            and the <RouterLink to="/privacy" class="form-link">privacy notice</RouterLink>.
          </p>

          <p v-if="who === 'professional'" class="who-note">
            Professional access is applied for from Account once you have confirmed your email.
          </p>

          <GoogleSignIn v-if="who === 'patient'" />

          <div class="form-foot">
            <span>Already registered?</span>
            <RouterLink to="/login" class="form-link">Sign in</RouterLink>
          </div>
        </v-form>
      </template>

      <!-- Verification is not a formality: the pharmacist tier is granted from a
           VERIFIED address on a known institutional domain, so an unconfirmed
           address stays a personal account however it is spelled. -->
      <template v-else>
        <PageHeader title="Check your inbox" />
        <p class="verify-note">A confirmation link is on its way to <strong>{{ email }}</strong>.</p>
        <p class="verify-note">
          Open it, then sign in. If your address belongs to a registered institution,
          confirming it gives you the professional tools. Until you confirm it, the account
          stays a personal one, whatever its domain.
        </p>
        <p v-if="resendMessage" class="verify-note" role="status">{{ resendMessage }}</p>
        <div class="form-foot">
          <v-btn class="btn-secondary" :loading="resending" @click="resend">Send it again</v-btn>
          <RouterLink to="/login" class="form-link">Sign in</RouterLink>
        </div>
      </template>
    </AuthLayout>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { mdiCheckCircle, mdiCircleOutline } from '@mdi/js'
import { RouterLink } from 'vue-router'
import { createUserWithEmailAndPassword, sendEmailVerification, signInWithEmailAndPassword, signOut } from 'firebase/auth'
import { auth } from '@/util/firebase'
import { focusFirstError } from '@/util/forms'
import { passwordChecks, validateEmail, validateNewPassword } from '@/util/validation'
import PageHeader from '@/components/PageHeader.vue'
import PasswordField from '@/components/PasswordField.vue'
import GoogleSignIn from '@/components/GoogleSignIn.vue'
import AuthLayout from '@/components/AuthLayout.vue'

const email = ref('')
const password = ref('')
const errorMessage = ref('')
const loading = ref(false)
const sent = ref(false)
const form = ref(null)
const who = ref('')
const resending = ref(false)
const resendMessage = ref('')

const CHOICES = [
  { value: 'professional', title: 'Doctor, nurse or pharmacist', text: 'Email and password, then apply with your PRC licence from your Account page.' },
  { value: 'patient', title: 'Patient or carer', text: 'A list of your own medicines. Google works too.' },
]

const panel = {
  headline: 'Start with an account.',
  mark: 'an account',
  points: [
    { lead: 'Free,', text: 'and you can delete it and everything in it from your Account page.' },
    { lead: 'Your own data only.', text: 'We store your email and the medicines you add. Nothing about your patients.' },
  ],
}

const checks = computed(() => passwordChecks(password.value, email.value))

const rules = {
  email: (v) => validateEmail(v),
  password: (v) => validateNewPassword(v, email.value),
}

const SIGNUP_ERRORS = {
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/weak-password': 'Use at least 8 characters.',
  'auth/operation-not-allowed': 'Sign-up is not enabled for this project yet.',
}

const signup = async () => {
  errorMessage.value = ''
  const isValid = await form.value?.validate()
  if (!isValid?.valid) {
    void focusFirstError()
    return
  }

  loading.value = true
  try {
    const cred = await createUserWithEmailAndPassword(auth, email.value, password.value)
    await sendEmailVerification(cred.user)
    // Firebase signs the new account in automatically. Sign it straight back out:
    // until the address is confirmed the tier cannot be granted, so landing them in
    // the app now would show a patient dashboard to someone expecting the pharmacist
    // tools and make the verification step look optional.
    await signOut(auth)
    sent.value = true
  } catch (error) {
    errorMessage.value = SIGNUP_ERRORS[error.code] || error.message || 'Could not create the account.'
  } finally {
    loading.value = false
  }
}

// The new account was signed out, so sign in for a moment with the details still in this tab,
// send the link again, and sign out. Nothing leaves the browser that sign-up did not send.
const resend = async () => {
  resendMessage.value = ''
  resending.value = true
  try {
    const cred = await signInWithEmailAndPassword(auth, email.value, password.value)
    await sendEmailVerification(cred.user)
    resendMessage.value = 'Sent again.'
  } catch (error) {
    resendMessage.value = error.code === 'auth/too-many-requests'
      ? 'Too many requests. Wait a few minutes, then try again.'
      : 'The email could not be sent again. Try signing in instead.'
  } finally {
    await signOut(auth).catch(() => {})
    resending.value = false
  }
}
</script>

<style scoped>
.login-form { margin-top: var(--space-5); }
.error-note { margin: var(--space-3) 0; border-color: var(--error) !important; }
.consent-note { margin: 0 0 var(--space-3); font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.verify-note { margin: var(--space-5) 0 0; font-size: var(--step-small); color: var(--ink); }
.auth-choices { display: grid; gap: var(--space-3); margin-top: var(--space-5); }
.auth-choice {
  display: grid; gap: var(--space-1); text-align: left; padding: var(--space-4);
  background: var(--surface-card); border: 1px solid var(--rule-strong); border-radius: var(--radius-lg);
  color: var(--ink); font: inherit; cursor: pointer;
}
.auth-choice strong { font-size: var(--step-body); }
.auth-choice span { font-size: var(--step-small); line-height: 1.5; color: var(--ink-muted); }
.auth-choice:hover { background: var(--mark-hover); }
.auth-choice[aria-pressed='true'] { background: var(--mark-soft); border-color: var(--mark); }
.auth-choice[aria-pressed='true']:hover { background: var(--mark-tint); }
.auth-choice:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.password-rules { list-style: none; margin: var(--space-2) 0 0; padding: 0; display: grid; gap: var(--space-1); font-size: var(--step-small); color: var(--ink-muted); }
.password-rules li { display: flex; align-items: center; gap: var(--space-2); }
.password-rules li.is-met { color: var(--ink); }
.password-rules li.is-met :deep(.v-icon) { color: var(--brand); }
.terms-note, .who-note { margin: var(--space-3) 0 0; font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (max-width: 599.98px) { .login-form { margin-top: var(--space-4); } }
</style>
