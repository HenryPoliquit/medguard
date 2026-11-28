<template>
  <!-- Owner, 2026-11-07: on Sign in and Create an account. It left both on 2026-10-26, when the
       provider was off and a Google-branded button that could not work got the page flagged as
       phishing by Safe Browsing; the provider is on now (docs/audit/deployments.md). -->
  <div class="google-sign-in">
    <div class="alt-divider">or</div>
    <!-- Google's branding guidelines (developers.google.com/identity/branding-guidelines, read
         2026-11-07): the full-colour G on white, a 1px #747775 edge, #1F1F1F text in Google Sans
         Medium, 12px before the G. The size and gaps come from the site's own steps, which the
         guidelines allow as long as the G keeps its shape. -->
    <button type="button" class="gsi-button" :disabled="loading" :aria-busy="loading" @click="signIn">
      <svg class="gsi-logo" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
        <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
        <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
        <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
      </svg>
      <span>Continue with Google</span>
    </button>
    <p class="google-note">A Google account gets a medicine list. Professional access needs an email and password.</p>
    <v-alert v-if="errorMessage" type="error" variant="outlined" density="compact" class="error-note">
      {{ errorMessage }}
    </v-alert>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/store'
import { POPUP_CANCELLED } from '@/util/firebase'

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
    void router.push('/dashboard')
  } catch (error) {
    if (POPUP_CANCELLED.has(error.code)) return
    errorMessage.value = GOOGLE_ERRORS[error.code] || 'Google sign-in did not work. Try again.'
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.alt-divider { display: flex; align-items: center; gap: var(--space-3); margin: var(--space-5) 0 var(--space-4); font-size: var(--step-small); color: var(--ink-muted); }
.alt-divider::before, .alt-divider::after { content: ''; flex: 1; border-top: 1px solid var(--rule); }
.gsi-button {
  display: flex; align-items: center; justify-content: center; gap: var(--space-3);
  width: 100%; min-height: var(--control-height); padding: 0 var(--space-3);
  background-color: #fff; border: 1px solid #747775; border-radius: var(--radius); color: #1f1f1f;
  font-family: 'Google Sans', Roboto, Arial, sans-serif; font-size: var(--step-small); font-weight: 500; letter-spacing: 0.25px;
  cursor: pointer; transition: background-color 0.2s, box-shadow 0.2s;
}
.gsi-logo { width: 20px; height: 20px; flex: none; }
@media (hover: hover) {
  .gsi-button:hover:not(:disabled) {
    background-color: color-mix(in srgb, #303030 8%, #fff);
    box-shadow: 0 1px 2px 0 rgba(60, 64, 67, 0.3), 0 1px 3px 1px rgba(60, 64, 67, 0.15);
  }
}
.gsi-button:disabled { cursor: progress; opacity: 0.6; }
.google-note { margin: var(--space-2) 0 0; font-size: var(--step-caption); line-height: 1.6; color: var(--ink-muted); }
.error-note { margin: var(--space-3) 0 0; border-color: var(--error) !important; }
</style>
