# Professional access Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Doctors, nurses and pharmacists apply with their PRC licence and profession, and the owner approves, rejects or revokes them on an `/admin` page only their account can open.

**Architecture:** The professional tier keeps its internal name `pharmacist`. The `pharmacists` row gains a profession, a `rejected` status and a record of who decided. A new `authenticateAdmin` decorator admits only the Firebase UIDs in `ADMIN_UIDS`, signed in with a verified email and a password. Admin routes in `src/routes/admin.js` decide applications. The website gains an `/admin` view and neutral wording.

**Tech Stack:** Fastify 5 + node-postgres, node:test; Vue 3 + Vuetify + Pinia, vitest.

**Spec:** `docs/audit/2026-10-27-professional-access-spec.md` (approved 2026-10-27).

## Global Constraints

- Professions: `doctor`, `nurse`, `pharmacist`, exactly these.
- The admin: `ADMIN_UIDS` (comma-separated Firebase UIDs); empty or unset means nobody, never everyone; plus `firebase.sign_in_provider === 'password'` and `email_verified === true`.
- No route, page or row can make anyone an admin.
- The owner's decision wins over an allowlisted domain.
- `pharmacist_domains` stays read-only to the API's database login; its test stays as it is.
- Domains are shown read-only on the page.
- No email. No automated PRC lookup.
- Words people see: "healthcare professional". Internal names stay `pharmacist`.
- The disclaimer is "The healthcare professional remains responsible for every decision."; the footer is "A drug-interaction reference for healthcare professionals".
- Each task ends green: `cd medguard-api && npm test`; `cd medguard && npm run test && npm run lint`.

## Review Focus

1. `ADMIN_UIDS` written with spaces, a trailing comma or an empty entry is parsed to the listed UIDs only, and never admits an empty UID. Test in Task 1.
2. A pending, undecided applicant whose verified email is on an allowlisted domain is still approved by the domain. Only a decided (`rejected`) row blocks it. Test in Task 2.
3. An approval followed at once by a revoke leaves the last decision, its time and its decider. Test in Task 3.
4. A decision on an account deleted in the meantime answers 404 and changes nothing. Test in Task 3.
5. A rejection reason over 200 characters is refused with 400, and a reason holding markup shows as text. Tests in Tasks 3 and 4.

---

### Task 1: Who the admin is

**Files:** Modify `medguard-api/src/config/index.js`, `src/plugins/auth.js` and `src/routes/auth.js`. Test: `medguard-api/test/auth.test.js` (or `api.test.js`, where the decorators are tested today).

**Interfaces:**
- Produces: `config.admin.uids: Set<string>`, parsed from `ADMIN_UIDS` (split on commas, trimmed, empty entries dropped).
- Produces: `fastify.authenticateAdmin` (preHandler). It runs `authenticate`, then answers 403 `{ success: false, error: 'This page is for the site administrator.' }` unless the UID is in the set, the provider is `password` and the email is verified.
- Produces: `GET /api/auth/me` adds `user.isAdmin: boolean`.

- [ ] **Step 1: Failing tests:**
  - `'NOBODY IS AN ADMIN UNLESS LISTED, AND AN EMPTY LIST ADMITS NO ONE'`: with `ADMIN_UIDS` unset, `''` or `' , '`, a password-verified token gets 403 from a test route behind `authenticateAdmin`.
  - A listed UID with provider `password` and a verified email gets 200.
  - The same UID with `google.com`, or with `email_verified: false`, gets 403.
  - An approved pharmacist who isn't listed gets 403.
  - `ADMIN_UIDS=' uidA, ,uidB,'` admits `uidA` and `uidB` only.
  - `/api/auth/me` says `isAdmin` true or false accordingly.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.** The config reads the variable once at start. The decorator follows `authenticatePharmacist`.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "authenticateAdmin: only the listed, password, verified accounts"`

### Task 2: The application, and decisions that outrank domains

**Files:** Modify `medguard-api/db/schema.sql`, `src/services/users.js` (`roleFor`, `getOrProvisionUser`, `applyForPharmacist`, `getPharmacistApplication`) and `src/routes/me.js` (the application route's schema). Test: `test/integration-accounts.test.js`.

**Interfaces:**
- **Schema.** On `pharmacists`, add:
  - `profession VARCHAR(20)`, NULL for domain-approved rows, with CHECK `profession IS NULL OR profession IN ('doctor','nurse','pharmacist')`;
  - `decided_by VARCHAR(128)`, the deciding admin's Firebase UID;
  - `decided_at TIMESTAMPTZ`;
  - `decision_reason VARCHAR(200)`.

  Restate `pharmacists_status_chk` as `status IN ('pending','approved','rejected')`. Backfill `profession = 'pharmacist'` where `licence_no IS NOT NULL`.
- **`POST /api/me/pharmacist-application`** requires `profession` (enum above) along with `fullName` and `licenceNo`. `applyForPharmacist(pg, userId, { fullName, licenceNo, institution, profession })` sets a `rejected` row back to `pending` and clears its reason and decision; an `approved` row is still left alone.
- **`getPharmacistApplication`** also returns `profession` and `decision_reason`.
- **`roleFor`:** an `approved` row grants the tier. A `rejected` row means patient, read **before** the domain check. The domain grants the tier only when there is no decided row.
- **`getOrProvisionUser`:** a domain match never changes a `rejected` row.

- [ ] **Step 1: Failing tests:**
  - `'A REVOKED PROFESSIONAL STAYS OUT, EVEN ON AN ALLOWLISTED DOMAIN'`: on a test domain, a row set to `rejected` stays `patient` across two provisioning calls, and the row stays `rejected`.
  - An undecided pending applicant on the domain becomes `pharmacist` (Review Focus 2).
  - An application without `profession`, or with `'dentist'`, is a 400 through the route (`me.test.js`).
  - A rejected applicant who re-applies is `pending`, with no reason.
  - `getPharmacistApplication` returns `profession` and `decision_reason`.
  - The existing capital-letter tier tests still pass unchanged.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm run db:schema && npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Applications carry a profession; the owner's decision outranks a domain"`

### Task 3: Deciding, from the API

**Files:** Create `medguard-api/src/services/admin.js` and `src/routes/admin.js`. Register the routes in `src/app.js` and `test/helper.js`. Modify `db/approve-pharmacist.js` (`--revoke` sets `rejected`) and `src/routes/auth.js` (the pending count). Test: `test/integration-accounts.test.js`, `test/api.test.js`.

**Interfaces:**
- `listApplications(pg): Promise<{ pending: Row[], approved: Row[], rejected: Row[], counts: { pending: number } }>`, where `Row = { user_id, email, full_name, licence_no, profession, institution, status, created_at, decided_by, decided_at, decision_reason }`. Pending rows are oldest first; the others are newest decision first.
- `decide(pg, { userId, decision: 'approve' | 'reject' | 'revoke', reason: string | null, adminUid }): Promise<Row | null>`:
  - `approve` sets `approved`;
  - `reject` and `revoke` set `rejected` with the reason;
  - every decision sets `decided_by` and `decided_at`;
  - a missing row returns null.
- `listDomains(pg): Promise<{ domain, institution, note, created_at }[]>`.
- Routes, all behind `authenticateAdmin`, with response schemas:
  - `GET /api/admin/applications` → `{ success, data: { pending, approved, rejected, counts } }`;
  - `POST /api/admin/applications/:userId/approve`;
  - `POST /api/admin/applications/:userId/reject` and `/revoke`, body `{ reason?: string (maxLength 200) }` → `{ success, data: Row }`, or 404 `{ success: false, error: 'Application not found' }`;
  - `GET /api/admin/domains`.
- `GET /api/auth/me` adds `user.pendingApplications: number` for an admin only.

- [ ] **Step 1: Failing tests:**
  - Approving a pending applicant makes their next `getOrProvisionUser` a `pharmacist`.
  - A reject with reason `'Licence number not on the PRC register'` leaves them a patient, and `getPharmacistApplication` returns that reason.
  - A revoke of an approved professional makes them a patient.
  - Approve then revoke leaves `rejected`, with the later `decided_at` and the deciding UID (Review Focus 3).
  - A decision on a deleted account's user id is a 404, and nothing changes (Review Focus 4).
  - `counts.pending` matches the pending list.
  - Through the routes with mocks: a non-admin gets 403 on each admin route; a 201-character reason gets 400 (Review Focus 5); the response strips any field outside `Row`.
  - `approve-pharmacist.js --revoke` sets `rejected`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Admin routes: decide applications, list them and the domains"`

### Task 4: The admin page

**Files:** Create `medguard/src/views/AdminView.vue` and `AdminView.test.js`. Modify `src/router/index.js` (`/admin`, lazy, `meta.requiresAdmin`; the guard sends a non-admin to `/`), `src/stores/store.js` (`isAdmin`, `pendingApplications` from `/api/auth/me`), `src/config/site.js` (nav `{ label: 'Admin', to: '/admin', admin: true }`), `src/components/NavBar.vue` (shows `admin: true` links only to the admin, with the pending count) and `src/config/site.test.js`.

**Interfaces:**
- Consumes: Task 3's routes.
- PRC lookup link: `https://verification.prc.gov.ph/`, opened with `target="_blank" rel="noopener"`.

- [ ] **Step 1: Failing tests (AdminView, with mocked api):**
  - Each pending row shows the name as on the licence, profession, licence number and email.
  - Approve posts to `/api/admin/applications/<id>/approve`, and the row moves to Approved.
  - Reject sends the typed reason.
  - A reason `<b>x</b>` renders as text (Review Focus 5).
  - The count reads "2 waiting".
  - Domains show with no add or remove control.
  - No text matches `/pharmacist/i` in the page's own headings.
- [ ] **Step 2: Failing test (site.test):** the Admin nav entry has `admin: true` and no `role`.
- [ ] **Step 3: Run** → FAIL. **Step 4: Implement.** **Step 5: Run** `npm run test && npm run lint && npm run build` → PASS.
- [ ] **Step 6: Commit** — `git commit -m "The admin page: pending, approved and the domains"`

### Task 5: Words, and the applicant's form

**Files:** Modify `medguard/src/views/LoginView.vue`, `SignupView.vue`, `DashboardView.vue` (profession select, "Name as on your PRC licence", the rejected state with its reason), `src/stores/store.js` (`applyForPharmacist` sends `profession`), `src/config/site.js` (`DISCLAIMER`, `site.tagline`), `src/components/AppFooter.vue`, `src/views/PrivacyView.vue`, and `medguard-api/src/plugins/auth.js` (the 403 text "This endpoint is for verified healthcare professional accounts."). Tests: `LoginView.test.js`, a new `DashboardView.test.js`, `site.test.js`.

- [ ] **Step 1: Failing tests:**
  - The sign-in page's text has no `/pharmacist/i`.
  - The sign-up page says "Doctors, nurses and pharmacists: create an account, then apply with your PRC licence."
  - The dashboard application posts `{ profession: 'nurse', ... }` and offers only the three professions.
  - A rejected application shows "not approved" and its reason.
  - `DISCLAIMER` ends with "The healthcare professional remains responsible for every decision."
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Home and About keep their pharmacist voice (spec §9). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Healthcare professionals: neutral sign-in, the profession on the application"`

### Task 6: Record and rollout

- [ ] **Step 1:** CLAUDE.md updates:
  - Architecture §4: three professions, the admin, decisions over domains, revoke = rejected.
  - Commands: `approve-pharmacist.js` is the fallback.
  - Deployed state: `ADMIN_UIDS`.

  Also add a report-notes entry, "Professional access and the admin page".
- [ ] **Step 2:** PR into `develop`, CI, merge, and a fresh whole-branch review before the release.
- [ ] **Step 3:** Ask the owner for:
  - their account's email, to read its Firebase UID;
  - the release merge into `main`.

  Then:
  - run `db:schema` on Cloud SQL through the guarded script (no rebuild);
  - set `ADMIN_UIDS` on the API's Cloud Run service;
  - deploy the API, then the website.

  The owner runs the production steps where the permission guard blocks them.
