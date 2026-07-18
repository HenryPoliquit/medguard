<template>
  <div class="login-wrap">
    <div class="login-card ink-rise">
      <!-- Left: identity panel -->
      <aside class="login-aside">
        <div class="aside-top">
          <span class="label-eyebrow">§ Restricted access</span>
          <span class="mono-line">Form 12—B</span>
        </div>

        <div class="aside-mark">
          <img :src="medguardLogo" alt="MedGuard" class="aside-logo" />
          <div class="font-display aside-name">MedGuard</div>
          <div class="aside-sub">Pharmaceutical Ledger</div>
        </div>

        <div class="aside-quote">
          <p class="quote-text">
            <span class="quote-mark">“</span>The pharmacist's first duty is attention.
            The second, memory.<span class="quote-mark">”</span>
          </p>
          <div class="mono-line mt-3">— House motto, 1908</div>
        </div>

        <div class="aside-bottom">
          <div class="mono-line">SEAL ✦ MG—01</div>
        </div>
      </aside>

      <!-- Right: form -->
      <section class="login-form-panel">
        <div class="form-meta">
          <span class="label-eyebrow">Sign in</span>
          <span class="mono-line">No. 0001 / 0001</span>
        </div>

        <h1 class="form-title">Welcome back, <em>Pharmacist.</em></h1>
        <p class="form-sub">Present your credentials below to enter the ledger.</p>

        <v-form @submit.prevent="login" ref="form" class="mt-8">
          <div class="field-block">
            <label class="field-label" for="login-email">
              <span class="field-no">01</span> Email address
            </label>
            <v-text-field
              id="login-email"
              v-model="email"
              type="email"
              autocomplete="email"
              variant="plain"
              hide-details
              class="editorial-input"
              placeholder="name@institution.org"
              :rules="[rules.email]"
              required
            ></v-text-field>
          </div>

          <div class="field-block">
            <label class="field-label" for="login-password">
              <span class="field-no">02</span> Pass-phrase
              <button type="button" class="reveal" @click="showPassword = !showPassword">
                {{ showPassword ? 'hide' : 'reveal' }}
              </button>
            </label>
            <v-text-field
              id="login-password"
              v-model="password"
              autocomplete="current-password"
              variant="plain"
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
            Sign in to the ledger →
          </v-btn>

          <div class="form-foot mt-6">
            <span class="mono-line">Not on the register?</span>
            <a :href="requestAccessHref" class="form-link">Request access</a>
          </div>
        </v-form>
      </section>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import { validateEmail, validatePassword } from '@/util/validation'
import { site } from '@/config/site'
import medguardLogo from '@/assets/images/medguard-logo.svg'

const requestAccessHref = `mailto:${site.contactEmail}?subject=${encodeURIComponent('MedGuard: request access')}`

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
    router.push('/dashboard')
  } catch (error) {
    errorMessage.value = error.message || 'Invalid email or pass-phrase.'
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
  padding: 48px 24px;
}
.login-card {
  width: 100%;
  max-width: 1080px;
  display: grid;
  grid-template-columns: 0.85fr 1fr;
  border: 1px solid var(--ink);
  background: var(--paper-warm);
  position: relative;
}
.login-card::after {
  content: "";
  position: absolute;
  inset: 8px -8px -8px 8px;
  border: 1px solid var(--ink);
  z-index: -1;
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
  font-family: 'Fraunces', serif;
  font-size: 3rem;
  font-variation-settings: "opsz" 144, "SOFT" 90, "WONK" 1;
  letter-spacing: -0.03em;
  line-height: 1;
  color: var(--paper-warm);
}
.aside-sub {
  font-family: 'Fraunces', serif;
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
  font-family: 'Fraunces', serif;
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
  font-family: 'Fraunces', serif;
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
  font-family: 'Fraunces', serif;
  font-style: italic;
  color: var(--ink-soft);
  font-size: 1.05rem;
  margin: 0;
}

.field-block { margin-bottom: 28px; }
.field-label {
  display: flex; align-items: baseline; gap: 10px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.7rem;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  color: var(--ink-mute);
  margin-bottom: 4px;
}
.field-no {
  color: var(--amber);
  border: 1px solid var(--amber);
  padding: 1px 5px;
  font-size: 0.62rem;
}
.reveal {
  margin-left: auto;
  font-family: 'JetBrains Mono', monospace;
  font-size: 0.66rem;
  background: none; border: none;
  color: var(--forest);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 3px;
  letter-spacing: 0.1em;
}

.error-note { border-color: var(--crimson) !important; }

.form-foot {
  display: flex; justify-content: space-between; align-items: center;
  border-top: 1px solid var(--rule); padding-top: 14px;
}
.form-link {
  font-family: 'Fraunces', serif;
  font-style: italic;
  color: var(--amber);
  text-decoration: none;
  border-bottom: 1px solid var(--amber);
  font-size: 0.98rem;
}
</style>
