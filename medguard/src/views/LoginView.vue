<template>
  <div class="login-wrap">
    <div class="login-card">
      <!-- Left: identity panel -->
      <aside class="login-aside">
        <div class="aside-top">
          <span class="label-eyebrow">For healthcare professionals and patients</span>
        </div>

        <div class="aside-mark">
          <BrandMark :size="88" variant="on-ink" class="aside-logo" />
          <div class="brand-word aside-name">MedGuard</div>
          <div class="aside-sub">Drug-interaction reference</div>
        </div>

        <div class="aside-quote">
          <p class="quote-text">
            Every severity comes from DDInter 2.0, looked up and shown as published.
            None is generated.
          </p>
        </div>
      </aside>

      <!-- Right: form -->
      <section class="login-form-panel">
        <div class="form-meta">
          <span class="label-eyebrow">Sign in</span>
        </div>

        <h1 class="form-title">Welcome <em>back.</em></h1>
        <p class="form-sub">Sign in to your medicine list, or to the interaction checker.</p>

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

          <!-- No "Continue with Google" until the provider is switched on (owner, 2026-10-26):
               a Google-branded button that cannot work, on a free Firebase address, got
               this page flagged as phishing by Safe Browsing. The store keeps
               loginWithGoogle, so bringing it back is this template and its handler. -->
          <!-- Patients create their own account (owner, 2026-10-27). A new account is always a
               patient: the API provisions it so, and the pharmacist tier needs an approved PRC
               licence, so sign-up opens My list, never Check or Ask. -->
          <div class="form-foot mt-6">
            <span class="mono-line">No account?</span>
            <RouterLink to="/signup" class="form-link">Create an account</RouterLink>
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
import BrandMark from '@/components/BrandMark.vue'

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
.login-wrap {
  min-height: calc(100vh - 168px);
  display: grid;
  place-items: center;
  padding: var(--space-7) var(--space-5);
}
.login-card {
  width: 100%;
  max-width: 1080px;
  display: grid;
  grid-template-columns: 0.85fr 1fr;
  border: 1px solid var(--ink);
  background: var(--surface-card);
  box-shadow: var(--shadow-lift);
  position: relative;
}
@media (max-width: 860px) { .login-card { grid-template-columns: 1fr; } }

/* Aside */
.login-aside {
  background: var(--ink);
  color: var(--surface-page);
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  position: relative;
  min-height: 580px;
  background-image:
    repeating-linear-gradient(0deg, transparent 0, transparent 28px, rgba(250,251,254,0.05) 28px, rgba(250,251,254,0.05) 29px);
}
.aside-top, .aside-bottom {
  display: flex; justify-content: space-between;
  color: var(--on-ink-muted);
}
.aside-top .label-eyebrow,
.aside-top .mono-line,
.aside-bottom .mono-line { color: var(--on-ink-muted); }
.aside-mark {
  margin: auto 0;
  text-align: center;
}
.aside-logo { margin: 0 auto var(--space-4); }
.aside-name { font-size: 3rem; color: var(--surface-page); }
.aside-sub {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 0.95rem;
  color: var(--on-ink-muted);
  margin-top: 6px;
}
.aside-quote {
  border-top: 1px solid rgba(250,251,254,0.25);
  padding-top: var(--space-4);
  margin-top: var(--space-5);
}
.quote-text {
  font-family: var(--font-display);
  font-style: italic;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--on-ink-muted);
  margin: 0;
}

/* Form */
.login-form-panel {
  padding: var(--space-7) var(--space-7);
  display: flex;
  flex-direction: column;
}
.form-meta {
  display: flex; justify-content: space-between; align-items: baseline;
  border-bottom: 1px solid var(--ink);
  padding-bottom: var(--space-3);
}
.form-title {
  font-family: var(--font-display);
  font-variation-settings: "opsz" 144, "SOFT" 60;
  font-size: clamp(2rem, 4vw, 3.2rem);
  font-weight: 400;
  letter-spacing: -0.025em;
  line-height: 1.05;
  margin: var(--space-6) 0 var(--space-3);
  color: var(--ink);
}
.form-title em {
  font-style: italic;
  color: var(--brand);
  font-variation-settings: "opsz" 144, "SOFT" 100, "WONK" 1;
}
.form-sub {
  font-family: var(--font-display);
  font-style: italic;
  color: var(--ink-muted);
  font-size: 1.05rem;
  margin: 0;
}

.field-block { margin-bottom: var(--space-6); }
.reveal {
  margin-left: auto;
  font-family: var(--font-body);
  font-size: 0.78rem;
  background: none; border: none;
  color: var(--brand);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
}

.error-note { border-color: var(--error) !important; }

.form-foot {
  display: flex; justify-content: space-between; align-items: center;
  border-top: 1px solid var(--rule); padding-top: var(--space-4);
}
.form-link {
  font-family: var(--font-display);
  font-style: italic;
  color: var(--brand);
  text-decoration: none;
  border-bottom: 1px solid var(--brand);
  font-size: 0.98rem;
}
</style>
