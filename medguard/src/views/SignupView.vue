<template>
  <div class="login-wrap">
    <div class="login-card">
      <!-- Left: identity panel -->
      <aside class="login-aside">
        <div class="aside-top">
          <span class="label-eyebrow">Create an account</span>
        </div>

        <div class="aside-mark">
          <BrandMark :size="88" variant="on-ink" class="aside-logo" />
          <div class="brand-word aside-name">MedGuard</div>
          <div class="aside-sub">Drug-interaction reference</div>
        </div>

        <div class="aside-quote">
          <p class="quote-text">
            Patients get a list of their own medicines. Professionals also get the
            interaction checker.
          </p>
        </div>
      </aside>

      <!-- Right: form -->
      <section class="login-form-panel">
        <div class="form-meta">
          <span class="label-eyebrow">Sign up</span>
        </div>

        <template v-if="!sent">
          <h1 class="form-title">Start with an <em>account.</em></h1>
          <p class="form-sub">
            Doctors, nurses and pharmacists: create an account, then apply with your PRC licence.
            Everyone else gets a personal medicine list.
          </p>

          <v-form @submit.prevent="signup" ref="form" class="mt-8">
            <div class="field-block">
              <label class="field-label" for="signup-email">Email address</label>
              <v-text-field
                id="signup-email"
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
              <label class="field-label" for="signup-password">
                Password
                <button type="button" class="reveal" @click="showPassword = !showPassword">
                  {{ showPassword ? 'hide' : 'reveal' }}
                </button>
              </label>
              <v-text-field
                id="signup-password"
                v-model="password"
                autocomplete="new-password"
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

            <p class="consent-note">
              MedGuard stores your email address and any medicines you add to your list. If you
              apply for professional access, it also keeps your application. You can delete all
              of it at any time from your Account page.
              See the <RouterLink to="/privacy" class="form-link">privacy notice</RouterLink>.
            </p>

            <v-btn type="submit" block class="btn-ink mt-4" size="x-large" :loading="loading">
              Create account →
            </v-btn>

            <div class="form-foot mt-6">
              <span class="mono-line">Already registered?</span>
              <RouterLink to="/login" class="form-link">Sign in</RouterLink>
            </div>
          </v-form>
        </template>

        <!-- Verification is not a formality: the pharmacist tier is granted from a
             VERIFIED address on a known institutional domain, so an unconfirmed
             address stays a personal account however it is spelled. -->
        <template v-else>
          <h1 class="form-title">Check your <em>inbox.</em></h1>
          <p class="form-sub">
            A confirmation link is on its way to <strong>{{ email }}</strong>.
          </p>
          <div class="verify-note paper-card">
            <p class="editorial-prose">
              Open it, then sign in. If your address belongs to a registered institution,
              confirming it gives you the professional tools. Until you confirm it, the account
              stays a personal one, whatever its domain.
            </p>
          </div>
          <div class="form-foot mt-6">
            <span class="mono-line">Confirmed it?</span>
            <RouterLink to="/login" class="form-link">Sign in</RouterLink>
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { RouterLink } from 'vue-router'
import { createUserWithEmailAndPassword, sendEmailVerification, signOut } from 'firebase/auth'
import { auth } from '@/util/firebase'
import { validateEmail, validatePassword } from '@/util/validation'
import BrandMark from '@/components/BrandMark.vue'

const email = ref('')
const password = ref('')
const showPassword = ref(false)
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
  if (!isValid?.valid) return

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
/* Deliberately the same shell as LoginView: the two pages are one flow, and a
   different layout between them would read as a different product. */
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
.aside-top { display: flex; justify-content: space-between; color: var(--on-ink-muted); }
.aside-top .label-eyebrow { color: var(--on-ink-muted); }
.aside-mark { margin: auto 0; text-align: center; }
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

.login-form-panel { padding: var(--space-7) var(--space-7); display: flex; flex-direction: column; }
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
.consent-note {
  font-size: var(--step-small);
  color: var(--ink-muted);
  line-height: 1.5;
  margin: 0 0 var(--space-1);
}
.verify-note { padding: var(--space-4) var(--space-5); margin-top: var(--space-5); }
.verify-note .editorial-prose { margin: 0; }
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
