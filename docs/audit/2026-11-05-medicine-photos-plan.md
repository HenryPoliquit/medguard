# Medicine Box Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. This project uses no subagents unless the owner asks. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show a photo of a medicine's box on its Brand page, so people can recognise it, and give the administrator a page to add, change and remove those photos. Then let professionals with a checked PRC licence send photos, which the administrator reviews before anyone sees them.

**Architecture:** The photos live in a Firebase Storage bucket, and only the API writes to it, through the Admin SDK. A new `medguard.product_photos` table says which registration number has which photo. The website reads a small public list of photos, and browsers load each image straight from the bucket. A photo a professional sends waits in a private part of the bucket until the administrator approves it, tracked in `medguard.photo_submissions`.

**Tech Stack:** Fastify 5 with `firebase-admin/storage` (already installed through `firebase-admin`'s optional `@google-cloud/storage`), Postgres, Vue 3, the browser's own `createImageBitmap` and canvas. No new dependency.

**Spec:** the next section. There is no separate design document.

## What was decided

From the owner, 2026-11-05:

- A user asked for photos, and the owner's reading is that they want to recognise the box. Comparable reference sites have photos.
- "I suggest we store the photos on a storage bucket. The firebase storage bucket will do."
- "an admin page that allows us to manage the photos for each medicine in case we want to add, change a photo."
- "find about atleast 20 for now but if possible try to expand to max 50."
- Built in a new session, from this plan.
- "letting other people send photos as well but only pharmacists or anyone with a PRC", with rate limiting and a review of the photos.
- Phase 1 comes first. Phase 2 goes live before the demo only if Phase 1 is working by 11 November, and otherwise after it.

Claude's calls, which the owner can overrule on reading this:

- **Two phases, each released on its own.** Phase 1 is the administrator's photos. Phase 2, sending and reviewing, is built on it and reuses its upload, re-encoding and publishing.
- **Who may send: an approved application with a PRC licence number on file.** The professional tier alone is too wide. An account can also hold it through a work-email domain, with no licence number, and those are refused. The demo login's domain is seeded the same way (`schema.sql`, `medguard.demo`), and its local row also has a licence number, so it is refused by its domain, whatever its row says.
- **A sender's name is never shown.** Their photos are credited `Photo: MedGuard contributor`, because a name on a public page is personal data nobody asked to publish.

- **A photo belongs to one registered box, not to a generic or a brand.** A `/medicines` row is a generic such as Paracetamol, which covers many boxes. Biogesic alone has 11 registrations on record. The Brand page already lists each box with its number, under "On record".
- **The product record does not change.** `/api/public/products/:id` is also what `medguard-mcp` reads for `getProductRecord`, and it passes `registrations` to the model as they come. A separate list keeps photos away from the agent, so nothing here reaches Gemini or needs the billed evaluation again.
- **The API is the only writer.** The bucket's rules allow public reads of one object at a time and nothing else. The admin check stays in `authenticateAdmin`, with no second copy in storage rules.
- **The browser re-encodes every photo** to a JPEG of at most 1200 px on its long side, which also drops a phone's location data.
- **20 to 50 is a target for the photos, not a limit in the code.**
- **Left out:** several photos per box, photos in `/medicines` or search results, US products (RxNorm has no box row), thumbnails in a second size, patients sending photos, sending a photo for a box that already has one.

Sources ruled out, from the research on 2026-11-05: AI-generated images, ever. Pictures from pharmacy, shop or manufacturer sites, unless the owner of the picture gives permission. DailyMed's images, which are US print artwork rather than photos. Wikimedia Commons had a real, free photo for one of ten brands checked (Biogesic, CC0), so it can help but cannot supply 20.

## Waiting on the owner

These don't block the code, but they do block Task 11.

1. **Who takes the first photos?** Phase 2 needs professionals with approved accounts, and may not be live before the demo, so the first 20 probably need the owner or the pharmacists photographing real boxes. "Find" could also mean looking online, and the rule above then applies.
2. **Copyright.** The artwork on a box belongs to the company, even in our own photo. A sender's confirmation covers their photo, not that artwork. Claude can't judge this, so ask the supervisor before the demo on 14 November.

## Global Constraints

- Telling a session to start this plan allows local commits on its feature branch. A push or PR still needs the owner's word, and the owner merges every PR. No `Co-Authored-By` or "Generated with" line in a commit or PR. Branch from `develop`; a release goes `develop` to `main` by PR.
- Public pages and routes show identity only, never interaction data. A box photo is identity.
- `--sev-*` colours only on findings; the pink accent never on a finding. Spacing on `--space-*`, text sizes on the six steps, corners on the radius tokens; `src/assets/style-rules.test.js` holds these.
- Never "discontinued" or "removed" for the formulary, and never "registered" for the US.
- Reference data is never written at runtime. `product_photos` is not reference data: it is the administrator's, like `domain_blocks`.
- Nothing about a pharmacist's patient is ever stored. Phase 2 puts this at real risk, because a photo of a dispensed box can show a patient's label: the sender confirms it doesn't, the review checks it, and a rejected photo is deleted at once.
- Local Postgres hosts 18 databases: only ever touch `medguard`. gcloud needs `--project medguard-501507`.
- Read `docs/audit/deployments.md` before any deploy or Cloud SQL work, and `medguard-api/db/CLAUDE.md` before any `db:*` script.
- Temp files go in the session's scratchpad. The demo account's password stays out of every tool call (memory: `demo-account-testing`).
- Before pushing: website tests with `VITE_FIREBASE_API_KEY=` set empty, and `npm run openapi` in `medguard-api` (CI fails on a stale `openapi.json`).
- Caption on every photo, word for word: `Example packaging; it may differ.` followed by its credit.

## Review Focus

Phase 1. Phase 2 has its own list under its heading.

1. A registration number with spaces or brackets, such as `DR-XY24987 (For Export Only)` (88 of the 29,422 are like this, the longest 45 characters): saving, showing and removing it all work. Tests in Tasks 3 and 5.
2. A 12 MB phone photo that is sideways by its EXIF tag and holds GPS: it arrives upright, at most 1200 px, with no location data. Test in Task 5, checked for real in Task 6.
3. A file the browser can't read, such as a HEIC on desktop Chrome or a damaged file: a clear message, and nothing is sent. Test in Task 5.
4. Storage or the database failing halfway through a replacement: the row never points at a missing object, so the old photo keeps working. Tests in Task 3.
5. The photo list or the bucket being down while someone reads a Brand page: the page reads as normal, with no failure message and no broken-image icon. Tests in Task 4.

---

## Phase 1: the administrator's photos

### Task 1: The bucket, its rules and the API's access

No bucket for this exists yet (the project has only `medguard-501507-agent-staging`, `-db-backups` and `run-sources-…`), `firebasestorage.googleapis.com` is not enabled, and `medguard-run@` holds only `roles/aiplatform.user` and `roles/cloudsql.client`. The project has billing on, which a new bucket needs. A bucket outside the three US free regions is billed at ordinary Cloud Storage rates; at 50 photos of about 300 KB that should be cents a month (estimate, so check the bill).

**Files:**
- Create: `medguard/storage.rules`
- Modify: `medguard/firebase.json`, `docs/audit/deployments.md`

**Interfaces:**
- Produces: bucket `medguard-501507.firebasestorage.app`; objects at `medicine-photos/<uuid>.jpg`, public at `https://firebasestorage.googleapis.com/v0/b/<bucket>/o/medicine-photos%2F<uuid>.jpg?alt=media`.

- [ ] **Step 1: Branch from `develop`**

Run: `git switch develop; git pull --ff-only; git switch -c feature/medicine-photos`
Expected: this plan, if still untracked, comes along. Commit it with Step 6.

- [ ] **Step 2: Ask the owner to create the bucket**

Firebase console, Storage, Get started: production mode, location `asia-southeast1` (it can't be changed later).
Run: `gcloud storage buckets describe gs://medguard-501507.firebasestorage.app --project medguard-501507 --format="value(name,location)"`
Expected: `medguard-501507.firebasestorage.app  ASIA-SOUTHEAST1`

- [ ] **Step 3: Write the rules and deploy them**

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /medicine-photos/{file} {
      allow get: if true;
    }
  }
}
```

Add `"storage": { "rules": "storage.rules" }` to `firebase.json`, then run `firebase deploy --only storage --project medguard-501507 --non-interactive` from `medguard/`. This goes out ahead of `main` on purpose, because the bucket holds nothing yet and Task 6 needs it. Tell the owner.

- [ ] **Step 4: Give the API access to this bucket only**

Run: `gcloud storage buckets add-iam-policy-binding gs://medguard-501507.firebasestorage.app --member=serviceAccount:medguard-run@medguard-501507.iam.gserviceaccount.com --role=roles/storage.objectAdmin --project medguard-501507`
Expected: the binding appears on the bucket, and no project-wide storage role is added.

- [ ] **Step 5: Prove the rules with a throwaway object**

Upload any small JPEG to `medicine-photos/check.jpg` with `gcloud storage cp --cache-control="public, max-age=31536000, immutable"`, then check with `curl` and no credentials:

| Request | Expected |
|---|---|
| GET the object's public URL | 200, `content-type: image/jpeg`, the cache-control above |
| GET `…/o?prefix=medicine-photos/` (listing) | 403 |
| GET an object outside `medicine-photos/` | 403 |
| POST a new object to `…/o?name=medicine-photos/x.jpg` | 403 |

Delete the object afterwards. If the first row isn't 200, stop and tell the owner, because the URL form above is what Tasks 3 and 4 build on.

- [ ] **Step 6: Commit**

Add the bucket to "Where it runs" in `docs/audit/deployments.md`. If that file has no line yet for release #105 (main 6d9117d, agent `medguard-agent-00009-ngv`, website `index-nU7u65dS.js`), add it too. Commit `medguard/storage.rules`, `medguard/firebase.json`, `docs/audit/deployments.md` and this plan as "Add the bucket for medicine photos".

---

### Task 2: The table that says which box has which photo

It is keyed by registration number with **no foreign key**, because product ids differ between local and Cloud SQL (Biogesic is 6886 locally, 3496 live) and a rebuild must leave it alone. Registration numbers are unique across the Philippine and Singapore registers today (29,422 rows, 29,422 distinct).

**Files:**
- Modify: `medguard-api/db/schema.sql`, `medguard-api/db/grants.sql`, `medguard-api/db/fingerprint.sql`
- Test: `medguard-api/test/integration-accounts.test.js`

**Interfaces:**
- Produces: `medguard.product_photos (ref TEXT PRIMARY KEY, object_path TEXT NOT NULL, credit TEXT NOT NULL, uploaded_by TEXT NOT NULL, uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now())`.

- [ ] **Step 1: Write the failing integration test**

`test('product_photos is the administrator\'s: the API login can write it, and it hangs on no reference row')`: as `medguard_app`, insert, update and delete a row; then `information_schema.table_constraints` shows no `FOREIGN KEY` on the table.

- [ ] **Step 2: Run it to see it fail**

Run: `npm test` in `medguard-api`, with `DB_NAME` set as that test file's other tests need.
Expected: FAIL with `relation "medguard.product_photos" does not exist`.

- [ ] **Step 3: Add the table, its grant and its count**

`schema.sql`: `CREATE TABLE IF NOT EXISTS`, owner `postgres`, with a comment saying why there is no foreign key. `grants.sql`: `REVOKE ALL`, then `GRANT SELECT, INSERT, UPDATE, DELETE` to `medguard_app`, as `domain_blocks` does. `fingerprint.sql`: a `product_photos` row in the `acct` list, not among the reference hashes.

- [ ] **Step 4: Apply it locally and run the test**

Save the output of `fingerprint.sql` first. Run `npm run db:schema`, then the test, then the fingerprint again.
Expected: the test passes, and every reference row of the fingerprint is unchanged.

- [ ] **Step 5: Commit**

---

### Task 3: The API

**Files:**
- Create: `medguard-api/src/services/photos.js`, `medguard-api/src/routes/photos.js`, `medguard-api/test/photos.test.js`
- Modify: `medguard-api/src/config/index.js`, `medguard-api/src/app.js`, `medguard-api/test/helper.js`, `medguard-api/test/api.test.js`, `medguard-api/src/routes/public.js` (export `publicRateLimit`), `medguard-api/openapi.json` (generated)

**Interfaces:**
- Consumes: `product_photos` from Task 2; the URL form from Task 1.
- Produces, for Tasks 4 and 5:
  - `GET /api/public/photos`, no auth, `publicRateLimit`: `{ success, data: [{ ref, url, credit }] }`.
  - `GET /api/admin/photos`, `authenticateAdmin`: `{ success, data: [{ ref, url, credit, uploadedAt, brand, productId, presentation }] }`, newest first.
  - `POST /api/admin/photos`, `authenticateAdmin`, `bodyLimit: 3145728`, body `{ ref: string 1–64, credit: string 3–200, image: base64 string, maxLength 2800000 }`: `{ success, data: { ref, url, credit, uploadedAt } }`.
  - `DELETE /api/admin/photos?ref=<ref>`, `authenticateAdmin`: `{ success: true }`.
- Service signatures:
  - `photoUrl(bucketName: string, objectPath: string): string`
  - `listPhotos(pg, bucketName): Promise<Array>` and `listPhotosForAdmin(pg, bucketName): Promise<Array>`
  - `savePhoto(pg, bucket, { ref, credit, image: Buffer, adminUid, log }): Promise<row | null>`, null for a ref that isn't an `fda-ph` or `hsa` registration. It stores the object, then calls `publishObject`.
  - `publishObject(db, bucket, { ref, objectPath, credit, adminUid, log }): Promise<row>`, the upsert and the old object's clean-up. `db` is anything with `query`, so Phase 2 can run it in a transaction.
  - `removePhoto(pg, bucket, { ref, log }): Promise<boolean>`
- Plugin options: `photoRoutes(fastify, { bucketName = config.photos.bucket, getBucket })`. The default `getBucket` imports `firebase-admin/storage` only when first needed. `config.photos.bucket` reads `PHOTOS_BUCKET`, null when unset. `buildApp(…, { admin, photos })` passes `photos` through, so tests stub `{ bucketName: 'test-bucket', getBucket: async () => stub }`.

- [ ] **Step 1: Write the failing tests in `test/photos.test.js`**

Use a recording `query` and a stub bucket whose `file(path)` records `save` and `delete` calls.

```js
test('photoUrl escapes the slash', () => assert.equal(
  photoUrl('b', 'medicine-photos/a.jpg'),
  'https://firebasestorage.googleapis.com/v0/b/b/o/medicine-photos%2Fa.jpg?alt=media'));
```

One test each, with these names and assertions:

- `the public list gives ref, url and credit, and never who uploaded it`: no `uploaded_by` or `object_path` key in the response.
- `with no bucket set, the lists are empty and a write answers 501`
- `a write needs the administrator`: 401 with no token, 403 for an approved professional, on both POST and DELETE. Also add both routes to the refusal list at `api.test.js:766`.
- `what is not a JPEG is refused`: `image` decoding to `GIF89a` answers 400 and nothing is saved.
- `an unknown or US registration is 404`: nothing is saved.
- `a credit of spaces is refused`: 400 (`trimBody` runs before the schema).
- `a body over the limit is refused`: 413.
- `a new photo is stored under a fresh name, as a year-long immutable JPEG`: path matches `^medicine-photos/[0-9a-f-]{36}\.jpg$`, with `contentType: 'image/jpeg'`, `resumable: false` and that `cacheControl`.
- `a replacement deletes the old object only after the row points at the new one`: call order is save, upsert, delete of the old path.
- `if the row can't be written, the new object goes and the old one stays`: the upsert throws, the new path is deleted, the old path is not, and the response is an error.
- `if the old object can't be deleted, the replacement still succeeds`: 200 and a logged warning.
- `if storage refuses, no row is written`: `save` throws, the response is 502 `The photo could not be stored. Try again.`, and there is no upsert.
- `removing deletes the row, then the object`: order is DELETE statement, then object delete. An unknown ref is 404.
- `a registration number with spaces and brackets survives the query string`: `DELETE /api/admin/photos?ref=DR-XY24987%20(For%20Export%20Only)` reaches the service as `DR-XY24987 (For Export Only)`.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/photos.test.js` in `medguard-api`.
Expected: FAIL, because `../src/services/photos.js` is not found.

- [ ] **Step 3: Implement the service and routes**

- Follow `routes/admin.js` for schemas and `commonErrors`, and use a `403` `forbidden` response schema. The response schema is the boundary of what leaves.
- `isJpeg(buffer)` checks the first three bytes are `FF D8 FF`.
- The upsert is one statement that also returns the old path, because Postgres 17 can't return old values:

```sql
WITH old AS (SELECT object_path FROM medguard.product_photos WHERE ref = $1)
INSERT INTO medguard.product_photos (ref, object_path, credit, uploaded_by)
VALUES ($1, $2, $3, $4)
ON CONFLICT (ref) DO UPDATE SET object_path = EXCLUDED.object_path, credit = EXCLUDED.credit,
  uploaded_by = EXCLUDED.uploaded_by, uploaded_at = now()
RETURNING ref, credit, uploaded_at, (SELECT object_path FROM old) AS old_path
```

- `listPhotosForAdmin` left-joins `product_registrations` and `products`, so a photo whose registration has left the register still shows and can be removed.
- `listPhotos` returns every row. Add `// ponytail: the whole list each time; filter by refs if it reaches thousands of rows.`
- Register the plugin in `app.js` and `helper.js`.

- [ ] **Step 4: Run the tests and regenerate the spec**

Run: `npm test`, then `npm run openapi`.
Expected: all pass, with `openapi.json` showing only the four new routes.

- [ ] **Step 5: Commit**

---

### Task 4: The photo on the Brand page

**Files:**
- Create: `medguard/src/components/BoxPhoto.vue`, `medguard/src/components/BoxPhoto.test.js`
- Modify: `medguard/src/views/BrandView.vue` (the `.reg` block, about line 88; `load`, about line 179), `medguard/src/views/BrandView.test.js`, `medguard/src/views/FaqView.vue`, `medguard/src/views/AboutView.vue`

**Interfaces:**
- Consumes: `GET /api/public/photos`.
- Produces: `<BoxPhoto :url :credit :name />`, where `name` is the words after "Box of" in the alt text. Task 5 reuses it.

- [ ] **Step 1: Write the failing tests**

- `BoxPhoto`: the image has `alt="Box of Biogesic, 500 mg Tablet"`, `loading="lazy"`, width and height set; it sits in a link to the full image opening in a new tab with `rel="noopener noreferrer"`; the caption reads `Example packaging; it may differ. Photo: MedGuard`.
- `BoxPhoto`: `a photo that fails to load takes its caption with it`: firing `error` on the image leaves nothing rendered.
- `BrandView`: `a box with a photo shows it, and a box without one shows none`, including while the box's details are folded.
- `BrandView`: `the page reads as normal when the photo list fails`: `api.get('/api/public/photos')` rejects, the boxes still render, and there is no failure state.
- `BrandView`: `the photo list is not waited for`: the page renders while that request is still pending.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run test -- BoxPhoto BrandView` in `medguard`.
Expected: FAIL, because `BoxPhoto.vue` does not exist.

- [ ] **Step 3: Implement**

- `BrandView` makes the request separately from the product, and catches its failure silently, because a photo is an extra.
- The image is 120 px square with `object-fit: contain`, on `--surface-panel`, with a radius token and `--space-*` gaps. It goes straight after `.reg-head`.
- A photo never changes a list's order.
- FAQ, a new fold after "Does “registered” mean a pharmacy has it?", titled "Why do some boxes have a photo?": a photo shows an example of that box so it can be recognised; only some boxes have one, and having one says nothing about how good or common a medicine is; the box in hand may look different, so read its label.
- About: one sentence saying box photos are examples, each credited beside it.

- [ ] **Step 4: Run the website's tests**

Run: `VITE_FIREBASE_API_KEY= npm run test`, then `npm run lint`, in `medguard`.
Expected: all pass, `style-rules.test.js` included.

- [ ] **Step 5: Commit**

---

### Task 5: The admin page

**Files:**
- Create: `medguard/src/util/photoFile.js`, `medguard/src/util/photoFile.test.js`, `medguard/src/views/AdminPhotosView.vue`, `medguard/src/views/AdminPhotosView.test.js`
- Modify: `medguard/src/router/index.js` (beside `/admin`, line 113), `medguard/src/views/AdminView.vue` (a link, "Box photos")

**Interfaces:**
- Consumes: the three admin routes from Task 3, `BoxPhoto` from Task 4, `useDrugSearch({ endpoint: '/api/public/drugs' })`, `DrugSearchField`, `productIdOf` from `util/selection`, `failureWords` from `util/states`, `api.get/post/del`.
- Produces: route `/admin/photos`, meta `{ requiresAuth: true, requiresAdmin: true, section: '/account', back: { to: '/admin', label: 'Admin' } }`.
- `prepareBoxPhoto(file: File): Promise<string>` resolves to base64 with no `data:` prefix, and rejects with an error whose `code` is `'unreadable'`.

- [ ] **Step 1: Write the failing tests**

`photoFile.test.js`, stubbing `createImageBitmap` and the canvas, which jsdom lacks:

- `a large photo comes down to 1200 px on its long side`: 4000×3000 gives a canvas of 1200×900, and 800×600 stays 800×600.
- `a transparent image gets a white background`: the canvas is filled before drawing.
- `it asks for a JPEG at 0.85 and returns bare base64`: `toBlob` is called with `'image/jpeg', 0.85`.
- `a file the browser can't read rejects as unreadable`: `createImageBitmap` rejects, so `code` is `'unreadable'`.

`AdminPhotosView.test.js`, mocking `api` as `AdminView.test.js` does:

- `it lists the photos so far, with their brand and a count`
- `picking a generic says to pick a brand`: the words `Pick a brand: a photo belongs to one box.`, and no product request.
- `picking a brand lists every box with its registration number`
- `Save stays off until there is a file and a credit, and says why`: the owner wants errors visible, so a credit of 1 or 2 characters shows a message under the field.
- `saving posts ref, credit and image, then shows the photo without a reload`
- `an unreadable file says so and sends nothing`: the words `This image could not be read. Use a JPEG or PNG.`, and no `api.post`.
- `removing asks first, then deletes by the encoded number`: with `DR-XY24987 (For Export Only)`, it calls `api.del('/api/admin/photos?ref=DR-XY24987%20(For%20Export%20Only)')`. It confirms the way `AdminView`'s revoke does.
- `a failed save shows the API's words and keeps the old photo`: uses `failureWords`.

Add to the router's tests that `/admin/photos` sends a non-admin to Home, as `/admin` does.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run test -- photoFile AdminPhotosView` in `medguard`.
Expected: FAIL, because the files don't exist.

- [ ] **Step 3: Implement `prepareBoxPhoto`**

`createImageBitmap(file)` respects a photo's EXIF orientation. Then scale, fill white, draw, `toBlob`, read as a data URL, strip the prefix and `close()` the bitmap. Use JPEG rather than WebP, because Safari's canvas can't write WebP and silently gives a PNG.

- [ ] **Step 4: Implement the page**

Top to bottom: `PageHeader` "Box photos"; the search; the picked brand's boxes, each with its strength and form, its registration number (so it can be matched against the box in hand), its `BoxPhoto` if it has one, then a file input (`accept="image/*"`), a credit field defaulting to `Photo: MedGuard` with the hint `Who took it, or where it is from and its licence`, Save, and Remove if it has a photo. Below that, "Photos so far" with its count. Use `.btn-primary`, `.btn-quiet` and `.btn-danger-ghost`.

- [ ] **Step 5: Run the website's tests**

Run: `VITE_FIREBASE_API_KEY= npm run test`, then `npm run lint`.
Expected: all pass.

- [ ] **Step 6: Commit**

---

### Task 6: See it work on the local stack

No model call. It needs a real admin account, and the demo account isn't one on live, so make it one locally only. Stop both servers when done.

- [ ] **Step 1: Start the API as an administrator for this run only**

Read the demo account's `firebase_uid` from local `medguard.app_users`. In the shell only, not in `.env`, set `ADMIN_UIDS` to it and `PHOTOS_BUCKET=medguard-501507.firebasestorage.app`, then start the API and Vite. Sign in through the page with the short-lived script (memory: `demo-account-testing`).
Expected: `/api/auth/me` says `isAdmin: true`. `isAdmin` also needs a verified email and a password sign-in. If it says false, stop and ask the owner to run the rest with their account.

- [ ] **Step 2: Add, change and remove a real photo on a Brand page**

Use a real phone JPEG with location data and an odd registration number if one is to hand.
Expected, each checked:

- The photo appears on the admin page and on that Brand page after a reload.
- The stored object has no `Exif` marker and no `GPS` bytes (`gcloud storage cat` into a scratchpad file and search it), is upright, and is at most 1200 px.
- Replacing it leaves one object in `medicine-photos/`.
- Removing it leaves none: `gcloud storage ls gs://medguard-501507.firebasestorage.app/medicine-photos/ --project medguard-501507`.

- [ ] **Step 3: Check the layouts**

At 320, 768 and 1440 px, on both pages: no sideways scrolling, nothing overlapping, keyboard reaches every control, no console errors. Open a screenshot on screen for the owner with `Start-Process`, because the terminal doesn't show them. The owner has not seen this design, so ask for their reaction here.

- [ ] **Step 4: Stop both servers**

`TaskStop` kills only the npm wrapper on Windows. Find each process by port, confirm it is ours, then `Stop-Process`, and confirm the ports are closed.

---

### Task 7: Docs, PR and release

- [ ] **Step 1: Update the docs**

- `medguard-api/CLAUDE.md`: table, routes, `PHOTOS_BUCKET`, why no foreign key, why the product record stays out of it.
- `medguard/CLAUDE.md`: `/admin/photos`, `BoxPhoto`, `photoFile`.
- `docs/audit/report-notes.md`: what was built, and why photos of real boxes rather than downloaded ones.
- `docs/audit/README.md`: a line for this plan.

- [ ] **Step 2: Push and open the PR into `develop`, once the owner agrees**

Say what the PR body must: nothing shows until a photo is uploaded, and removing one is immediate. Wait for the checks, then the owner's merge. Check the PR's state when told it is merged.

- [ ] **Step 3: Release, once the owner says so**

PR `develop` to `main`, owner merges, then from a clean checkout of `main`, in this order, each checked before the next:

1. Cloud SQL: back up to `medguard-501507-db-backups` as `medguard-YYYY-MM-DD-pre-photos.sql.gz`, then `npm run db:schema` through a guarded script (memory: `cloud-sql-operations`; auto mode blocks this write, so offer the owner the command). Reference fingerprint rows must be unchanged.
2. API: `gcloud run deploy medguard-api --source . --region asia-southeast1 --project medguard-501507 --quiet --update-env-vars PHOTOS_BUCKET=medguard-501507.firebasestorage.app`. Use `--update-env-vars`, never `--set-env-vars`, which would wipe `ADMIN_UIDS` and the rest. Then `GET /api/public/photos` answers 200 with `[]`, and POST with no token answers 401.
3. Website: `firebase deploy --only hosting,storage --project medguard-501507 --non-interactive` after `npm run build`. Allow a moment before reading the live bundle: on 2026-11-05 a check straight after the deploy still saw the old page and reported a false failure, so retry for up to a minute.

Rollback: API `medguard-api-00025-847`, website the previous Firebase Hosting version (`index-nU7u65dS.js`). Nothing else changed.

- [ ] **Step 4: The owner's first real upload**

The demo account isn't an admin on live, so only the owner can do this, and it is the first real test of `/admin` too. Afterwards, read the Brand page with no account. Then record the release under Releases in `docs/audit/deployments.md`.

---

## Phase 2: professionals send, the administrator reviews

Starts only after Phase 1 is live and the owner's first upload has worked.

**Review Focus for Phase 2:**

1. A photo waiting for review: nobody without the administrator's token can reach it, and it isn't in `/api/public/photos` until approved. Tests in Task 8, checked with `curl` in Task 10.
2. The shared demo login, or a work-email account with no licence number: refused with 403 although it holds the professional tier. Tests in Task 8.
3. A sender at their limit: the 11th photo of the day answers 429 and stores nothing, and a failed upload doesn't use up an allowance. Tests in Task 8.
4. A photo showing a patient's label: rejecting it deletes the image at once, and deleting the sender's account deletes their waiting photos. Tests in Task 8.
5. Approve pressed twice, or in two tabs: the second answers 409 and makes no second copy. Test in Task 8.
6. From the review of Phase 1: `publishObject` deletes the old object itself, so Task 8's transaction can roll back onto a row naming a deleted object, once a box gains a photo between sending and approval. Have it return `old_path`, and delete after the commit.
7. From the review of Phase 1: the server checks only a JPEG's first three bytes. The 1200 px limit, the upright photo and the removal of GPS all happen in the sender's browser, so a crafted request from an approved professional keeps its location data, which a reviewer looking at the picture won't see. Decide before Task 8 whether the server re-encodes.
8. From the review of Phase 1: a failed clean-up on Remove answers success and only logs a warning, leaving the object public at its URL. That matters more once a photo can show a patient's label, so the administrator needs telling.

### Task 8: The API for sending and reviewing

**Files:**
- Create: `medguard-api/src/services/photoSubmissions.js`, `medguard-api/src/routes/photoSubmissions.js`, `medguard-api/test/photoSubmissions.test.js`
- Modify: `medguard-api/db/schema.sql`, `medguard-api/db/grants.sql`, `medguard-api/db/fingerprint.sql`, `medguard-api/src/config/index.js`, `medguard-api/src/app.js`, `medguard-api/test/helper.js`, `medguard-api/src/routes/auth.js` (`/api/auth/me`), `medguard-api/src/routes/me.js` (`DELETE /api/me`), `medguard-api/test/integration-accounts.test.js`, `medguard-api/openapi.json` (generated)

**Interfaces:**
- Consumes: `publishObject`, `isJpeg` and `getBucket` from Task 3.
- Table:

```sql
CREATE TABLE IF NOT EXISTS medguard.photo_submissions (
  submission_id BIGSERIAL PRIMARY KEY,
  ref TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES medguard.app_users(user_id) ON DELETE CASCADE,
  object_path TEXT,  -- NULL once the private object is gone
  status VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT, decided_at TIMESTAMPTZ, decision_reason TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS photo_submissions_one_waiting ON medguard.photo_submissions (ref) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS photo_submissions_by_day ON medguard.photo_submissions (user_id, submitted_at);
```

- Private objects: `photo-submissions/<uuid>.jpg`. The bucket's rules from Task 1 match nothing there, so they need no change.
- Config: `PHOTO_DAILY_MAX` (default 10, per account per rolling day, counted in the database because the API scales to zero), `PHOTO_RATE_MAX` (default 5 a minute, keyed on a hash of the bearer token as `chatRateLimit` does), `PHOTO_BLOCKED_DOMAINS` (default `medguard.demo`).
- `canSendPhotos(application, email, blockedDomains): boolean`, pure: `status === 'approved'`, a non-empty `licence_no`, and an email domain not in the list.
- Routes:
  - `POST /api/me/photo-submissions`, `authenticatePharmacist`, `bodyLimit: 3145728`, body `{ ref, image, confirmed: { const: true } }`: `{ success, data: { submissionId, status: 'pending' } }`.
  - `GET /api/me/photo-submissions`, `authenticate`: the caller's own, `[{ ref, brand, presentation, status, reason, submittedAt }]`, newest first.
  - `GET /api/admin/photo-submissions`, `authenticateAdmin`: waiting, oldest first, `[{ submissionId, ref, brand, productId, presentation, submittedAt, fullName, profession, licenceNo }]`.
  - `GET /api/admin/photo-submissions/:id/image`, `authenticateAdmin`: `{ success, data: { image } }`, base64.
  - `POST /api/admin/photo-submissions/:id/approve` and `/reject`, `authenticateAdmin`; reject's body is `{ reason }`, at most 200 characters.
  - `/api/auth/me` gains `canSendPhotos: boolean`.

- [ ] **Step 1: Write the failing tests**

- `canSendPhotos`: true for an approved application with a licence; false for pending, for rejected, for no licence, for no application, and for an `@medguard.demo` email with a licence.
- `sending needs a checked licence`: 401 with no token, 403 for a patient, and 403 `Sending photos needs an approved account with a PRC licence number.` for a professional failing `canSendPhotos`.
- `the unticked confirmation is refused`: `confirmed: false` answers 400 and stores nothing.
- `what is not a JPEG is refused`, and `an unknown or US registration is 404`.
- `a sent photo goes to the private path`: path matches `^photo-submissions/[0-9a-f-]{36}\.jpg$`, and nothing touches `medicine-photos/` or `product_photos`.
- `one photo waits per box`: a unique violation answers 409 `A photo of this box is already waiting for review.`; a box with a published photo answers 409 `This box already has a photo.`
- `the limit counts the last day`: at the limit it answers 429 `You have sent today's limit of photos. Try again tomorrow.` with no object stored.
- `a failed upload uses no allowance`: the row is inserted first, `save` throws, the row is deleted, and the response is 502.
- `the burst limit is keyed on the token`: the sixth request in a minute answers 429.
- `a person sees only their own photos`
- `the review routes are the administrator's`: 401 and 403 on all four, including for an approved professional.
- `approving copies to the public path, publishes and cleans up`: in order, copy, transaction with `publishObject` and the status update, delete the private object. The credit is `Photo: MedGuard contributor`.
- `if publishing fails, the copy goes and the photo keeps waiting`: rollback, copy deleted, private object kept.
- `approving twice answers 409 and copies nothing`
- `rejecting deletes the image at once and keeps the reason`: `object_path` is NULL, and the status and reason are saved.
- `deleting an account deletes its waiting photos`: `DELETE /api/me` removes those objects, and a storage failure is logged without stopping the deletion. A published photo stays.
- `/api/auth/me says whether this account can send`

In `integration-accounts.test.js`: `medguard_app` can write the table, the unique index refuses a second waiting photo for a box, and deleting the account removes its rows.

- [ ] **Step 2: Run them to see them fail**

Run: `node --test test/photoSubmissions.test.js` in `medguard-api`.
Expected: FAIL, because the service file is not found.

- [ ] **Step 3: Add the table and apply it locally**

Grants as in Task 2, `photo_submissions` in the `acct` list, then `npm run db:schema`.
Expected: every reference row of the fingerprint is unchanged.

- [ ] **Step 4: Implement**

The insert is one statement, with the object name made first:

```sql
INSERT INTO medguard.photo_submissions (ref, user_id, object_path)
SELECT $1, $2, $3
 WHERE (SELECT count(*) FROM medguard.photo_submissions
         WHERE user_id = $2 AND submitted_at > now() - interval '1 day') < $4
RETURNING submission_id
```

No row means the limit was reached. Two requests at once could slip past by one; the burst limit keeps that small. Add a `ponytail:` comment saying so. Run approve's transaction the way `decide` in `services/admin.js` does. Copy with `file.copy()`, then set the year-long `cacheControl` on the copy.

- [ ] **Step 5: Run the tests and regenerate the spec**

Run: `npm test`, then `npm run openapi`.
Expected: all pass, with only the new routes and `canSendPhotos` in the diff.

- [ ] **Step 6: Commit**

---

### Task 9: Sending and reviewing on the website

**Files:**
- Create: `medguard/src/components/SendBoxPhoto.vue`, `medguard/src/components/SendBoxPhoto.test.js`
- Modify: `medguard/src/views/BrandView.vue`, `medguard/src/views/AdminPhotosView.vue`, `medguard/src/views/AdminView.vue`, `medguard/src/views/AccountView.vue`, `medguard/src/stores/store.js`, `medguard/src/views/PrivacyView.vue`, `medguard/src/views/TermsView.vue`, `medguard/src/views/FaqView.vue`, and their tests

**Interfaces:**
- Consumes: Task 8's routes, `prepareBoxPhoto`, `BoxPhoto`, `failureWords`.
- Produces: `authStore.canSendPhotos`; `<SendBoxPhoto :reference="r.ref" :name="…" />`.

- [ ] **Step 1: Write the failing tests**

- `SendBoxPhoto`: `Send stays off until there is a file and the box is ticked`.
- `SendBoxPhoto`: the tick box reads `I took this photo, it shows no patient's details, and MedGuard may show it on this site.`, and the hint names the number: `Check the number on the box is DR-XY24987.`
- `SendBoxPhoto`: `sending posts ref, image and confirmed`, then shows `Thanks. It will appear here once it has been reviewed.`
- `SendBoxPhoto`: `the API's refusal is shown`, for the 409 and 429 words through `failureWords`. An unreadable file says so and sends nothing.
- `BrandView`: `only someone who can send sees the button, and only on a box with no photo`: `Add a photo of this box`. Not shown to a visitor, a patient, or a professional with `canSendPhotos` false.
- `AdminPhotosView`: `each waiting photo shows its box, its number and who sent it`, with the checklist `Check the number on the box matches, and that no patient's details, prices or faces show.`
- `AdminPhotosView`: `approving moves it to the photos so far`, and `rejecting asks for an optional reason, then removes it`.
- `AccountView`: `a person's sent photos show their status and any reason`, and the section is absent for someone who has sent none.

- [ ] **Step 2: Run them to see them fail**

Run: `npm run test -- SendBoxPhoto AdminPhotosView AccountView BrandView` in `medguard`.
Expected: FAIL, because `SendBoxPhoto.vue` does not exist.

- [ ] **Step 3: Implement**

- The waiting image loads from the admin route as a `data:image/jpeg;base64,` URL, one request per photo.
- `AdminView`'s "Box photos" link shows how many are waiting.
- Privacy, beside the paragraph on applications: if a professional sends a photo, MedGuard keeps it until it is reviewed and deletes it if it isn't used; it keeps which account sent it, the date and the decision; a photo in use shows no name, and stays if that account is deleted.
- Terms: a sender confirms they took the photo, that it shows no patient's details, and that MedGuard may show it.
- FAQ, under the photo question: who can send one, and that each is reviewed first.

- [ ] **Step 4: Run the website's tests**

Run: `VITE_FIREBASE_API_KEY= npm run test`, then `npm run lint`.
Expected: all pass.

- [ ] **Step 5: See it work on the local stack**

As in Task 6, with `PHOTO_BLOCKED_DOMAINS=` set empty in the shell so the demo account can send locally. Send a photo from a Brand page, see it waiting, reject it and confirm the object is gone, send again, approve it, and see it on the Brand page with no account. Then the same at 320, 768 and 1440 px with no console errors, a screenshot opened for the owner, and both servers stopped.

- [ ] **Step 6: Commit**

---

### Task 10: Docs, PR and release of Phase 2

- [ ] **Step 1: Update the docs**

`medguard-api/CLAUDE.md`, `medguard/CLAUDE.md` and `docs/audit/report-notes.md`, including who may send and why, and what happens to a sender's data.

- [ ] **Step 2: PR into `develop`, then release, each once the owner says so**

As in Task 7: Cloud SQL backup and `db:schema`, then the API with `--update-env-vars` only if a limit is changing, then the website. Rollback is the Phase 1 revisions recorded in `docs/audit/deployments.md`.

- [ ] **Step 3: Prove it on live**

- With the demo account: `POST /api/me/photo-submissions` answers 403.
- A real professional account, applied through the live form and approved by the owner on real `/admin`, sends a photo. This also settles the Apply and `/admin` checks still owed.
- While it waits, the private object answers 403 with `curl` and no credentials, and `/api/public/photos` doesn't list it.
- The owner approves it, and it shows on the Brand page.

Then record the release under Releases in `docs/audit/deployments.md`.

---

### Task 11: The photos (owner, pharmacists and, after Phase 2, professionals)

Target: at least 20, up to 50, each added through the live page.

- [ ] **Step 1: Take each photo to these rules**

The front of the box, flat and square-on, with the name and strength readable, on a plain background. No hands, receipts, price tags, faces or addresses. **Match the registration number printed on the box to the number on the admin page before saving**, because that is what makes the photo the right one.

- [ ] **Step 2: Fill in the credit**

`Photo: MedGuard` for our own. For anything else, the source and its licence.

- [ ] **Step 3: Count them**

Run: `curl -s https://medguard-api-807470056955.asia-southeast1.run.app/api/public/photos`
Expected: at least 20 rows.

**Timing (owner confirmed, 2026-11-05):** Phase 1 live by 11 November, so the owner has days to upload before the demo on 14 November. Phase 2 goes live before the demo only if Phase 1 is live and working by then, and otherwise after it. A partial set is safe, since a box with no photo looks as it does today.

**Candidate brands.** These 44 have a Philippine Brand page in the local database, with their number of boxes on record. The names come from Claude's general knowledge, not sales data, so the pharmacists should swap freely. With more than one box per brand, 50 photos is reachable.

Advil 2, Alaxan 1, Allerkid 2, Amoxil 1, Antamin 2, Asmalin 4, Aspilets 1, Bactroban 1, Betadine 13, Bioflu 3, Biogesic 11, Bonamine 2, Calpol 7, Canesten 5, Ceelin 2, Claritin 1, Cozaar 2, Crestor 4, Decolgen 2, Diatabs 1, Disudrin 3, Dolfenal 2, Flanax 3, Fluimucil 7, Glucophage 1, Hivent 1, Imodium 1, Kremil-S 1, Lipitor 4, Losec 2, Medicol 1, Micardis 4, Nafarin-A 1, Neozep 2, Nexium 2, Norvasc 4, Plavix 2, Ponstan 1, Poten-cee 5, Tempra 11, Terramycin 1, Tuseran 1, Tylenol 1, Ventolin 1.

**No Brand page under that exact name, so no box to attach a photo to yet:** Solmux, Panadol, Buscopan, Centrum, Augmentin, Enervon, Berocca, Strepsils, Bactidol, Robitussin, Gaviscon, Neurobion and others. Solmux is one MedGuard holds back on purpose; the rest weren't investigated.
