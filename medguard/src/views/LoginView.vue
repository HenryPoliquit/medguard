<template>
  <div class="page-narrow">
    <PageHeader title="Welcome back" description="Sign in to your medicine list, or to the interaction checker." />

    <v-form @submit.prevent="login" ref="form" class="login-form">
              <div class="field-block">
                <label class="field-label" for="login-email">
                  Email address
                </label>
                <v-text-field
                  id="login-email"
                  v-model="email"
                  type="email"
                  autocomplete="email"
                  hide-details
                  class="editorial-input"
                  placeholder="name@institution.org"
                  :rules="[rules.email]"
                  required
                ></v-text-field>
              </div>

              <div class="field-block">
                <label class="field-label" for="login-password">
                  Password
                  <button type="button" class="form-reveal" @click="showPassword = !showPassword">
                    {{ showPassword ? 'hide' : 'reveal' }}
                  </button>
                </label>
                <v-text-field
                  id="login-password"
                  v-model="password"
                  autocomplete="current-password"
                  hide-details
                  class="editorial-input"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="•••••••••"
                  :rules="[rules.password]"
                  required
                ></v-text-field>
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

              <v-btn
                type="submit"
                block
                class="btn-primary login-submit"
                size="large"
                :loading="loading"
              >
                Sign in
              </v-btn>

              <!-- No "Continue with Google" until the provider is switched on (owner, 2026-10-26):
                   a Google-branded button that cannot work, on a free Firebase address, got
                   this page flagged as phishing by Safe Browsing. The store keeps
                   loginWithGoogle, so bringing it back is this template and its handler. -->
              <!-- Patients create their own account (owner, 2026-10-27). A new account is always a
                   patient: the API provisions it so, and the pharmacist tier needs an approved PRC
                   licence, so sign-up opens My list, never Check or Ask. -->
              <div class="form-foot">
                <span>No account?</span>
                <RouterLink to="/signup" class="form-link">Create an account</RouterLink>
              </div>
            </v-form>

    <p class="form-note">Every severity comes from DDInter 2.0, looked up and shown as published. None is generated.</p>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import { validateEmail, validatePassword } from '@/util/validation'
import PageHeader from '@/components/PageHeader.vue'

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const errorMessage = ref('')
const loading = ref(false)
const router = useRouter()
const authStore = useAuthStore()
const form = ref(null)

const rules = {
  email: (v) => validateEmail(v),
  password: (v) => validatePassword(v),
}

// Where a successful sign-in lands. The store has already fetched the tier by this
// point, so this reads the answer rather than guessing; a patient sent to /check
// would be bounced straight back by the router guard.
const landing = () => (authStore.isPharmacist ? '/check' : '/dashboard')

onMounted(() => {
  email.value = ''
  password.value = ''
  errorMessage.value = ''
})

// Firebase's own messages ("Firebase: Error (auth/invalid-credential).") are not for readers.
const LOGIN_ERRORS = {
  'auth/invalid-credential': 'That email and password do not match an account.',
  'auth/wrong-password': 'That email and password do not match an account.',
  'auth/user-not-found': 'That email and password do not match an account.',
  'auth/invalid-email': 'That does not look like an email address.',
  'auth/user-disabled': 'This account has been switched off.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'MedGuard could not reach the sign-in service. Check your connection.',
}

const login = async () => {
  errorMessage.value = ''
  const isValid = await form.value?.validate()
  if (!isValid?.valid) return

  loading.value = true
  try {
    await authStore.login({ email: email.value, password: password.value })
    router.push(landing())
  } catch (error) {
    errorMessage.value = LOGIN_ERRORS[error.code] || 'Sign-in did not work. Try again.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-form { margin-top: var(--space-6); }
.login-submit { margin-top: var(--space-2); }
.error-note { margin: var(--space-3) 0; border-color: var(--error) !important; }
.consent-note { margin: 0 0 var(--space-3); font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.verify-note { margin: var(--space-5) 0 0; font-size: var(--step-small); color: var(--ink); }
.page-narrow { max-width: 480px; }
</style>
