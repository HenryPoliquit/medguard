<template>
  <div class="login-wrap">
    <div class="login-card ink-rise">
      <!-- Left: identity panel -->
      <aside class="login-aside">
        <div class="aside-top">
          <span class="label-eyebrow">Pharmacist access</span>
        </div>

        <div class="aside-mark">
          <img :src="medguardLogo" alt="MedGuard" class="aside-logo" />
          <div class="font-display aside-name">MedGuard</div>
          <div class="aside-sub">Drug-interaction reference</div>
        </div>

        <div class="aside-quote">
          <p class="quote-text">
            <span class="quote-mark">“</span>The pharmacist's first duty is attention.
            The second, memory.<span class="quote-mark">”</span>
          </p>
        </div>
      </aside>

      <!-- Right: form -->
      <section class="login-form-panel">
        <div class="form-meta">
          <span class="label-eyebrow">Sign in</span>
        </div>

        <h1 class="form-title">Welcome back, <em>Pharmacist.</em></h1>
        <p class="form-sub">Sign in to open the interaction checker.</p>

        <v-form @submit.prevent="login" ref="form" class="mt-8">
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
              <button type="button" class="reveal" @click="showPassword = !showPassword">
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
            class="my-4 error-note"
          >
            <span class="mono-line">⚠ {{ errorMessage }}</span>
          </v-alert>

          <v-btn
            type="submit"
            block
            class="btn-ink mt-6"
            size="x-large"
            :loading="loading"
          >
            Sign in →
          </v-btn>

          <div class="alt-divider">
            <span class="alt-divider-text">or</span>
          </div>

          <v-btn
            type="button"
            block
            class="btn-ghost"
            size="x-large"
            :loading="googleLoading"
            @click="loginWithGoogle"
          >
            <v-icon size="20" class="mr-2" aria-hidden="true">{{ mdiGoogle }}</v-icon>
            Continue with Google
          </v-btn>

          <!-- Not a sign-up link, deliberately: MedGuard is invite-only, and client
               self-signup is disabled at the Firebase project level, so a "create an
               account" form here can only ever fail with admin-restricted-operation.
               Account creation IS the access-control boundary; accounts are provisioned
               with the Admin SDK. -->
          <div class="form-foot mt-6">
            <span class="mono-line">No account?</span>
            <RouterLink to="/contact" class="form-link">Request access</RouterLink>
          </div>
        </v-form>
      </section>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import { validateEmail, validatePassword } from '@/util/validation'
import medguardLogo from '@/assets/images/medguard-logo.svg'
import { mdiGoogle } from '@mdi/js'

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const errorMessage = ref('')
const loading = ref(false)
const googleLoading = ref(false)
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

const login = async () => {
  errorMessage.value = ''
  const isValid = await form.value?.validate()
  if (!isValid?.valid) return

  loading.value = true
  try {
    await authStore.login({ email: email.value, password: password.value })
    router.push(landing())
  } catch (error) {
    errorMessage.value = error.message || 'Invalid email or password.'
  } finally {
    loading.value = false
  }
}

// Firebase surfaces cancellation as an error. Closing the popup is a choice, not a
// failure, so it must not leave a red alert on screen.
const GOOGLE_CANCELLED = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
])

const GOOGLE_ERRORS = {
  'auth/operation-not-allowed':
    'Google sign-in is not enabled for this project yet. Use email and password, or ask an administrator to enable it.',
  'auth/account-exists-with-different-credential':
    'That email is already registered with a password. Sign in with your password instead.',
  'auth/popup-blocked':
    'Your browser blocked the sign-in popup. Allow popups for this site and try again.',
  'auth/unauthorized-domain':
    'This domain is not authorised for Google sign-in. Add it in Firebase Authentication settings.',
}

const loginWithGoogle = async () => {
  errorMessage.value = ''
  googleLoading.value = true
  try {
    await authStore.loginWithGoogle()
    router.push(landing())
  } catch (error) {
    if (GOOGLE_CANCELLED.has(error.code)) return
    errorMessage.value = GOOGLE_ERRORS[error.code] || error.message || 'Google sign-in failed.'
  } finally {
    googleLoading.value = false
  }
}
</script>

<style scoped>
.login-wrap {
  min-height: calc(100vh - 168px);
  display: grid;
  place-items: center;
  padding: 48px 24px;
}
.login-card {
  width: 100%;
  max-width: 1080px;
  display: grid;
  grid-template-columns: 0.85fr 1fr;
  border: 1px solid var(--ink);
  background: var(--paper-warm);
  box-shadow: var(--shadow-lift);
  position: relative;
}
@media (max-width: 860px) { .login-card { grid-template-columns: 1fr; } }

/* Aside */
.login-aside {
  background: var(--ink);
  color: var(--paper-warm);
  padding: 32px;
  display: flex;
  flex-direction: column;
  position: relative;
  min-height: 580px;
  background-image:
    repeating-linear-gradient(0deg, transparent 0, transparent 28px, rgba(244,239,230,0.05) 28px, rgba(244,239,230,0.05) 29px);
}
.aside-top, .aside-bottom {
  display: flex; justify-content: space-between;
  color: var(--paper-deep);
}
.aside-top .label-eyebrow,
.aside-top .mono-line,
.aside-bottom .mono-line { color: var(--amber); }
.aside-mark {
  margin: auto 0;
  text-align: center;
}
.aside-logo {
  width: 96px;
  filter: invert(95%) sepia(20%) saturate(300%) hue-rotate(0deg) brightness(0.95);
  opacity: 0.92;
  margin-bottom: 18px;
}
.aside-name {
  font-family: var(--font-display);
  font-size: 3rem;
  font-variation-settings: "opsz" 144, "SOFT" 90, "WONK" 1;
  letter-spacing: -0.03em;
  line-height: 1;
  color: var(--paper-warm);
}
.aside-sub {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 0.95rem;
  color: var(--amber-soft);
  margin-top: 6px;
}
.aside-quote {
  border-top: 1px solid rgba(244,239,230,0.25);
  padding-top: 16px;
  margin-top: 24px;
}
.quote-text {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--paper-deep);
  margin: 0;
}
.quote-mark { color: var(--amber); }

/* Form */
.login-form-panel {
  padding: 48px 44px;
  display: flex;
  flex-direction: column;
}
.form-meta {
  display: flex; justify-content: space-between; align-items: baseline;
  border-bottom: 1px solid var(--ink);
  padding-bottom: 12px;
}
.form-title {
  font-family: var(--font-display);
  font-variation-settings: "opsz" 144, "SOFT" 60;
  font-size: clamp(2rem, 4vw, 3.2rem);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.05;
  margin: 28px 0 12px;
  color: var(--ink);
}
.form-title em {
  font-style: italic;
  color: var(--amber);
  font-variation-settings: "opsz" 144, "SOFT" 100, "WONK" 1;
}
.form-sub {
  font-family: var(--font-display);
  font-style: italic;
  color: var(--ink-soft);
  font-size: 1.05rem;
  margin: 0;
}

.field-block { margin-bottom: 28px; }
.reveal {
  margin-left: auto;
  font-family: var(--font-body);
  font-size: 0.78rem;
  background: none; border: none;
  color: var(--forest);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.error-note { border-color: var(--crimson) !important; }

/* Rule with the word set into it, rather than a plain <hr> — matches the editorial
   rules used elsewhere in the card. */
.alt-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 20px 0 16px;
}
.alt-divider::before,
.alt-divider::after {
  content: '';
  flex: 1;
  border-top: 1px solid var(--rule);
}
.alt-divider-text {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 0.9rem;
  color: var(--ink-soft);
}

.form-foot {
  display: flex; justify-content: space-between; align-items: center;
  border-top: 1px solid var(--rule); padding-top: 14px;
}
.form-link {
  font-family: var(--font-display);
  font-style: italic;
  color: var(--amber);
  text-decoration: none;
  border-bottom: 1px solid var(--amber);
  font-size: 0.98rem;
}
</style>
