# Photo Contributions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. The owner asked for subagents on 2026-11-14. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a professional with a checked PRC licence send a photo of a registered box from its Brand page, and let the administrator review each one on Admin, Box photos before anyone else can see it.

**Architecture:** This is Phase 2 of `docs/audit/2026-11-05-medicine-photos-plan.md`, built on Phase 1 (live since 2026-11-05). A sent photo is stored in a private part of the same Firebase Storage bucket, `photo-submissions/`, which the bucket's rules never serve, and tracked in a new `medguard.photo_submissions` table. Approving copies it to the public `medicine-photos/` path and publishes it through Phase 1's `publishObject`; rejecting deletes it at once. Only the API reads or writes the bucket.

**Tech Stack:** Fastify 5 with `firebase-admin/storage`, Postgres, Vue 3 and Vuetify. No new dependency.

**Spec:** "What was decided" in `docs/audit/2026-11-05-medicine-photos-plan.md`, with the rulings below. There is no separate design document.

## What was decided

From the owner, 2026-11-05, unchanged: "letting other people send photos as well but only pharmacists or anyone with a PRC", with rate limiting and a review of the photos. On 2026-11-14 the owner asked how other people contribute photos for the administrator to review, and for this plan to be written and run.

Carried over from the 5 November plan:

- **Who may send: an approved application with a PRC licence number on file.** An account holding the professional tier through a work-email domain is refused, with or without a typed licence number, because nobody checked it: the test is a dated decision (`decided_at`), as Task 1's interface says. The demo login is refused by its domain, whatever its row says.
- **A published photo never names its sender.** A contributed photo is credited `Photo: MedGuard contributor`. The administrator sees the sender's name, profession and licence number while the photo waits.
- **A waiting photo is private, and a rejected one is deleted at once**, because a photo of a dispensed box can show a patient's label.
- Left out: several photos per box, patients sending photos, sending a photo for a box that already has one, US products.

Rulings made on 2026-11-14, which the owner can overrule on reading this. Each settles a point the 5 November plan left open under "Review Focus for Phase 2", or applies a finding of the 13 November readiness audit:

1. **`publishObject` stops deleting the old object.** It returns `old_path`, and the caller deletes that object once its own write is durable: `savePhoto` straight after, approval after its transaction commits. A rollback can then never leave a row naming a deleted object.
2. **The server strips a sent photo's metadata, with no image library.** A crafted request from an approved professional would otherwise keep its GPS position, which a reviewer looking at the picture cannot see. `stripJpegMetadata` walks the JPEG's segments and drops EXIF, XMP, IPTC and comments. Resizing stays in the browser: the 3 MB body limit already bounds the size, and re-encoding on the server would need a dependency. Corrected by the final review, 2026-11-14: Task 1's text below says to copy everything from the first start of scan to the end, which let through metadata between scans and anything after the end of the image, a phone's appended video included. The walk now goes through the scans, stops at the end-of-image marker, and drops APP0 as well, where a thumbnail can sit.
3. **A rejection that cannot delete the image fails.** It answers 502 and the photo keeps waiting, so the administrator is told and can try again. It never answers success with the image left behind.
4. **Remove tells the administrator too.** `removePhoto` deletes the object first, treating an object already gone as deleted, and then the row. A storage failure answers 502 with nothing changed. Until now a failed clean-up answered success and left the image public at its address.
5. **Every new route checks who is asking before it reads or validates the request.** The audit found that approve, reject and revoke answer a stranger with a 400 describing the form. The new administrator routes authenticate in `preValidation`, and the sending route in `preParsing`, as `POST /api/admin/photos` does, so a 3 MB body is refused unread.
6. **The administrator who approves is recorded as the uploader.** `product_photos.uploaded_by` holds the approving administrator's UID, never the sender's, so a published photo carries no link to the person who sent it. That link lives only in `photo_submissions`, which goes when the account is deleted.
7. **Built on a branch on the day of the demo, released after it.** Nothing is pushed, merged or deployed without the owner's word.

## Global Constraints

- Work on `feature/photo-contributions`, branched from `develop`. Local commits are allowed. A push or PR needs the owner's word, and the owner merges every PR. No `Co-Authored-By` or "Generated with" line in a commit or PR.
- Public pages and routes show identity only, never interaction data. A box photo is identity.
- Nothing about a pharmacist's patient is ever stored. A waiting photo is the one place this is at risk: the sender confirms it shows no patient's details, the review checks it, and a rejected photo is deleted at once.
- `product_photos` and `photo_submissions` are the administrator's and the senders', not reference data. Reference data is never written at runtime, and `/api/public/products/:id` does not change: `medguard-mcp` reads it.
- `--sev-*` colours only on findings; the pink accent never on a finding. Spacing on `--space-*`, text sizes on the six steps, corners on the radius tokens; `src/assets/style-rules.test.js` holds these. Icons are `@mdi/js` path constants.
- Never "discontinued" or "removed" for the formulary, and never "registered" for the US.
- Local Postgres hosts 18 databases: only ever touch `medguard`. Read `medguard-api/db/CLAUDE.md` before running any `db:*` script. Nothing in this plan reaches Cloud SQL, Cloud Run, Firebase Hosting or the live bucket.
- Nothing in this plan calls a model.
- Before committing: the package's whole test suite; in `medguard`, with `VITE_FIREBASE_API_KEY=` set empty, plus `npm run lint`; in `medguard-api`, `npm run openapi` (CI fails on a stale `openapi.json`).
- Caption on every photo, word for word: `Example packaging; it may differ.` followed by its credit.
- CI holds each `CLAUDE.md` under 40,000 characters. On 2026-11-13 `medguard/CLAUDE.md` was 38,675 and `medguard-api/CLAUDE.md` 36,149.
- British spelling in every word a reader sees (`licence`).
- No new dependency in any package.

## Review Focus

1. A photo waiting for review: nobody without the administrator's token can reach it, and it is not in `/api/public/photos` until approved.
2. The shared demo login, or a work-email account with no licence number: refused with 403 although it holds the professional tier.
3. A sender at their limit: the 11th photo of the day answers 429 and stores nothing, and a failed upload uses no allowance.
4. A photo showing a patient's label: rejecting it deletes the image before the rejection is recorded, and deleting the sender's account deletes their waiting photos.
5. Approve pressed twice, or in two tabs: the second answers 409 and makes no second copy.
6. A box that gains a photo between sending and approval: approval replaces it, and the old object goes only after the commit.
7. A crafted JPEG carrying GPS in EXIF: what is stored has none.
8. A stranger with no token: every new route answers 401 before any 400.

---

### Task 1: The API for sending and reviewing

**Files:**
- Create: `medguard-api/src/services/photoSubmissions.js`, `medguard-api/src/routes/photoSubmissions.js`, `medguard-api/test/photoSubmissions.test.js`
- Modify: `medguard-api/src/services/photos.js`, `medguard-api/test/photos.test.js`, `medguard-api/db/schema.sql`, `medguard-api/db/grants.sql`, `medguard-api/db/fingerprint.sql`, `medguard-api/src/config/index.js`, `medguard-api/src/app.js`, `medguard-api/test/helper.js`, the route that serves `/api/auth/me`, `medguard-api/src/routes/me.js` (`DELETE /api/me`), `medguard-api/src/plugins/errorHandler.js` (`FIELD_WORDS`, if a new form field needs words), `medguard-api/test/integration-accounts.test.js`, `medguard-api/openapi.json` (generated)

**Interfaces:**
- Consumes, from `src/services/photos.js`: `publishObject`, `isJpeg`, `defaultGetBucket`, `photoUrl`; the decorators `authenticate`, `authenticatePharmacist` and `authenticateAdmin` from `src/plugins/auth.js`; the way `src/routes/photos.js` gets its bucket, answers 501 with no `PHOTOS_BUCKET`, and authenticates its POST in `preParsing`; the way `decide` in `src/services/admin.js` runs a transaction on a client from `fastify.pg.pool`; the way `src/routes/chat.js` keys a rate limit on a hash of the bearer token.
- Changes to Phase 1, in `src/services/photos.js`:
  - `publishObject(db, { ref, objectPath, credit, adminUid }): Promise<row>` no longer takes a bucket or a log and no longer deletes anything. Its row still carries `old_path`. `savePhoto` deletes `old_path` itself after `publishObject` returns, logging a failure as before.
  - `removePhoto(pg, bucket, { ref, log })` reads the row's `object_path`, deletes the object with `{ ignoreNotFound: true }`, and only then deletes the row. If the object cannot be deleted it throws an error with `statusCode: 502` and the message `The photo could not be deleted. Try again.`, and the row stays.
  - `stripJpegMetadata(buffer): Buffer | null`, pure. It walks the segments from the SOI marker to the start-of-scan marker. It keeps APP0 (JFIF), APP14 (Adobe, which a decoder needs for colour) and every non-APP segment except COM; it drops APP1 to APP13, APP15 and COM. From the start-of-scan marker to the end it copies the bytes unchanged. It returns `null` for a buffer that is not a JPEG or whose segment lengths run past the end.
- Table:

```sql
CREATE TABLE IF NOT EXISTS medguard.photo_submissions (
  submission_id BIGSERIAL PRIMARY KEY,
  ref TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES medguard.app_users(user_id) ON DELETE CASCADE,
  object_path TEXT,  -- NULL once the private object is gone
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT, decided_at TIMESTAMPTZ,
  decision_reason TEXT CHECK (char_length(decision_reason) <= 200)
);
CREATE UNIQUE INDEX IF NOT EXISTS photo_submissions_one_waiting ON medguard.photo_submissions (ref) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS photo_submissions_by_day ON medguard.photo_submissions (user_id, submitted_at);
```

- Private objects: `photo-submissions/<uuid>.jpg`, saved with `contentType: 'image/jpeg'`, `resumable: false` and no public cache header. The bucket's rules match nothing there, so they need no change.
- Config, in `src/config/index.js` under `photos`: `PHOTO_DAILY_MAX` (default 10, per account per rolling day, counted in the database because the API scales to zero), `PHOTO_RATE_MAX` (default 5 a minute, keyed on a hash of the bearer token), `PHOTO_BLOCKED_DOMAINS` (comma-separated, default `medguard.demo`; set empty it blocks none).
- `canSendPhotos(application, email, blockedDomains): boolean`, pure, exported from the service: `application?.status === 'approved'`, a `decided_at` that is not NULL, a non-empty trimmed `licence_no`, and the text after the last `@` of the lower-cased email not in the list. `decided_at` is stamped only by the administrator's decision on `/admin` (`decide()`); the work-email path never stamps it, and a row it approved can hold a licence number the applicant typed and nobody checked (found by the commits' security reviews, 2026-11-14). A missing `via_domain` is not the test: an approval a domain wrote before that mark existed (2026-11-06) on a row with a licence has none. The cost is known: an approval made before 2026-10-27, when decisions began to be dated, has no date, so that account cannot send until the administrator decides it again. `db/approve-pharmacist.js` has called `decide()` since that day (as `cli`), so an approval it makes now is dated and can send; an earlier line here said otherwise and was wrong (corrected 2026-11-14 by the docs task, which read the script).
- Routes, each answering in the API's `{ success, data }` and `{ success: false, error }` envelopes:
  - `POST /api/me/photo-submissions`, `authenticatePharmacist` in `preParsing`, `bodyLimit: 3145728`, body `{ ref, image, confirmed }` where `image` is base64 as `POST /api/admin/photos` takes it and `confirmed` must be `true`: 201 `{ success, data: { submissionId, status: 'pending' } }`.
  - `GET /api/me/photo-submissions`, `authenticate`: the caller's own, `[{ ref, brand, presentation, status, reason, submittedAt }]`, newest first.
  - `GET /api/admin/photo-submissions`, `authenticateAdmin` in `preValidation`: those waiting, oldest first, `[{ submissionId, ref, brand, productId, presentation, submittedAt, fullName, profession, licenceNo }]`.
  - `GET /api/admin/photo-submissions/:id/image`, `authenticateAdmin` in `preValidation`: `{ success, data: { image } }`, base64, 404 once the image is gone.
  - `POST /api/admin/photo-submissions/:id/approve` and `/reject`, `authenticateAdmin` in `preValidation`; reject's body is `{ reason }`, optional, at most 200 characters.
  - `/api/auth/me` gains `canSendPhotos: boolean` on its `user`.
- A registration can be on two products, because `product_registrations` is unique on `(product_id, ref)`. Each list here returns one row per submission: join the registration with a lateral `LIMIT 1` or `DISTINCT ON`, never a plain join.

- [ ] **Step 1: Write the failing tests**

In `test/photoSubmissions.test.js`, with storage stubbed the way `test/photos.test.js` stubs it:

- `canSendPhotos`: true for an approved application with a licence; false for one approved with no `decided_at` (a work-email domain's approval, marked with `via_domain` or not) even with a licence; true for one the administrator approved after a domain did (`via_domain` set, `decided_at` set); false for pending, for rejected, for no licence, for a licence of spaces, for no application, and for an `@medguard.demo` email with a licence; true for that email when the blocked list is empty.
- `stripJpegMetadata`: a JPEG built in the test with an APP1 segment holding `Exif` and a COM segment comes back without either, still starting `FF D8` and with its scan bytes unchanged; APP0 and APP14 are kept; a buffer that is not a JPEG, and one whose segment length runs past the end, return `null`.
- `sending needs a checked licence`: 401 with no token, 403 for a patient, and 403 `Sending photos needs an approved account with a PRC licence number.` for a professional failing `canSendPhotos`.
- `a stranger is refused before the request is read`: with no token, an empty body and a body with `confirmed: false` both answer 401, never 400, on the sending route; and each of the four administrator routes answers 401 with no token for an id of `0` and for a reason of 201 characters.
- `the unticked confirmation is refused`: `confirmed: false` from someone who can send answers 400 and stores nothing.
- `what is not a JPEG is refused`: 400 `That file is not a JPEG photo.`, for a PNG's bytes and for a JPEG whose segments are damaged; and `an unknown or US registration is 404`.
- `a sent photo is stored without its metadata, on the private path`: the path matches `^photo-submissions/[0-9a-f-]{36}\.jpg$`, the stored bytes hold no `Exif`, and nothing touches `medicine-photos/` or `product_photos`.
- `one photo waits per box`: a unique violation answers 409 `A photo of this box is already waiting for review.`; a box with a published photo answers 409 `This box already has a photo.`
- `the limit counts the last day`: at the limit it answers 429 `You have sent today's limit of photos. Try again tomorrow.` with no object stored.
- `a failed upload uses no allowance`: the row is inserted first, `save` throws, the row is deleted, and the response is 502.
- `the burst limit is keyed on the token`: the sixth request in a minute answers 429.
- `a person sees only their own photos`.
- `the review routes are the administrator's`: 403 on all four for a patient and for an approved professional.
- `the waiting list has one row per photo`: a registration on two products lists once.
- `approving copies to the public path, publishes and cleans up`: in order, copy to `medicine-photos/<uuid>.jpg` with the year-long `cacheControl`, a transaction holding `publishObject` and the status update, then the deletes of the private object and of any `old_path`. The credit is `Photo: MedGuard contributor`, and `uploaded_by` is the administrator's UID.
- `if publishing fails, the copy goes and the photo keeps waiting`: rollback, the copy deleted, the private object and any earlier public photo kept.
- `approving twice answers 409 and copies nothing`; approving or rejecting an id that does not exist answers 404.
- `rejecting deletes the image, then keeps the reason`: `object_path` is NULL, and the status, `decided_by`, `decided_at` and reason are saved.
- `a rejection that cannot delete the image answers 502 and the photo keeps waiting`.
- `deleting an account deletes its waiting photos`: `DELETE /api/me` removes those objects, and a storage failure is logged without stopping the deletion. A published photo stays.
- `/api/auth/me says whether this account can send`.

In `test/photos.test.js`: `Remove deletes the object before the row`, `Remove answers 502 and keeps the row when storage fails`, `Remove still works when the object is already gone`, and `replacing a photo deletes the old object after the row points at the new one`. Amend any existing test that pinned the old order.

In `test/integration-accounts.test.js`: `medguard_app` can write `photo_submissions`, the unique index refuses a second waiting photo for a box, deleting the account removes its rows, and the table appears in the test that says every table has a privilege decision.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/photoSubmissions.test.js` in `medguard-api`.
Expected: FAIL, because the service file is not found.

- [ ] **Step 3: Add the table and apply it locally**

Add the table to `db/schema.sql`, its grants to `db/grants.sql` beside `product_photos` (SELECT, INSERT, UPDATE, DELETE and the sequence's USAGE for `medguard_app`), and `photo_submissions` to the account list in `db/fingerprint.sql`. Read `db/CLAUDE.md`, then run `npm run db:schema` against the local `medguard` database only.
Expected: the script finishes, and every reference row of the fingerprint is unchanged.

- [ ] **Step 4: Implement**

The insert is one statement, with the object name made first:

```sql
INSERT INTO medguard.photo_submissions (ref, user_id, object_path)
SELECT $1, $2, $3
 WHERE (SELECT count(*) FROM medguard.photo_submissions
         WHERE user_id = $2 AND submitted_at > now() - interval '1 day') < $4
RETURNING submission_id
```

No row means the limit was reached. Two requests at once could slip past by one; the burst limit keeps that small. Add a `ponytail:` comment saying so.

Approval, in this order: lock the row `FOR UPDATE` in a transaction and answer 409 unless it is pending; copy the private object to a new `medicine-photos/<uuid>.jpg` with `file.copy()` and set the year-long `cacheControl` on the copy; `publishObject` and the status update; commit; then delete the private object and any `old_path`, logging a failure. On any failure before the commit, roll back and delete the copy.

Rejection: lock the row and answer 409 unless it is pending; delete the private object with `{ ignoreNotFound: true }`; on failure roll back and answer 502 `The photo could not be deleted. Try again.`; otherwise set `object_path` NULL, the status, `decided_by`, `decided_at` and the reason, and commit.

Register the routes in `src/app.js` beside the photo routes.

- [ ] **Step 5: Run the tests and regenerate the spec**

Run: `npm test`, then `npm run openapi`, in `medguard-api`.
Expected: all pass, and the diff of `openapi.json` holds only the new routes and `canSendPhotos`.

- [ ] **Step 6: Commit**

```bash
git add medguard-api
git commit -m "Let licensed professionals send box photos for review"
```

---

### Task 2: Sending and reviewing on the website

**Files:**
- Create: `medguard/src/components/SendBoxPhoto.vue`, `medguard/src/components/SendBoxPhoto.test.js`
- Modify: `medguard/src/views/BrandView.vue`, `medguard/src/views/AdminPhotosView.vue`, `medguard/src/views/AdminOverviewView.vue`, `medguard/src/views/AdminLayout.vue`, `medguard/src/views/AccountView.vue`, `medguard/src/stores/store.js`, `medguard/src/views/PrivacyView.vue`, `medguard/src/views/TermsView.vue`, `medguard/src/views/FaqView.vue`, and their tests

**Interfaces:**
- Consumes: Task 1's routes exactly as written there; `prepareBoxPhoto` from `src/util/photoFile.js`; `BoxPhoto`, `IconButton`, `LoadingLine`, `FailedState`, `EmptyState`; `failureWords` from `src/util/states.js`; `api` from `src/util/api.js`.
- Produces: `authStore.canSendPhotos`, read from `/api/auth/me` and cleared with the session; `<SendBoxPhoto :reference="r.ref" :name="…" />`.

- [ ] **Step 1: Write the failing tests**

- `SendBoxPhoto`: `Send stays off until there is a file and the box is ticked`.
- `SendBoxPhoto`: the tick box reads `I took this photo, it shows no patient's details, and MedGuard may show it on this site.`, and the hint names the number: `Check the number on the box is DR-XY24987.`
- `SendBoxPhoto`: `sending posts ref, image and confirmed`, then shows `Thanks. It will appear here once it has been reviewed.`
- `SendBoxPhoto`: `the API's refusal is shown`, in the API's own words for a 409 and a 429. An unreadable file says so and sends nothing. `Send is off while a photo is being sent`.
- `BrandView`: `only someone who can send sees the button, and only on a box with no photo`: `Add a photo of this box`. Not shown to a visitor, a patient, or a professional with `canSendPhotos` false, nor on a US product.
- `AdminPhotosView`: `each waiting photo shows its box, its number and who sent it`, under the heading `Waiting for review`, with the checklist `Check the number on the box matches, and that no patient's details, prices or faces show.`
- `AdminPhotosView`: `approving moves it to the photos so far`, `rejecting asks for an optional reason, then removes it`, `a refused decision reads the list again and shows the API's words`, and `a waiting list that could not be read says so`, never an empty list.
- `AdminPhotosView`: `the lists are read again when the page comes back`, since the admin pages are kept alive.
- `AdminOverviewView`: `photos waiting for review are listed as something to do`, linking to Box photos, and absent when none wait.
- `AdminLayout`: `Box photos shows how many are waiting`, as Applications does.
- `AccountView`: `a person's sent photos show their status and any reason`, and the section is absent for someone who has sent none.

- [ ] **Step 2: Run them to see them fail**

Run: `npx vitest run src/components/SendBoxPhoto.test.js` in `medguard`, with `VITE_FIREBASE_API_KEY=` set empty.
Expected: FAIL, because `SendBoxPhoto.vue` does not exist.

- [ ] **Step 3: Implement**

- `SendBoxPhoto` sits with a registration on the Brand page, where its photo would be. It is closed until `Add a photo of this box` is pressed, then shows the file input, a preview from the local file, the hint, the tick box and Send.
- The waiting image loads from the administrator's route as a `data:image/jpeg;base64,` URL, one request per photo, and one that cannot be read says so beside its row.
- Approve is one press. Reject asks first and takes an optional reason, as rejecting an application does.
- Privacy, beside the paragraph on applications: if a professional sends a photo, MedGuard keeps it until it is reviewed and deletes it if it is not used; it keeps which account sent it, the date and the decision; a photo in use shows no name, and stays if that account is deleted.
- Terms: a sender confirms they took the photo, that it shows no patient's details, and that MedGuard may show it.
- FAQ, under the photo question: who can send one, and that each is reviewed first.

- [ ] **Step 4: Run the website's tests**

Run: `npx vitest run`, with `VITE_FIREBASE_API_KEY=` set empty, then `npm run lint` and `npm run build`, in `medguard`.
Expected: all pass, with no lint error or warning.

- [ ] **Step 5: Commit**

```bash
git add medguard
git commit -m "Send a box photo from a Brand page and review it in the admin area"
```

---

### Task 3: Docs

**Files:**
- Modify: `medguard-api/CLAUDE.md`, `medguard/CLAUDE.md`, `docs/audit/report-notes.md`

- [ ] **Step 1: Update the three files**

- `medguard-api/CLAUDE.md`, in "Box photos", at most 2,400 characters added: the `photo_submissions` table and why it is not reference data; who may send and why (`canSendPhotos`, the blocked domain); the six routes with their hooks; the order of approval and of rejection; `stripJpegMetadata` and why; that `publishObject` no longer deletes and `removePhoto` deletes the object first; the three config values. Add `photo_submissions` to the list of account tables under "What the database holds", where `chat_usage` is named.
- `medguard/CLAUDE.md`, in "Box photos" and "Admin area", at most 900 characters added in all: `SendBoxPhoto` and who sees it; the waiting list on Box photos and its count on the panel and the Overview; the sent photos on Account.
- `docs/audit/report-notes.md`: one dated entry, 2026-11-14, saying what changed, why, who may send, what happens to a sender's data, and that it is built on `feature/photo-contributions` and not yet released.

- [ ] **Step 2: Check the sizes**

Run: `wc -m CLAUDE.md medguard/CLAUDE.md medguard-api/CLAUDE.md` at the repository root.
Expected: the root under 15,000, the other two under 40,000.

- [ ] **Step 3: Commit**

```bash
git add medguard-api/CLAUDE.md medguard/CLAUDE.md docs/audit/report-notes.md
git commit -m "Document photo contributions"
```

---

## Not in this plan, and owed after it

- **Seeing it work on the local stack**, in a browser at 320, 768 and 1440 px: send from a Brand page, see it waiting, reject it and confirm the object is gone, send again, approve it, and read the Brand page with no account. This writes to the real bucket, so it waits for the day after the demo.
- **Push, PR into `develop`, and release**, each on the owner's word: a Cloud SQL backup and `db:schema`, then the API, then the website, as `docs/audit/deployments.md` describes, and the Releases line there.
- **Proof on live**: the demo account's `POST /api/me/photo-submissions` answers 403; a real professional, applied through the live form and approved on real `/admin`, sends a photo; while it waits its object answers 403 with no credentials and `/api/public/photos` does not list it; the owner approves it and it shows on the Brand page.
- **Copyright in box artwork** stays with the owner's supervisor, as the 5 November plan records.

Added by the final review, 2026-11-14:

- **The release order is a must, not a preference.** `db:schema` runs on Cloud SQL before the new API is deployed: `DELETE /api/me` reads `photo_submissions`, so an API on a database without the table or its grants answers 500 to every "Delete my account". Rolling the API back after `db:schema` brings back an account deletion that leaves waiting photos behind.
- **Before release, count the accounts the dated-decision test leaves out**, locally and on Cloud SQL: `status = 'approved' AND decided_at IS NULL AND licence_no IS NOT NULL` in `medguard.pharmacists`. Each is a professional who cannot send until decided again.
- **Read the bucket's soft-delete setting.** A new Cloud Storage bucket keeps a deleted object for 7 days by default, which would make "deleted at once" mean "unreadable at once". Turn it off for this bucket, or say so on Privacy. A lifecycle rule on `photo-submissions/` is worth considering as a backstop for an object a failed delete leaves behind. **Done 2026-11-14:** it was on at 7 days; the owner agreed and it is off (`gcloud storage buckets update gs://medguard-501507.firebasestorage.app --clear-soft-delete`, read back as 0), so a rejected, withdrawn or removed image is gone at once and one removed by mistake cannot be recovered. No lifecycle rule was added.
- **In the proof on live, ask for a waiting object two ways**: through `firebasestorage.googleapis.com`, which the rules guard, and directly through `storage.googleapis.com`, which only the bucket's permissions guard.
- **The local browser run also covers** the larger view of a waiting photo, keyboard focus on the send form, and a photo taken as a phone's "motion photo", whose appended video must not be stored.
- **Two questions for the owner**, which the plan was silent on: should a sender be able to withdraw a photo that is still waiting (today only deleting the account does it), and should a waiting photo show, or be deleted, when its sender's access is revoked. **Decided by the owner on 2026-11-14, both yes, as comparable contribution sites do.** A sender can withdraw a photo that is still waiting: it is deleted at once, image and row, and a reviewed one cannot be withdrawn, since a published photo no longer names its sender. When the administrator rejects or revokes a professional's access, their waiting photos are rejected with a reason and their images deleted; published photos stay. Built on `feature/photo-withdraw`: `DELETE /api/me/photo-submissions/:id` (`withdrawSubmission`), `rejectWaitingOf` called from the decision routes once the decision has committed, Withdraw on the Account page, a sentence in the revoke question, and Privacy and the FAQ. `db/approve-pharmacist.js --revoke` has no bucket, so it says the waiting photos are left to be rejected on `/admin/photos`.
- **Left as it was:** `listPhotosForAdmin` lists a photo twice when its registration is on two products, which was so before this plan; the Box photos count is filled by the Overview and Box photos pages, not by `/api/auth/me`.
