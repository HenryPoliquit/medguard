# Brand page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public page per product (`/brands/:id`) showing what that box is: brand, country, ingredients, forms and strengths, formulary listing, the register's own details (registration number, dates, holder, manufacturer, importer, packaging), and for a Philippine product a link to its own package insert or leaflet as the FDA publishes it.

**Architecture:** A re-harvest of the Philippine register (Task 0) keeps the fields the harvest used to drop and each registration's insert or leaflet link. The three importers then read the register fields they drop today. They carry them on each product candidate as `registrations`, `partitionProducts` passes them through, and a new `syncRegistrations` writes a new reference table `product_registrations` beside `syncPresentations`. `GET /api/public/products/:id` adds `registrations` and `sameBrand`; a new `BrandView.vue` renders them.

**Tech Stack:** Postgres, Fastify 5 + node:test, Vue 3 + Vuetify + vitest.

**Spec:** `docs/audit/2026-10-29-brand-page-and-history-spec.md`

## Global Constraints

- Reference data is never written at runtime; the new table is written only by importers, and needs a line in `db/grants.sql` (SELECT for `medguard_app`) and a row in `db/fingerprint.sql`.
- Identity only: the brand page never reads `interactions` (a test pins it, as for `medicines.js`).
- A register value is shown as the register wrote it, NULL when absent, never guessed; dates are ISO in the API, "22 October 2026" on the page.
- Every product shows its country; the Philippines and Singapore say "registered", the US "sold" (`registeredIn`, `brandHeading` in `composables/usePublicDrugProfile.js`).
- Plain text rules from PR #51: no em dashes, British spelling, `--space-*` spacing only.
- A leaflet link comes from an outside feed, so it is https or it does not exist: the harvest drops anything else (`projectLeaflet`), and the page renders a link only when it starts with `https://`, with `target="_blank" rel="noopener noreferrer"`.
- MedGuard links a Philippine insert or leaflet and never reads anything out of it (spec §2: no fixed sections, some are scans).

## Review Focus

1. A product whose source lists it under several registration numbers (one Philippine brand, three strengths): every registration is listed, none dropped. Pinned in Task 1.
2. A retired product (on a shelf, no longer in the register): `/brands/:id` answers 404, as search and profiles ignore retired products. Pinned in Task 2.
3. A brand string shared by different products (Levitra is levetiracetam in the Philippines, vardenafil in the US): `sameBrand` lists the other products with their own ingredients, never merged. Pinned in Task 2.
4. A US product: no registration number exists; the page shows its RxNorm product codes as "RxNorm product", never an empty "Registration number" row. Pinned in Task 3.
5. An unknown or non-numeric id (`/brands/abc`): the page says it could not find that product, as the medicine page does. Pinned in Task 3.
6. A Philippine registration with several documents (DRP-8913-02 has three `PI_01` links): each is listed, numbered, none dropped; a registration with none shows no leaflet line, never "No package insert". Pinned in Tasks 1 and 3.
7. A product with several registrations (Artol, three strengths) lists each registration's own documents under it, never pooled. Pinned in Task 3.

---

### Task 0: Re-harvest the Philippine register with its details and leaflets

Branch `feature/phfda-leaflets`, started 2026-10-29.

**Files:**
- Modify: `medguard-api/db/phfda-normalise.js` (`projectRow` keeps `manufacturer`, `madeIn`, `importer`, `distributor`, `trader`, `packaging`, `category`, null when blank; new `projectLeaflet`, `attachLeaflets`)
- Modify: `medguard-api/db/phfda-harvest.js` (reads `cdrr_PIPIL` beside `cdrr`; a 200 without either array stops the run as a changed feed; each progress line keeps its leaflets; the merged rows get theirs attached)
- Modify: `medguard-api/db/data/phfda-products.json` (regenerated)
- Test: `test/phfda-normalise.test.js`, `test/phfda-harvest.test.js`

**Interfaces:**
- Produces: each row of `phfda-products.json` gains the seven fields, and `leaflets: { version, link }[]` when the portal publishes any for its registration (by version, then link; absent otherwise).

- [x] **Step 1: Failing tests**: the projection keeps the new fields; a non-https link (`javascript:`, `http:`, null) is dropped; leaflets attach once each by registration and the rest are counted; a leaflet from one search reaches a registration found by another; a 200 with no leaflet array stops the run.
- [x] **Step 2: Implement**; `node --test test/phfda-normalise.test.js test/phfda-harvest.test.js` passes (39).
- [ ] **Step 3: Run** `npm run db:phfda-harvest` (2,587 terms, about 14 hours, resumable; started 2026-10-29).
- [ ] **Step 4: Read the diff** before committing: rows added and gone since 2026-10-22, the per-term counts it prints (a round number would suggest a cap), and the leaflet count against the 23% sampled. Then `npm run db:phfda -- --dry-run` and `npm run db:rebuild`; record the product and held-back counts that moved, for CLAUDE.md and `data-provenance.md`.
- [ ] **Step 5: Commit** `git commit -m "Re-harvest the Philippine register with its details and leaflets"`

### Task 1: Store registrations

**Files:**
- Modify: `medguard-api/db/schema.sql` (new table after `product_presentations`), `db/grants.sql`, `db/fingerprint.sql`
- Modify: `medguard-api/db/products.js` (`partitionProducts`, new `syncRegistrations`)
- Modify: `medguard-api/db/phfda-normalise.js:344` (`productCandidates`), `db/hsa-normalise.js:248`, `db/import-rxnorm-products.js:100`, and the three importers' transactions (call `syncRegistrations` after `syncPresentations`)
- Test: `medguard-api/test/products.test.js`, `test/phfda-normalise.test.js`, `test/hsa-normalise.test.js`, `test/integration.test.js`

**Interfaces:**
- Consumes: the re-harvested `phfda-products.json` (Task 0).
- Produces: table `medguard.product_registrations (product_id INT FK ON DELETE CASCADE, ref TEXT NOT NULL, kind VARCHAR(20) NOT NULL CHECK (kind IN ('fda-ph','hsa','rxnorm')), holder TEXT, manufacturer TEXT, manufacturer_country TEXT, importer TEXT, distributor TEXT, trader TEXT, packaging TEXT, issued DATE, expires DATE, application TEXT, leaflets JSONB, PRIMARY KEY (product_id, ref))`. `leaflets` is the row's `[{ version, link }]` as harvested, NULL when none (Philippine rows only). The register's `category` stays in the file and is not stored: MedGuard's class comes from RxClass, and a second class on the page would contradict it.
- Produces: candidate field `registrations: { ref, kind, holder?, manufacturer?, manufacturerCountry?, importer?, distributor?, trader?, packaging?, issued?, expires?, application?, leaflets? }[]`, kept by `partitionProducts` on `complete` items.
- Produces: `syncRegistrations(client, { countryCode, source, products }) -> Promise<{ rows: number }>`, same contract as `syncPresentations` (replace this source's rows for live products, a retired product keeps its rows, one `ref` per product kept once).

- [ ] **Step 1: Write the failing unit tests**

```js
// test/products.test.js
test('partitionProducts keeps a candidate\'s registrations', () => {
  const { complete } = partitionProducts(
    [{ brand: 'Artol', ingredients: ['metoprolol'], presentations: null,
       registrations: [{ ref: 'DR-1', kind: 'fda-ph' }, { ref: 'DR-2', kind: 'fda-ph' }] }],
    new Map([['metoprolol', 7]]));
  assert.deepEqual(complete[0].registrations.map((r) => r.ref), ['DR-1', 'DR-2']);
});
// test/phfda-normalise.test.js: a row { reg: 'DR-3745', issued: '2025-05-25', expires: '2031-08-23',
// app: 'Renewal', manufacturer: 'Taro Pharmaceutical Industries Ltd.', madeIn: 'Israel',
// importer: 'A. Menarini Philippines, Inc.', distributor: null, trader: null,
// packaging: 'HDPE Bottle (with Polypropylene Cap) x 100’s', leaflets: [{ version: 'PI_01', link: 'https://…' }] }
// gives registrations [{ ref: 'DR-3745', kind: 'fda-ph', issued, expires, application: 'Renewal',
// manufacturer, manufacturerCountry: 'Israel', importer, packaging, leaflets }] (null fields left null)
// test/hsa-normalise.test.js: LicenceNo, Licenseholder, Manufacturer, Countryofmanufacturer, Approvaldate
// map to ref, holder, manufacturer, manufacturerCountry, issued (kind 'hsa'), each NULL when the cell is empty.
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd medguard-api; node --test test/products.test.js test/phfda-normalise.test.js test/hsa-normalise.test.js`
Expected: FAIL, `registrations` undefined.

- [ ] **Step 3: Implement** the table, the candidate fields (US: one registration per SBD rxcui of the product's set, `kind: 'rxnorm'`, no other fields), the pass-through, and `syncRegistrations`; add the table to `db/grants.sql` beside `product_presentations` and to `db/fingerprint.sql` hashed by brand, country and ref (drug ids differ between servers, as presentations do).

- [ ] **Step 4: Run unit tests, then rebuild and add the integration test**

```js
test('every live Philippine and Singapore product has its register number, every US one its RxNorm codes', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(`SELECT p.country_code, count(*) FILTER (WHERE r.product_id IS NULL)::int AS missing
    FROM medguard.products p LEFT JOIN medguard.product_registrations r USING (product_id)
    WHERE p.retired_at IS NULL GROUP BY 1`);
  for (const r of rows) assert.equal(r.missing, 0, r.country_code);
});
test('a Philippine brand registered several times keeps every registration', async (t) => { /* Artol: >= 2 refs */ });
```

Run: `npm run db:rebuild; npm test`
Expected: all pass; `db:rebuild` prints the registration count per source.

- [ ] **Step 5: Commit** `git commit -m "Keep each product's register details"`

### Task 2: The product endpoint returns registrations and same-brand products

**Files:**
- Modify: `medguard-api/src/services/drugs.js:371` (`getPublicProfile`, the `productId` branch)
- Modify: `medguard-api/src/routes/public.js:212` (response schema), regenerate `openapi.json` (`npm run openapi`)
- Test: `test/integration.test.js`, `test/api.test.js`

**Interfaces:**
- Consumes: `product_registrations` (Task 1).
- Produces: `GET /api/public/products/:id` adds `registrations: { ref, kind, holder, manufacturer, manufacturerCountry, importer, distributor, trader, packaging, issued, expires, application, leaflets }[]` (ref order; `leaflets` `{ version, link }[]` or null) and `sameBrand: { productId, countryCodes, ingredients: string[] }[]` (live products whose lowered brand equals this one's, any country, excluding itself), and `registerDate: string | null` (the source's harvest date: PH from `phfda-products.json`'s `harvested`, SG and US null).

- [ ] **Step 1: Failing tests**: Artol's profile has its registrations with `issued`/`expires`; a Levitra product's `sameBrand` names the other Levitra with its own ingredient; a retired product id answers 404; the service source has no `interactions` reference (`assert.doesNotMatch(src, /interactions/)` on the new query text).
- [ ] **Step 2: Run** `npm test`, expect the new tests to FAIL.
- [ ] **Step 3: Implement** two queries in the product branch; extend the route schema; `npm run openapi`.
- [ ] **Step 4: Run** `npm test`, expect PASS (CI checks `openapi.json` is regenerated).
- [ ] **Step 5: Commit** `git commit -m "Product profile carries its registrations and same-brand products"`

### Task 3: The brand page

**Files:**
- Create: `medguard/src/views/BrandView.vue`, `medguard/src/views/BrandView.test.js`
- Modify: `medguard/src/router/index.js` (route `/brands/:id`, name `brand`, title `Brand · MedGuard`, then the brand's name once loaded, as `MedicineView` does)
- Modify: `medguard/src/views/MedicineView.vue` (each brand in the brands list links to `/brands/<product_id>`), `MedicinesView.vue` (a brand search result opens its brand page, not its first ingredient's page), `CompareView.vue` (a product card gets "Brand details" linking to it)
- Modify: `CLAUDE.md` (routes list; Medicines section paragraph)

**Interfaces:**
- Consumes: `GET /api/public/products/:id` (Task 2); `groupForms` (`util/presentation.js`), `registeredIn` (`composables/usePublicDrugProfile.js`), `MedicineLink`, `EditorialHeader`, `PUBLIC_DISCLAIMER`.

Page content, top to bottom: eyebrow "Brand"; title the brand; the line `registeredIn(countryCodes)`; "Active ingredient(s)" each as a `MedicineLink`; "Forms and strengths" via `groupForms`; the formulary line (from the PNDF plan's `formularyLine`, or the existing "Listed in the Philippine National Drug Formulary" until that lands); "Registration" as a definition list per registration, labels by kind:
- `fda-ph`: "FDA registration number", "Issued", "Valid until", "Application", "Manufacturer", "Made in", "Importer", "Distributor", "Trader", "Packaging"; caption "FDA register as of {registerDate}". Under it, each leaflet as a link: "Package insert (Philippine FDA)" for a version starting `PI_`, "Patient information leaflet (Philippine FDA)" for `PIL_`, numbered when one registration has several of a kind ("Package insert 2 (Philippine FDA)"), new tab, `rel="noopener noreferrer"`, rendered only for an `https://` link. No leaflets, no line.
- `hsa`: "Licence number", "Licence holder", "Manufacturer", "Made in", "Approved".
- `rxnorm`: one row "RxNorm product" listing the codes.
A NULL field is left out, never shown empty. Then "Also on record under this name" from `sameBrand` (each with its country and ingredients, linking to its own brand page); a "Compare" link (`/compare?a=product:<id>`); `PUBLIC_DISCLAIMER`.

- [ ] **Step 1: Failing tests** (`BrandView.test.js`, `api.get` mocked): renders "FDA registration number" and "Valid until 5 June 2030" for an `fda-ph` registration; its `PI_01` leaflet renders as a "Package insert (Philippine FDA)" link with `target="_blank"` and `rel="noopener noreferrer"`, two `PI_01` documents as "Package insert" and "Package insert 2", and a `javascript:` link not at all; a registration with `leaflets: null` shows no leaflet line; a `rxnorm` registration shows "RxNorm product" and no "Registration number"; a NULL holder shows no "Licence holder" row; `sameBrand` items link to `/brands/<id>`; a 404 shows "We could not find that product." and a link to `/medicines`; the page text never contains "interaction".
- [ ] **Step 2: Run** `npx vitest run src/views/BrandView.test.js`, expect FAIL.
- [ ] **Step 3: Implement** the view, route and the three links.
- [ ] **Step 4: Run** `npx vitest run; npm run lint; npm run build`, expect PASS. Screenshot `/brands/<Artol's id>` and a US product locally at 1280 and 390 wide.
- [ ] **Step 5: Commit** `git commit -m "A page for each brand"`

### Release

Cloud SQL rebuild (new table, and the re-harvested Philippine register, which changes product counts), fingerprint equal to local including `product_registrations`, then the API, then the website (clients reading the new fields tolerate the old API, so either order is safe, but the page is empty without them). The re-harvest moves the Philippine figures in CLAUDE.md, `data-provenance.md` and `report-notes.md`; re-measure them with `db/pipeline-stats.js` rather than carrying the old ones.
