<template>
  <div class="page-wide">
    <AuthLayout :headline="panel.headline" :mark="panel.mark" :points="panel.points">
      <PageHeader title="Welcome back" description="Sign in to carry on where you left off." />

      <!-- A field is judged when it is left or the form is sent, and again as it is typed in only
           once it is wrong: nobody is told off for an address they have not finished typing. -->
      <v-form @submit.prevent="login" ref="form" class="login-form" validate-on="invalid-input lazy">
        <div class="field-block">
          <label class="field-label" for="login-email">Email address</label>
          <!-- "username", not "email": password managers pair the address with the password by it
               (web.dev, Sign-in form best practices). -->
          <v-text-field
            id="login-email"
            v-model="email"
            type="email"
            autocomplete="username"
            hide-details="auto"
            aria-describedby="login-email-messages"
            class="field-input"
            placeholder="name@institution.org"
            :rules="[rules.email]"
            required
          ></v-text-field>
        </div>

        <div class="field-block">
          <div class="field-label-row">
            <label class="field-label" for="login-password">Password</label>
            <RouterLink :to="forgotLink" class="form-link forgot-link">Forgot password?</RouterLink>
          </div>
          <PasswordField
            id="login-password"
            v-model="password"
            autocomplete="current-password"
            aria-describedby="login-password-messages"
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

        <v-btn type="submit" block class="btn-primary" :loading="loading">Sign in</v-btn>

        <GoogleSignIn />

        <!-- Patients create their own account (owner, 2026-10-27). A new account is always a
             patient: the API provisions it so, and the pharmacist tier needs an approved PRC
             licence, so sign-up opens My list, never Check or Reference chat. -->
        <div class="form-foot">
          <span>No account?</span>
          <RouterLink to="/signup" class="form-link">Create an account</RouterLink>
        </div>
      </v-form>
    </AuthLayout>
  </div>
</template>

<script setup>
import { computed, ref, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import { focusFirstError } from '@/util/forms'
import { validateEmail, validatePassword } from '@/util/validation'
import PageHeader from '@/components/PageHeader.vue'
import PasswordField from '@/components/PasswordField.vue'
import GoogleSignIn from '@/components/GoogleSignIn.vue'
import AuthLayout from '@/components/AuthLayout.vue'

const email = ref('')
const password = ref('')
const errorMessage = ref('')
const loading = ref(false)
const router = useRouter()
const authStore = useAuthStore()
const form = ref(null)

const panel = {
  headline: 'Every interaction looked up in published data.',
  mark: 'looked up',
  points: [
    { lead: 'Doctors, nurses and pharmacists', text: 'check a whole prescription at once.' },
    { lead: 'Everyone else', text: 'keeps a list of their own medicines and sees how they interact.' },
  ],
}

// The reset page starts with whatever address was typed here.
const forgotLink = computed(() => (email.value ? `/forgot-password?email=${encodeURIComponent(email.value)}` : '/forgot-password'))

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
  if (!isValid?.valid) {
    void focusFirstError()
    return
  }

  loading.value = true
  try {
    await authStore.login({ email: email.value, password: password.value })
    void router.push(landing())
  } catch (error) {
    errorMessage.value = LOGIN_ERRORS[error.code] || 'Sign-in did not work. Try again.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.login-form { margin-top: var(--space-5); }
.error-note { margin: var(--space-3) 0; border-color: var(--error) !important; }
.consent-note { margin: 0 0 var(--space-3); font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.verify-note { margin: var(--space-5) 0 0; font-size: var(--step-small); color: var(--ink); }
.field-label-row { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-3); }
.forgot-link { font-size: var(--step-small); }
@media (max-width: 599.98px) { .login-form { margin-top: var(--space-4); } }
</style>
