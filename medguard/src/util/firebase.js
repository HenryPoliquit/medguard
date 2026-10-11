import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'

// Firebase Auth client. Points at the real project in every mode — the Auth emulator
// is no longer used, so there is no dev/prod divergence in how a token is verified.
// None of these values are secret; Firebase web config ships inside the bundle by
// design, and access is enforced by Firebase Auth plus the API's token verification.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)

// Google sign-in. `prompt: select_account` so a shared demo machine doesn't silently
// reuse whichever account the browser signed in with last.
export const googleProvider = new GoogleAuthProvider()
googleProvider.setCustomParameters({ prompt: 'select_account' })

// Firebase surfaces a closed or superseded popup as an error. Closing it is a choice,
// not a failure, so callers show nothing for these codes.
export const POPUP_CANCELLED = new Set([
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request',
  'auth/user-cancelled',
])
