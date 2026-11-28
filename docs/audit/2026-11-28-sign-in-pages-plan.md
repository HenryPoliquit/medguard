# Sign-in pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give Sign in, Create an account and a new Forgot password page a split brand panel, a reset flow, up-front password rules, a who-are-you chooser and a resend button.

**Architecture:** One `AuthLayout.vue` (panel + slot) wraps three views. Firebase web SDK calls (`sendPasswordResetEmail`, `signInWithEmailAndPassword`, `sendEmailVerification`) stay in the views, as `SignupView` already does. Rules live in `util/validation.js`.

**Tech Stack:** Vue 3, Vuetify, Firebase Auth web SDK, Vitest + @vue/test-utils.

**Spec:** `docs/audit/2026-11-28-sign-in-pages-spec.md`

## Global Constraints

- Tokens and shared classes only (`--space-*`, `--step-*`, `--radius*`, `.btn-primary`, `.field-label`, `.field-block`, `.form-link`, `.form-foot`); `style-rules.test.js` must stay green: no capitalised labels, no arrows on controls, no middle dots, every button with a hover.
- No `--sev-*` colour and no pink on anything but the primary button, selected edge/fill (`--mark`, `--mark-soft`) and `.hl` swash.
- Panel words say what MedGuard does, never what it is not.
- Errors beneath the field, `hide-details="auto"`, `validate-on="invalid-input lazy"`.
- Desktop from 960px side by side; 600–959px panel band above; under 600px one line.
- `medguard/CLAUDE.md` stays under 40,000 characters (it is at ~39,760: trim to add).

## Review Focus

- Reset for an address with no account answers exactly like a real one (`auth/user-not-found` must not leak).
- An old 6-character password still signs in (sign-in checks only non-empty).
- Email with different case equal to the password is refused on sign-up.
- Resend after a failed sign-in (changed password, too many requests) shows a plain message, keeps the page.
- `?email=` on `/forgot-password` with junk pre-fills but is still validated before sending.

---

### Task 1: Password rules

**Files:** Modify `medguard/src/util/validation.js`; Test `medguard/src/util/validation.test.js` (create); Modify `medguard/src/views/FormErrors.test.js:188`

**Produces:** `validatePassword(v)` → `'Enter your password.'` if empty, else `true`. `validateNewPassword(v, email)` → `'Create a password.'` if empty; `'Use at least 8 characters.'` if `< 8`; `'Use something other than your email address.'` if equal to email ignoring case and surrounding spaces; else `true`. `passwordChecks(v, email)` → `[{ text: 'At least 8 characters', met }, { text: 'Not your email address', met }]` (second `met` false while empty).

- [ ] Tests: the three messages, case-insensitive email match, `validatePassword('abcdef')` is true, `passwordChecks('', '')` both unmet. FormErrors line 188 expects `'Use at least 8 characters.'`.
- [ ] Run `npx vitest run src/util/validation.test.js` → fail; implement; → pass. Commit.

### Task 2: AuthLayout

**Files:** Create `medguard/src/components/AuthLayout.vue`, `AuthLayout.test.js`

**Produces:** props `headline: String`, `mark: String` (the words inside the headline that take the swash; rendered as before/`<span class="hl">`/after by splitting on the first occurrence), `points: Array<{ lead: String, text: String }>`; default slot = form column. Source line fixed: "Severities from DDInter 2.0. Names from RxNorm and the Philippine FDA." Root `.auth-layout` grid; panel `.auth-panel` (`--brand` background, white text, swash colour `--mark` at partial opacity so ink-free text still holds AA); under 600px the panel shows only the headline.

- [ ] Test: headline rendered with `.hl` wrapping `mark`; points listed with lead bold; slot content rendered; source line present. Run → fail; implement; → pass. Commit.

### Task 3: Sign in

**Files:** Modify `medguard/src/views/LoginView.vue`, `LoginView.test.js`

**Consumes:** `AuthLayout`, `validatePassword`.

- [ ] Tests: "Forgot password?" link sits in the password label row and its `href` is `/forgot-password?email=<typed, encoded>` (plain `/forgot-password` when empty); email field has `autocomplete="username"`; `AuthLayout` present; existing tests updated (`page-narrow` assertion becomes `auth-layout`). Panel: headline "Every interaction looked up in published data.", mark "looked up", points: "Doctors, nurses and pharmacists" / "check a whole prescription at once."; "Everyone else" / "keeps a list of their own medicines and sees how they interact." Description: "Sign in to carry on where you left off."
- [ ] Run → fail; implement; full `npm run test` → pass. Commit.

### Task 4: Forgot password

**Files:** Create `medguard/src/views/ForgotPasswordView.vue`, `ForgotPasswordView.test.js`; Modify `medguard/src/router/index.js` (route `/forgot-password`, name `forgot-password`, lazy, `meta: { requiresGuest: true, section: '/login', back: { to: '/login', label: 'Sign in' }, title: \`Reset your password · ${site.name}\` }`)

**Consumes:** `AuthLayout`, `validateEmail`, `auth` from `@/util/firebase`, `sendPasswordResetEmail` from `firebase/auth`.

- Title "Reset your password", description "Enter the email address you sign in with. We'll send a link to choose a new password." Button "Send the link". After sending: "If an account exists for <email>, a link to reset its password is on its way. It can take a few minutes; check spam too." plus "Back to sign in" link and a "Send it again" quiet button.
- Errors: `auth/user-not-found` and success → the sent state; `auth/invalid-email` → under the field "That does not look like an email address."; `auth/too-many-requests` → strip "Too many requests. Wait a few minutes, then try again."; `auth/network-request-failed` → strip "MedGuard could not reach the sign-in service. Check your connection."; other → "The link could not be sent. Try again."
- [ ] Tests: pre-fills from `?email=`; success and `user-not-found` render identical text; invalid email sends nothing; too-many shows the strip and stays on the form. Run → fail; implement; → pass. Commit.

### Task 5: Create an account

**Files:** Modify `medguard/src/views/SignupView.vue`, `SignupView.test.js`

**Consumes:** `AuthLayout`, `validateNewPassword`, `passwordChecks`, `signInWithEmailAndPassword`.

- Chooser above the form: two `button.auth-choice` with `aria-pressed`, "Doctor, nurse or pharmacist" / "Email and password, then apply with your PRC licence from your Account page.", "Patient or carer" / "A list of your own medicines. Google works too." Neither picked. `GoogleSignIn` renders only when Patient is picked. The form always shows. Professional picked adds a line under the button: "Professional access is applied for from Account once you have confirmed your email."
- Password label "Create a password"; `ul.password-rules` from `passwordChecks`, each `li` with `aria-live` off and a tick icon (`mdiCheckCircle` met, `mdiCircleOutline` unmet), not colour alone.
- Terms line under the button replacing nothing: "By creating an account you agree to the [Terms] and the [privacy notice]." The consent note stays.
- Sent state: "Send it again" `.btn-secondary`: `signInWithEmailAndPassword` → `sendEmailVerification` → `signOut`; then "Sent again." Failures: too-many → "Too many requests. Wait a few minutes, then try again."; other → "The email could not be sent again. Try signing in instead."
- Panel: headline "Start with an account.", mark "an account", points "Free" / "and you can delete it and everything in it from your Account page."; "Your own data only" / "We store your email and the medicines you add. Nothing about your patients."
- [ ] Tests: Google absent until Patient pressed; rules tick as typed; Terms/Privacy links; resend calls sign-in, verify, sign-out in order; resend failure message. Run → fail; implement; → pass. Commit.

### Task 6: Docs, browser check, deploy

- [ ] `medguard/CLAUDE.md`: add `/forgot-password` to routes and `AuthLayout` to shared components, trimming elsewhere to stay under 40,000 (check `wc -c`).
- [ ] `npm run test`, `npm run lint`, `npm run build` all pass.
- [ ] Browser (dev server against live Firebase) at 320, 390, 768, 1440px: Sign in, Create an account (both choices), Forgot password, sent states. No console errors.
- [ ] Commit, push `feature/sign-in-pages` (branched from `feature/move-to-medguard-516004`, since develop still names the old project), open a PR stacked on #137, `firebase deploy --only hosting --project medguard-516004`.
