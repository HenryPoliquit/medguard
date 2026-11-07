# Email Domains From the Website: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. This project uses no subagents unless the owner asks. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the administrator add, edit, publish, unpublish and delete work-email domains on `/admin/domains`, each live change behind a dialog. The database still refuses public mail and malformed domains.

**Architecture:**
- `medguard.pharmacist_domains` gains a state (draft, published, unpublished) and who last changed it. Two CHECKs keep public mail and malformed names out. The API's login may now write the table.
- The role rule reads only published domains. It marks each approval it grants with the domain (`pharmacists.via_domain`), so Unpublish can take back exactly those approvals in one transaction.
- New admin routes carry the five actions. `AdminDomainsView.vue` becomes the grouped page with its dialogs.

**Tech Stack:** Postgres (CHECK, `FOR SHARE`), Fastify 5 with node:test, Vue 3 and Vuetify 3 (`v-dialog`), Vitest. No new dependency.

**Spec:** `docs/audit/2026-11-06-email-domains-spec.md` (approved by the owner on 2026-11-06). Read it with this plan.

## Global Constraints

- Local Postgres hosts 18 databases: only ever touch `medguard`. Read `medguard-api/db/CLAUDE.md` before any `db:*` script, and `docs/audit/deployments.md` before any Cloud SQL or deploy step. gcloud needs `--project medguard-501507`. API deploys never use `--set-env-vars`.
- The API's login keeps no write on reference data. Only `pharmacist_domains` moves from read-only to read-write.
- Edit is `PUT`, not the spec's `PATCH`, because the API's CORS allows `GET, POST, PUT, DELETE` (`medguard-api/src/app.js:46`) and `util/api.js` says not to reach for PATCH. Publish and unpublish are `POST`, and delete is `DELETE`.
- Website rules (`style-rules.test.js`):
  - `--step-*` sizes, `--space-*` spacing and radius tokens.
  - No uppercase, no `→`, and no `·` in a `.vue` file.
  - Every button class needs a hover rule, and hover is gated.
  - No `--sev-*` colour, and state is never shown by colour alone.
- Before pushing:
  - run the website tests with `VITE_FIREBASE_API_KEY=` set empty;
  - run `npm run openapi` in `medguard-api/` for the new routes;
  - keep every `CLAUDE.md` under 40,000 characters.
- Branch `feature/email-domains` from `develop`. Local commits are allowed. A push or PR needs the owner's word, and the owner merges.
- No `Co-Authored-By` line and no "Generated with" line. `git add` named paths only: nine untracked `.jpg` files sit in the repo root.
- The shell is PowerShell 5.1, so no `&&`. API commands run from `medguard-api/` and website commands from `medguard/`. Integration tests need the local `medguard` database with `npm run db:schema` applied.
- The demo account's password stays out of every tool call. Use the scratchpad script from the memory `demo-account-testing`.

## Review Focus

1. **A domain typed loosely:** `" PGH.gov.ph "` or `"@pgh.gov.ph"`. It is stored as `pgh.gov.ph`, and that form is what the format, public-mail and duplicate checks see. Pinned in Task 3.
2. **A duplicate that differs only in case**, on Add or on Edit (renaming a draft to a domain already listed). It answers 409 with "This domain is already on the list." beneath the field. Pinned in Task 3.
3. **An account whose email's domain is in capitals** (`Ana@PGH.gov.ph`). It is counted on the page and in the dialogs, gets the domain's access, and is taken back on unpublish, all through one lower-cased comparison. Pinned in Tasks 2 and 3.
4. **A stale action from a second tab:** publishing what is already published, or deleting what is gone. The API answers 409 or 404 with words, and the page shows them in the dialog and reads the list again. Pinned in Tasks 3 and 4.
5. **An edit that turns a draft into a public mail domain** (`gmail.com`). It is refused as Add refuses it, in words from the API and by the database if the API were bypassed. Pinned in Tasks 1 and 3.

---

### Before Task 1: commit the approved spec and this plan

- [ ] From the repo root: `git add docs/audit/2026-11-06-email-domains-spec.md docs/audit/2026-11-06-email-domains-plan.md`, then `git commit -m "Plan email domains from the website"`.

### Task 1: The database: states, the lower wall, the mark, the seed

**Files:**
- Create: `medguard-api/src/config/domains.js`, `medguard-api/test/domains.test.js`
- Modify: `medguard-api/db/schema.sql` (the `pharmacists` block, the `pharmacist_domains` block and its seed, lines 466-532)
- Modify: `medguard-api/db/grants.sql` (lines 27-50)
- Modify: `medguard-api/test/integration-accounts.test.js` (lines 612-624, and the domain INSERTs at 110, 130, 147, 217, 618, 712 and 883)

**Interfaces:**
- Produces, in `src/config/domains.js`:
  - `PUBLIC_MAIL_DOMAINS: string[]`, the spec's 19, in its order.
  - `DOMAIN_SHAPE: RegExp`, `/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/`.
  - `normaliseDomain(raw: string): string`: trims it, lower-cases it, and drops one leading `@`.
  - `domainProblem(domain: string): null | 'shape' | 'public'`.
  - `DOMAIN_WORDS = { shape: 'Enter a domain such as hospital.ph: letters, digits and hyphens, with a dot.', public: 'This is a public mail domain, so it can never give access.', duplicate: 'This domain is already on the list.' }`.
- Produces in the database:
  - On `pharmacist_domains`: `status` (`draft | published | unpublished`, default `draft`), `changed_by`, `changed_at`.
  - Constraints `pharmacist_domains_status_chk`, `pharmacist_domains_shape_chk` and `pharmacist_domains_public_mail_chk`.
  - On `pharmacists`: `via_domain VARCHAR(253)`.
  - `medguard_app` gets `SELECT, INSERT, UPDATE, DELETE` on `pharmacist_domains`.

- [ ] **Step 1: Write the failing unit tests (`test/domains.test.js`)**

```js
test('a loosely typed domain is stored in one form', () => {
  assert.equal(normaliseDomain('  PGH.gov.ph '), 'pgh.gov.ph')
  assert.equal(normaliseDomain('@pgh.gov.ph'), 'pgh.gov.ph')
})
test('a domain is refused for its shape or for being public mail, and nothing else', () => {
  for (const d of ['pgh.gov.ph', 'medguard.demo', 'a-b.c.ph']) assert.equal(domainProblem(d), null, d)
  for (const d of ['localhost', 'pgh..ph', '-x.ph', 'x-.ph', 'pgh.gov.ph.', 'a@b.ph', 'pgh gov.ph']) assert.equal(domainProblem(d), 'shape', d)
  for (const d of ['gmail.com', 'yahoo.com.ph', 'proton.me']) assert.equal(domainProblem(d), 'public', d)
})
test("the database refuses the same public mail domains as the API", () => {
  // the schema's list, read from schema.sql between "pharmacist_domains_public_mail_chk CHECK (domain NOT IN (" and "))"
  assert.deepEqual(listFromSchema, PUBLIC_MAIL_DOMAINS)
})
```

- [ ] **Step 2: Replace and add the integration tests that pin the wall**

- **Rename** the test at line 612 to "THE API LOGIN CANNOT WRITE REFERENCE DATA OR LIST A PUBLIC MAIL DOMAIN". With separate logins it must:
  - still reject the two reference writes with `/permission denied/`;
  - reject an `INSERT INTO medguard.pharmacist_domains (domain) VALUES ('gmail.com')` and a malformed `'not a domain'` with `/pharmacist_domains_(public_mail|shape)_chk/`;
  - accept and then delete an insert of `ITEST_DOMAIN`.
- **Add "a new domain starts as a draft":** an insert with no `status` reads back `'draft'`.
- **Add "the seed adds the demo domain only to an empty table":**
  - Assert the seed SQL text in `schema.sql` contains `WHERE NOT EXISTS (SELECT 1 FROM medguard.pharmacist_domains)`.
  - Assert `status = 'published'` for `medguard.demo` in the local database.
- **Every existing INSERT that expects a domain to grant access** (lines 110, 130, 147, 217, 618, 712, 883) gains `status = 'published'`. Their meaning is unchanged: a listed domain was live until today.

- [ ] **Step 3: Run them and see them fail**

Run: `node --test test/domains.test.js test/integration-accounts.test.js`
Expected: FAIL. `domains.js` is missing, the inserts with `status` fail on the missing column, and the wall test still sees `permission denied`.

- [ ] **Step 4: Write `src/config/domains.js`, then change `schema.sql` and `grants.sql`, then run `npm run db:schema` (local `medguard` only)**

In `schema.sql`, after the `pharmacist_domains` CREATE and before its seed. Every statement re-runs safely, as the file's others do:

```sql
-- Managed from the admin page since 2026-11-06 (docs/audit/2026-11-06-email-domains-spec.md). Rows that
-- were live before then become published, so no one's access changes; a new row starts as a draft.
ALTER TABLE IF EXISTS medguard.pharmacist_domains ADD COLUMN IF NOT EXISTS status VARCHAR(12) NOT NULL DEFAULT 'published';
ALTER TABLE medguard.pharmacist_domains ALTER COLUMN status SET DEFAULT 'draft';
ALTER TABLE IF EXISTS medguard.pharmacist_domains ADD COLUMN IF NOT EXISTS changed_by VARCHAR(128);
ALTER TABLE IF EXISTS medguard.pharmacist_domains ADD COLUMN IF NOT EXISTS changed_at TIMESTAMPTZ;
-- then DROP CONSTRAINT IF EXISTS / ADD CONSTRAINT for the three checks: status IN (...);
-- domain ~ '<DOMAIN_SHAPE's source>'; domain NOT IN (<PUBLIC_MAIL_DOMAINS, one per line>)
```

- **The seed** becomes `INSERT ... SELECT 'medguard.demo', 'MedGuard demo', '<note>', 'published' WHERE NOT EXISTS (SELECT 1 FROM medguard.pharmacist_domains)`. Change its comment to say a raw INSERT now makes a draft, and how to publish one by hand.
- **`pharmacists` gains** `ADD COLUMN IF NOT EXISTS via_domain VARCHAR(253)`, with a comment: the published domain that approved this row, NULL for a human decision.
- **After the `pharmacist_domains` block**, the one-off mark is idempotent: `UPDATE medguard.pharmacists ph SET via_domain = <lower last part of u.email> FROM medguard.app_users u WHERE u.user_id = ph.user_id AND ph.via_domain IS NULL AND ph.status = 'approved' AND ph.decided_at IS NULL AND ph.licence_no IS NULL AND <that domain> IN (SELECT domain FROM medguard.pharmacist_domains)`. An approval with a licence and no date stays unmarked: it may be a human one from before 2026-10-27.
- **In `grants.sql`:**
  - Take `pharmacist_domains` out of the reference REVOKE and GRANT lists.
  - Add its own `REVOKE ALL ... ; GRANT SELECT, INSERT, UPDATE, DELETE ...`.
  - Change the comment above it: the wall now lives in the two CHECKs and the admin routes.

- [ ] **Step 5: Run them and see them pass**

Run: `node --test test/domains.test.js test/integration-accounts.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```
git add medguard-api/src/config/domains.js medguard-api/test/domains.test.js medguard-api/db/schema.sql medguard-api/db/grants.sql medguard-api/test/integration-accounts.test.js
git commit -m "Let the API write work-email domains, behind a lower wall in the database"
```

### Task 2: The role rule reads only published domains, and marks what it approves

**Files:**
- Modify: `medguard-api/src/services/users.js` (`roleFor` at 54-94, `getOrProvisionUser` at 107-150)
- Modify: `medguard-api/test/integration-accounts.test.js`

**Interfaces:**
- Consumes: the `status` and `via_domain` columns (Task 1).
- Produces:
  - `roleFor(...)` returns `{ role, institution, autoApproved, viaDomain }`. `viaDomain` is the published domain on the domain path, and `null` otherwise.
  - The provisioning transaction re-checks that domain `FOR SHARE` before writing the approval.

- [ ] **Step 1: Write the failing integration tests**

- **"a draft or an unpublished domain grants nothing; a published one does":** one domain row, three statuses, the same verified account, roles `patient`, `patient`, `pharmacist`.
- **"a domain approval is marked with its domain, and keeps the mark on later sign-ins":** sign in twice. `via_domain` equals `ITEST_DOMAIN` both times.
- **"a person approved through an application is never marked":** approve through `decide()`. `via_domain` stays NULL after a sign-in on a published domain.
- **"an email whose domain is in capitals gets the domain's access and its mark":** `Disp@ITEST-PHARMACY.example`.
- **"a sign-in during an unpublish does not approve again":**
  1. Client A runs `BEGIN; UPDATE medguard.pharmacist_domains SET status = 'unpublished' WHERE domain = $1`.
  2. Start `getOrProvisionUser` for a new verified account on that domain.
  3. After 200 ms, assert it has not settled. Then A commits.
  4. The role is `patient`, and no approved row exists.
- **Edit the tests at lines ~200, 231 and 247** that approve with a bare `UPDATE status = 'approved'`, so they approve through `decide()` (builder check).

- [ ] **Step 2: Run them and see them fail**

Run: `node --test test/integration-accounts.test.js`
Expected: FAIL. A draft still grants, `via_domain` stays NULL, and the race test approves.

- [ ] **Step 3: Change `roleFor` and `getOrProvisionUser`**

- **`roleFor`'s domain query:** `WHERE domain = $1 AND status = 'published'`. It returns `viaDomain: domain`.
- **In the transaction, before the `app_users` upsert:**
  - When `viaDomain` is set, run `SELECT 1 FROM medguard.pharmacist_domains WHERE domain = $1 AND status = 'published' FOR SHARE`.
  - If no row comes back, the role is `patient`, with no institution and no `viaDomain`.
- **The pharmacists upsert writes `via_domain`:**
  - `VALUES (..., $3)` and `SET via_domain = COALESCE(EXCLUDED.via_domain, medguard.pharmacists.via_domain)`.
  - A later sign-in that reaches the "approved row wins" branch passes NULL, which must not wipe the mark.
  - The existing `WHERE ... status <> 'rejected' AND decided_at IS NULL` stays.
- **Update the comment block above `roleFor`:** "a domain in `pharmacist_domains`" becomes a published one.

- [ ] **Step 4: Run them and see them pass, then the API suite**

Run: `node --test test/integration-accounts.test.js`, then `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```
git add medguard-api/src/services/users.js medguard-api/test/integration-accounts.test.js
git commit -m "Grant access only through published domains, and mark each approval with its domain"
```

### Task 3: The domain routes and their service

**Files:**
- Modify: `medguard-api/src/services/admin.js` (`listDomains` at 70-75, plus new functions)
- Modify: `medguard-api/src/routes/admin.js` (the domains route at 101-129, plus new routes)
- Modify: `medguard-api/src/plugins/errorHandler.js:38-42` (it passes a 4xx error's `fields`)
- Modify: `medguard-api/test/api.test.js` (the 403 test at 761-774, plus new tests)
- Modify: `medguard-api/test/integration-accounts.test.js`
- Modify: `medguard-api/openapi.json`, via `npm run openapi`

**Interfaces:**
- Consumes: `normaliseDomain`, `domainProblem` and `DOMAIN_WORDS` (Task 1), and `via_domain` (Task 2).
- Produces, in `src/services/admin.js`:
  - **`listDomains(pg)`** returns `[{ id, domain, institution, note, status, changed_by, changed_at, created_at, accounts, through_domain }]`, ordered by domain.
    - `accounts` counts `app_users` whose email's last `@` part, lower-cased, is the domain.
    - `through_domain` counts `pharmacists` with `via_domain = domain AND status = 'approved' AND decided_at IS NULL`.
  - `addDomain(pg, { domain, institution, note })` returns the row, as a draft.
  - `editDomain(pg, id, { domain, institution, note })` returns the row.
  - `publishDomain(pg, id, adminUid)` returns the row.
  - `unpublishDomain(pg, id, adminUid)` returns `{ ...row, removed: number, pending: number }`.
  - `deleteDomain(pg, id)` returns `void`.
- **The errors these throw:** an `Error` with `statusCode` 400 (with `fields: { domain: words }`), 404 ("Domain not found") or 409.
  - Duplicate: "This domain is already on the list.", in `fields.domain`.
  - Edit or delete of a published domain: "Unpublish it first."
  - A state change the state does not allow: "It is already published." or "It is not published."
  - The database's CHECK codes (`23514`) and unique code (`23505`), if ever reached, map to the same 400 and 409.
- **Routes**, all with `preHandler: [fastify.authenticateAdmin]`:
  - `GET /api/admin/domains`
  - `POST /api/admin/domains`
  - `PUT /api/admin/domains/:id`
  - `POST /api/admin/domains/:id/publish`
  - `POST /api/admin/domains/:id/unpublish`
  - `DELETE /api/admin/domains/:id`
  - Bodies: `domain` (string, 1 to 260 characters before normalising), `institution` (at most 160) and `note` (at most 200).

- [ ] **Step 1: Write the failing API tests (`test/api.test.js`)**

- **Extend the 403 test** with the five new routes.
- **"adding a domain normalises it, and refuses its shape, public mail and a duplicate in words beneath the field":**
  - `' @PGH.gov.ph '` posts as `pgh.gov.ph`.
  - `gmail.com` answers 400 with `fields.domain` equal to `DOMAIN_WORDS.public`, and `'x'` with `DOMAIN_WORDS.shape`.
  - A fake `23505` from the pg mock answers 409 with `DOMAIN_WORDS.duplicate`.
- **"an edit is refused for a published domain and for public mail":** use the mock's row status.
- **"a state change the state does not allow answers 409, and a missing domain 404":** a second publish, and `DELETE` on a gone id.

- [ ] **Step 2: Write the failing integration tests (`test/integration-accounts.test.js`)**

- **"unpublish takes back only the approvals that came through that domain":**
  - On one published domain, set up four accounts:
    - (a) approved through `decide()`;
    - (b) domain-approved, with no application;
    - (c) applied with a licence, then domain-approved;
    - (d) a legacy row, `approved` with a licence, NULL `decided_at` and NULL `via_domain`.
  - After `unpublishDomain`: (a) is approved, (b) has no pharmacists row, (c) is `pending` with its licence, and (d) is approved.
  - Also `removed = 1` and `pending = 1`.
  - On the next sign-in, (b) is `patient`.
- **"publishing again approves them again":** (b) signs in after the republish and is `pharmacist`.
- **"the counts match what a dialog promises":** `accounts` and `through_domain` for the domain above, with one account's email in capitals.

- [ ] **Step 3: Run them and see them fail**

Run: `node --test test/api.test.js test/integration-accounts.test.js`
Expected: FAIL. The routes and functions don't exist yet.

- [ ] **Step 4: Write the service functions, the routes and the error handler change**

- **`unpublishDomain` is one transaction:**
  1. Lock the row (`SELECT ... FOR UPDATE`). Answer 404 if it is gone, and 409 if it is not published.
  2. Set it `unpublished`, with `changed_by` and `changed_at`.
  3. Return marked approvals that have a licence to `pending`, clearing `via_domain` (the count is `pending`).
  4. Delete the other marked approvals (the count is `removed`).
- **`publishDomain`:** set `published`, `changed_by` and `changed_at`. Answer 409 if it is already published.
- **`addDomain` and `editDomain`:** normalise, call `domainProblem`, then write.
- **The error handler** adds `fields: err.fields` to a 4xx response when the error has them.
- **The route response schemas** declare every field above. Remember that `fast-json-stringify` drops anything undeclared.

- [ ] **Step 5: Run them and see them pass, then the suite and the spec**

Run: `npm test`, then `npm run openapi`
Expected: PASS. `openapi.json` gains the five routes.

- [ ] **Step 6: Commit**

```
git add medguard-api/src/services/admin.js medguard-api/src/routes/admin.js medguard-api/src/plugins/errorHandler.js medguard-api/test/api.test.js medguard-api/test/integration-accounts.test.js medguard-api/openapi.json
git commit -m "Add, edit, publish, unpublish and delete work-email domains from the admin routes"
```

### Task 4: The page

**Files:**
- Modify: `medguard/src/views/AdminDomainsView.vue` (a rewrite)
- Modify: `medguard/src/views/AdminDomainsView.test.js`
- Modify: `medguard/src/util/api.js:57-63` (add `put`; keep the PATCH note)

**Interfaces:**
- Consumes: the Task 3 routes and row shape.
- Produces: `api.put(path, body)`, which is `request(path, { method: 'PUT', body })`.

- [ ] **Step 1: Write the failing tests**

Stub `v-dialog` as `{ props: ['modelValue'], template: '<div v-if="modelValue" class="dialog"><slot /></div>' }`. Rows are `row({ id, domain, status, ... })` with both counts.

- **"groups the domains: Published, then Drafts, then Unpublished, an empty group left out":**
  - The `h2` texts are `['Published 1', 'Drafts 1', 'Unpublished 1']`.
  - With only a draft, the text contains "Nothing is published." and there is no Unpublished heading.
- **"gives each state only its own buttons":** published shows `['Unpublish']`; draft and unpublished show `['Edit', 'Delete', 'Publish']`.
- **"says what each row means":**
  - Published: "3 people have access through it".
  - Draft: "2 accounts have an email on it".
  - Unpublished: "Unpublished 4 Nov 2026".
  - Use the singular for 1.
- **"adds a domain as a draft":**
  - Add a domain, fill the fields, then Save as draft.
  - `api.post('/api/admin/domains', { domain, institution, note })`, the list is read again, and the form closes.
- **"shows the server's reason beneath the field, and keeps what was typed":** a reject with `fields.domain` shows a `.field-error` with those words.
- **"edits a draft":** Edit opens the form filled in. Save sends `api.put('/api/admin/domains/7', {...})`.
- **"opens a dialog before publishing, and Cancel changes nothing":**
  - Publish opens the dialog, and `api.post` is not called.
  - Cancel closes it with no call.
  - Confirm sends `api.post('/api/admin/domains/7/publish', {})`, then the list is read again.
- **"the unpublish dialog says how many people lose access, read when it opens":**
  - On opening, the list is read again.
  - The dialog says "3 people got access only through pgh.gov.ph and lose it on their next visit."
- **"the delete dialog deletes":** `api.del('/api/admin/domains/9')`.
- **"a count that could not be read is said so, and the action still works":**
  - The re-read on opening fails.
  - The dialog says "MedGuard could not count the accounts just now.", and its action button is enabled.
- **"a refused action shows its words in the dialog and reads the list again":** a 409 "It is already published."
- **"a list that could not be read is a failure, never Nothing is published":** `FailedState`, and no "Nothing is published.".
- **"is headed as the page it is":** keep the existing test, with the new description.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/views/AdminDomainsView.test.js`
Expected: FAIL.

- [ ] **Step 3: Rewrite `AdminDomainsView.vue`**

- **Header:** `PageHeader` "Work-email domains", description "A verified email on a published domain gets professional access without a licence check." Then one `.btn-primary`, "Add a domain".
- **The form:** Domain, Institution, and "Note (only you see it)". Its button is Save as draft when adding and Save when editing, with Cancel. A server field error shows beneath the field as `.field-error`.
- **The groups:** `section`s, each with an `h2` of its name and count.
- **The rows:**
  - Each row is the domain (`.data-token`), the institution, and the meaning line, with its buttons on the right. On a phone the buttons go beneath.
  - Delete is `.btn-danger-ghost btn-small`. Edit, Publish and Unpublish are `.btn-secondary btn-small`.
- **The dialog:** `v-dialog` with `.paper-card.confirm-card`, using `AccountView`'s classes, which the component copies.
  - The title is "Publish {domain}?", "Unpublish {domain}?" or "Delete {domain}?", with the spec's text.
  - Its buttons are Cancel (`.btn-secondary`) and the action: `.btn-primary` for Publish and Unpublish, and `.btn-danger` for Delete.
  - A refusal shows in `.error-strip` inside the dialog.
- **States:** `LoadingLine`, `FailedState` and `onMounted(load)`, as today.

- [ ] **Step 4: Run them and see them pass, then the whole website suite**

Run: `npx vitest run src/views/AdminDomainsView.test.js`, then `$env:VITE_FIREBASE_API_KEY=''; npx vitest run`
Expected: PASS, `style-rules.test.js` included.

- [ ] **Step 5: Commit**

```
git add medguard/src/views/AdminDomainsView.vue medguard/src/views/AdminDomainsView.test.js medguard/src/util/api.js
git commit -m "Manage work-email domains on their page: drafts, publishing and dialogs"
```

### Task 5: Prove it in a browser, and write it down

**Files:**
- Modify: `medguard-api/CLAUDE.md` (the tier boundary paragraph at line 28, and the admin routes)
- Modify: `medguard/CLAUDE.md` (the Admin area section)
- Modify: `docs/audit/report-notes.md` (one paragraph)

- [ ] **Step 1: Run lint and build in both packages**

Run: `npm run lint`, then `npm run build` in `medguard/`, and `npm test` in `medguard-api/`.
Expected: all clean.

- [ ] **Step 2: Start the local stack as an administrator**

Do this as in the admin area plan's Task 4:
- Read the demo uid from local `medguard.app_users`.
- In the shell only, set `ADMIN_UIDS` to it and `PHOTOS_BUCKET`.
- Start the API and Vite.
- The browser is already signed in, or sign in with the scratchpad script.

- [ ] **Step 3: At 1440px, do it for real against the local database**

1. Add `itest-browser.example` and see it under Drafts.
2. Try `gmail.com` and see its reason beneath the field.
3. Publish it through the dialog. It moves to Published.
4. Unpublish it through the dialog, which gives the count. It moves to Unpublished.
5. Delete it through the dialog. It is gone.
6. The console has no errors.

- [ ] **Step 4: Check 768, 390 and 320px**

1. The groups and buttons are readable, and nothing scrolls sideways.
2. The dialog fits the screen at 320.
3. Save one screenshot per width in the scratchpad, and name each one by its full path.
4. Stop both servers, then confirm that `itest-browser.example` is gone from the local table.

- [ ] **Step 5: Write the docs**

- **`medguard-api/CLAUDE.md`:**
  - The tier boundary is a *published* domain.
  - The API's login now writes `pharmacist_domains`, behind the two CHECKs.
  - `via_domain` marks a domain approval, and Unpublish takes back only those.
  - The five routes.
- **`medguard/CLAUDE.md`:** the Admin area's Email domains page.
- **`report-notes.md`:** the wall taken down at the owner's request on 2026-11-06, what the lower wall still stops, and the builder check's catch about approvals from before 2026-10-27.
- Check that every `CLAUDE.md` stays under 40,000 characters.

- [ ] **Step 6: Commit**

```
git add medguard-api/CLAUDE.md medguard/CLAUDE.md docs/audit/report-notes.md
git commit -m "Record email domains from the website in the notes"
```

### Task 6: Release (each step waits for the owner's word)

- [ ] **Step 1:** Push `feature/email-domains` and open a PR into `develop`. The owner merges, and the branch is deleted. Then open the release PR from `develop` to `main`, and the owner merges that.
- [ ] **Step 2:** Read Cloud SQL, read-only, through the proxy as in the memory `cloud-sql-operations`:
  - the count of `pharmacists` rows with `status = 'approved'`, a licence and NULL `decided_at` (the ambiguous ones);
  - that every existing `pharmacist_domains.domain` passes `domainProblem`, since a failing row would stop the CHECK from being added.

  Report both to the owner before going on.
- [ ] **Step 3:** Back up Cloud SQL, then run `db:schema` through the guarded script, as the box photos release did.
  - Confirm the reference fingerprint is unchanged.
  - Confirm the existing domains read `published`, and the approvals the release step marked.
  - This is safe before the API deploy: until the new API is live, nothing can create a draft.
- [ ] **Step 4:** Deploy the API: `gcloud run deploy medguard-api --source . --region asia-southeast1 --project medguard-501507 --quiet`, with no env change. Then build and deploy the website with `firebase deploy --only hosting`.
- [ ] **Step 5:** Check live.
  - The five routes answer 401 with no token.
  - Home looks as before.
  - The owner opens `/admin/domains`, where the demo account isn't an admin, and tries a draft.
- [ ] **Step 6:** Add the Releases line to `docs/audit/deployments.md` on a docs PR, and update the memory `email-domains-plan`. The line names the rollback below.
- **Rollback (final review, 2026-11-06):** the API before this release reads `pharmacist_domains` with no status, so rolling the API back past it makes every draft and unpublished domain live, and the approvals it then writes carry no mark. Before any such rollback, record and delete every row whose `status` is not `published`, or leave the decision to the owner. The CHECKs still keep public mail out either way.
