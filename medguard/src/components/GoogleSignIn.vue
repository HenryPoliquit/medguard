<template>
  <!-- Owner, 2026-11-07: on Sign in and Create an account. It left both on 2026-10-26, when the
       provider was off and a Google-branded button that could not work got the page flagged as
       phishing by Safe Browsing; the provider is on now (docs/audit/deployments.md). -->
  <div class="google-sign-in">
    <div class="alt-divider">or</div>

    <v-btn type="button" block class="btn-secondary" :loading="loading" @click="signIn">
      <v-icon :icon="mdiGoogle" size="20" aria-hidden="true" />
      Continue with Google
    </v-btn>

    <p class="google-note">A Google account gets a medicine list. Professional access needs an email and password.</p>

    <v-alert
      v-if="errorMessage"
      type="error"
      variant="outlined"
      density="compact"
      class="error-note"
    >
      {{ errorMessage }}
    </v-alert>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { mdiGoogle } from '@mdi/js'
import { useAuthStore } from '@/stores/store'
import { POPUP_CANCELLED } from '@/util/firebase'

// Firebase's own messages ("Firebase: Error (auth/popup-blocked).") are not for readers.
const GOOGLE_ERRORS = {
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.',
  'auth/account-exists-with-different-credential': 'That email already has an account with a password. Sign in with your password instead.',
  'auth/network-request-failed': 'MedGuard could not reach the sign-in service. Check your connection.',
  'auth/operation-not-allowed': 'Google sign-in is switched off just now. Use your email and password.',
  'auth/unauthorized-domain': 'Google sign-in does not work on this address. Use your email and password.',
}

const loading = ref(false)
const errorMessage = ref('')
const router = useRouter()
const authStore = useAuthStore()

// A Google account can never hold professional access (roleFor), so it always opens My list.
const signIn = async () => {
  errorMessage.value = ''
  loading.value = true
  try {
    await authStore.loginWithGoogle()
    router.push('/dashboard')
  } catch (error) {
    if (POPUP_CANCELLED.has(error.code)) return
    errorMessage.value = GOOGLE_ERRORS[error.code] || 'Google sign-in did not work. Try again.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.alt-divider {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin: var(--space-5) 0 var(--space-4);
  font-size: var(--step-small);
  color: var(--ink-muted);
}
.alt-divider::before,
.alt-divider::after { content: ''; flex: 1; border-top: 1px solid var(--rule); }
.google-note { margin: var(--space-2) 0 0; font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.error-note { margin: var(--space-3) 0 0; border-color: var(--error) !important; }
</style>
