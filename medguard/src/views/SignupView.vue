<template>
  <div class="page-narrow">
    <template v-if="!sent">
      <PageHeader
        title="Start with an account"
        description="Doctors, nurses and pharmacists: create an account, then apply with your PRC licence. Everyone else gets a personal medicine list."
      />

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
                    <label class="field-label" for="signup-password">Password</label>
                    <PasswordField
                      id="signup-password"
                      v-model="password"
                      autocomplete="new-password"
                      aria-describedby="signup-password-messages"
                      :rules="[rules.password]"
                      required
                    />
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
                    See the <RouterLink to="/privacy" class="form-link">privacy notice</RouterLink>.
                  </p>

                  <v-btn type="submit" block class="btn-primary" :loading="loading">
                    Create account
                  </v-btn>

                  <GoogleSignIn />

                  <div class="form-foot">
                    <span>Already registered?</span>
                    <RouterLink to="/login" class="form-link">Sign in</RouterLink>
                  </div>
                </v-form>

      <p class="form-note">Patients get a list of their own medicines. Professionals also get the interaction checker.</p>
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
      <div class="form-foot">
        <span>Confirmed it?</span>
        <RouterLink to="/login" class="form-link">Sign in</RouterLink>
      </div>
    </template>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth'
import { auth } from '@/util/firebase'
import { focusFirstError } from '@/util/forms'
import { validateEmail, validatePassword } from '@/util/validation'
import PageHeader from '@/components/PageHeader.vue'
import PasswordField from '@/components/PasswordField.vue'
import GoogleSignIn from '@/components/GoogleSignIn.vue'

const email = ref('')
const password = ref('')
const errorMessage = ref('')
const loading = ref(false)
const sent = ref(false)
const form = ref(null)

const rules = {
  email: (v) => validateEmail(v),
  password: (v) => validatePassword(v),
}

const SIGNUP_ERRORS = {
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/weak-password': 'Pick a longer password, of at least six characters.',
  'auth/operation-not-allowed': 'Sign-up is not enabled for this project yet.',
}

const signup = async () => {
  errorMessage.value = ''
  const isValid = await form.value?.validate()
  if (!isValid?.valid) {
    focusFirstError()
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
</script>

<style scoped>
.login-form { margin-top: var(--space-6); }
.error-note { margin: var(--space-3) 0; border-color: var(--error) !important; }
.consent-note { margin: 0 0 var(--space-3); font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.verify-note { margin: var(--space-5) 0 0; font-size: var(--step-small); color: var(--ink); }
.page-narrow { max-width: 480px; }
@media (max-width: 599.98px) { .login-form { margin-top: var(--space-4); } }
</style>
