# Sign in, Create an account and Forgot password (2026-11-28)

Owner-approved design for the demo. The pages looked too plain and lacked the basics: no password
reset, password rules shown only after a mistake, no way to resend the confirmation email.

## Intent

Make the three account pages look finished and do what good sign-in pages do, keeping MedGuard's
identity (pink primary button, Atkinson type, quiet edges, errors beneath the field, no severity
colour). Research: web.dev sign-in and sign-up best practices, GOV.UK Create accounts and
Passwords patterns, Baymard password requirements and show-password, NIST SP 800-63B Rev 4.

## Approaches

- **A, card on the page:** today's column on a white card. Smallest, still quiet.
- **B, split panel (chosen for every page):** a brand-blue panel says what each account gets and
  where the data comes from, highlighter on its headline; the form beside it.
- **C, who-are-you chooser (chosen for Create an account):** two choices before the form, so a
  professional is not led into a Google account that can never hold professional access.

## Design

- `components/AuthLayout.vue` holds the panel and a slot for the form; Sign in, Create an account
  and Forgot password use it, each passing its own panel words. From 960px side by side; 600 to
  959px the panel is a band above the form; under 600px one line, so the phone layout keeps its
  shape. Panel words state what MedGuard does, never what it is not.
- `/forgot-password` (`views/ForgotPasswordView.vue`), linked as "Forgot password?" beside the
  password label on Sign in, carrying the typed email in `?email=`. It calls Firebase
  `sendPasswordResetEmail` and answers the same words whether or not the address has an account;
  only an invalid address, too many requests or no network read differently. The link opens
  Firebase's hosted reset page (a MedGuard-styled one needs a console action URL; later).
- Create an account opens with two `aria-pressed` choices, neither picked: "Doctor, nurse or
  pharmacist" (email form, a line that access is applied for from Account with a PRC licence,
  no Google) and "Patient or carer" (email form and Google). The choice stores nothing; a new
  account is a patient either way.
- Sign-up's field is "Create a password" with its rules listed beneath and ticked live: at least
  8 characters, not the email address. Sign in only requires a non-empty password, so existing
  6-character passwords still work. The rule is the website's; Firebase still accepts 6.
- Check your inbox gets "Send it again": signs in with the details still in the tab, sends the
  verification, signs out. Nothing leaves the browser that sign-up did not already send.
- Sign in's email field is `autocomplete="username"`. A Terms and Privacy line sits under Create
  account.

## Not doing

Passkeys, a custom reset page, a strength meter (a dependency, and NIST asks for length).

## Checks

Unit tests for the same-answer reset, the chooser hiding Google, the live rules, and resend;
`npm run test`, `lint`, `build`; a browser look at 320, 390, 768 and 1440px; deploy to
`medguard-516004`.
