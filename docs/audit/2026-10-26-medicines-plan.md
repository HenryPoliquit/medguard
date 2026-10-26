# Medicines: a public encyclopedia — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A public Medicines section: a browse page of every medicine MedGuard holds and a page per medicine with its forms, brands by country, supply class and formulary listing; Check's findings and Compare's ingredients link to it.

**Architecture:** A new service `src/services/medicines.js` owns the one rule that folds DDInter's route entries into their base medicine (slug, section), and two public, identity-only endpoints serve the browse list and a medicine page. Two new lazy-loaded views render them; findings and Compare link by DDInter drug name, and the medicine page canonicalises its own address, so the route rule lives only in the API.

**Tech Stack:** Fastify 5 + node-postgres, node:test; Vue 3 + Vuetify + vue-router, vitest.

**Spec:** `docs/audit/2026-10-26-data-presentation-spec.md` §7 (and §6 item 3). Part 3 of 3. **Depends on** the Compare plan (presentation shape with `country` and `strengths`; `src/util/presentation.js`) and the Check plan being merged into `develop`.

## Global Constraints

- Branch `feature/medicines` from `develop` after the Check branch is merged.
- Public, unauthenticated, `publicRateLimit` (120/min); response schemas enforced; **no query in `medicines.js` reads `interactions`**, pinned by a test.
- No description text anywhere. Every word comes from a register, RxNorm, RxClass, DDInter or the PNDF.
- Route words (one list, `ROUTE_SECTIONS` in `medicines.js`): `topical`, `ophthalmic`, `nasal`, `otic`, `intramuscular`, `intravenous`, `subcutaneous`, `intravenous and subcutaneous`; DDInter's misspelt `topiclal` maps to `topical` (display only; stored names untouched). Every other bracket is a medicine of its own.
- One row per base medicine; its counts include its route entries' products.
- Brands national: "Registered in" (PH, SG), "Sold in" (US); supply class in the country's own words (`supplyLabel`), "Varies by preparation" when several.
- Medicines is a reading page (Fraunces for headings); lists and tables in Atkinson Hyperlegible Next; no severity colours; `@mdi/js` icons; shared classes and `EditorialHeader`, `ReferenceNote`.
- Each task ends green: `cd medguard-api && npm test`; `cd medguard && npm run test && npm run lint`.

## Review Focus

1. A base medicine DDInter lists only as route entries (Calcipotriol (topical); Human immunoglobulin G's four) → one page under the base name with only those sections, and a browse row. Test in Task 1.
2. Two bases that slugify alike → a test fails rather than one page hiding another. Test in Task 1 (integration: slugs unique).
3. A medicine with no product in any country (707 of them) → page still renders identity, says "No registered products on file" per country tab, never "not available". Test in Task 4.
4. A link from Check for "Diclofenac (topical)" → lands on `/medicines/diclofenac#topical`. Test in Task 3 and Task 6.
5. A held-back brand typed into the browse search (Solmux) → a held-back row with its reason, not "no results". Test in Task 5.

---

### Task 1: The route-folding rule and the browse list

**Files:**
- Create: `medguard-api/src/services/medicines.js`
- Test: `medguard-api/test/medicines.test.js` (unit), `medguard-api/test/integration.test.js`

**Interfaces:**
- Produces:
  - `ROUTE_SECTIONS: Record<string, string>` — bracket text (lower-case) → section id: the eight route words above, `'intravenous and subcutaneous' → 'intravenous-and-subcutaneous'`, `'topiclal' → 'topical'`.
  - `baseOf(drugName: string): { base: string, section: string | null }` — "Hydrocortisone (topical)" → `{ base: 'Hydrocortisone', section: 'topical' }`; "Human immunoglobulin G (intravenous)" → `{ base: 'Human immunoglobulin G', section: 'intravenous' }`; "Amphotericin B (liposomal)" → `{ base: 'Amphotericin B (liposomal)', section: null }`.
  - `slugOf(base: string): string` — lower-case, every run of non-alphanumerics → "-", trimmed of "-".
  - `listMedicines(pg, { country = null, letter = null, group = null, limit = 100, offset = 0 }): Promise<{ rows, total, counts: { PH, SG, US, ALL } }>` — `rows`: `{ slug, name, aliases: string[], className, classAtc, formulary: boolean, singles: number, combinations: number }` sorted by name (`COLLATE "C"` on lower-case); `country` filters to bases with a live product there (single or combination, any of its entries) and the product counts are that country's; with no country, counts are all countries'. `group` is the ATC first letter of the base's display class, or `'none'` for no class. `letter` is the base name's first letter.
  - Bases are computed in JS from one query over `drugs` plus per-drug, per-country product counts; the base's class, aliases and formulary flag come from the entry with no section, else the first entry by name.

- [ ] **Step 1: Write the failing unit tests** — `baseOf` on the three examples above plus `'Prilocaine (topiclal)'` → `{ base: 'Prilocaine', section: 'topical' }`, `'Heparin (flush)'` → section null; `slugOf('Human immunoglobulin G')` → `'human-immunoglobulin-g'`, `slugOf('Amphotericin B (liposomal)')` → `'amphotericin-b-liposomal'`.
- [ ] **Step 2: Write the failing integration tests** — `'every base medicine has its own slug'` (no two bases share one); `'Hydrocortisone is one row, its creams counted with it'` (`listMedicines(pg, { country: 'PH' })` has one Hydrocortisone row and no "Hydrocortisone (topical)" row, and its `singles` exceeds the plain drug's own single-product count); `'Calcipotriol appears under its base name'`; `'counts.ALL is the number of bases'`; `'medicines.js never reads interactions'` (read the file, assert no `interactions` table reference).
- [ ] **Step 3: Run** `npm test` → FAIL.
- [ ] **Step 4: Implement** `medicines.js` per Interfaces.
- [ ] **Step 5: Run** → PASS. Record the per-country base counts for the docs.
- [ ] **Step 6: Commit** — `git commit -m "services/medicines.js: one row per base medicine, route entries folded in"`

### Task 2: The medicine page's data

**Files:**
- Modify: `medguard-api/src/services/medicines.js`
- Test: `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes: Task 1's `baseOf`, `slugOf`; `PRESENTATIONS_SQL` shape from `drugs.js` (export it if not exported).
- Produces: `getMedicine(pg, key: string): Promise<Medicine | null>` where `key` is a slug **or** a DDInter drug name (case-insensitive). `Medicine`:
  ```
  { slug, name, aliases, classes: [{ atc_code, class_name }], formulary: boolean,
    requested: string | null,            // the section the key named, when it was a route entry
    sections: [{ section: string | null, drugName,
      formulary: boolean,
      countries: [{ country, supply: string[], singles, combinations,
        forms: [{ dosage_form, route, strengths: string[], products }],
        brands: [{ product_id, brand, presentations }],          // single-ingredient products
        combos: [{ product_id, brand, others: string[] }] }] }] }   // others: the other ingredients' DDInter names
  ```
  The plain section (`section: null`) first, then routes in `ROUTE_SECTIONS` order. `supply` is `drug_legal_status` codes for that drug and country.

- [ ] **Step 1: Write the failing tests** — `getMedicine(pg, 'acetaminophen')`: name Acetaminophen, aliases include Paracetamol, formulary true, PH country has `singles` 416, `combinations` 370, `supply` `['hr', 'otc', 'rx']`, forms include a tablet with strength "500 mg"; `getMedicine(pg, 'Hydrocortisone (topical)')` → slug `hydrocortisone`, `requested` `'topical'`, a section `'topical'`; `getMedicine(pg, 'no-such-medicine')` → null.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "getMedicine: a medicine's sections, forms, brands and combinations by country"`

### Task 3: Public endpoints

**Files:**
- Create: `medguard-api/src/routes/medicines.js` (registered beside `public.js` in the app; or add to `public.js` if the app registers routes by file — follow what `src/app.js` does)
- Test: `medguard-api/test/api.test.js`

**Interfaces:**
- Produces:
  - `GET /api/public/medicines?country=&letter=&group=&limit=&offset=` → `{ success, data: rows, total, counts }`. `country` ∈ PH, SG, US; `letter` one A–Z; `group` an ATC letter or `none`; `limit` ≤ 200.
  - `GET /api/public/medicines/:key` → `{ success, data: Medicine }` or 404 `{ success: false, error: 'Medicine not found' }`.
  - Both `publicRateLimit`, tag `Public`, descriptions saying identity only.

- [ ] **Step 1: Write the failing tests** — no token → 200; the response schema strips an injected `severity` field (stub service returns one, response lacks it); bad `country` → 400; unknown key → 404; the route file is in the "every route is rate-limited" check if one exists.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Public medicines endpoints: browse and one medicine, identity only"`

### Task 4: The medicine page

**Files:**
- Create: `medguard/src/views/MedicineView.vue`, `medguard/src/views/MedicineView.test.js`
- Modify: `medguard/src/router/index.js` (route `medicine`, path `/medicines/:key`, lazy, `meta.title` set from the loaded name)

**Interfaces:**
- Consumes: Task 3's `GET /api/public/medicines/:key`; `groupForms`, `formLabel` from `src/util/presentation.js`; `supplyLabel`, `brandHeading`, `countryName` from `usePublicDrugProfile.js`; `defaultMarket()` from `src/config/site.js`; `productToken` from `src/util/selection.js`.
- Behaviour (spec §7.3): when the loaded `slug` differs from `:key`, `router.replace({ path: '/medicines/' + slug, hash: requested ? '#' + requested : '' })`. Header: name, "Also known as …", classes, the formulary line. Country tabs open on `defaultMarket()` when present, else the first country with products. Per section and country: counts; supply (`supplyLabel`); forms table; brands list with a filter box, first 24, "Show all N", each brand's `formsLine` and a "Compare" link to `/compare?a=product:<id>`; combinations with their other ingredients linking to `/medicines/<name>`. A section heading per route ("On the skin", "In the eye", "In the nose", "In the ear", "Into a muscle", "Into a vein", "Under the skin", "Into a vein or under the skin") with `id` = section. No products in a country → "No registered products on file in <country>." Footer: `PUBLIC_DISCLAIMER` from `config/site.js` (the page is for everyone, owner 2026-10-26); a signed-in patient also gets a link to `/dashboard` ("My medicines checks your own list"); sources. No description.

- [ ] **Step 1: Write the failing tests** — mounted with an acetaminophen fixture: name, "Also known as Paracetamol", formulary line, "416", "Varies by preparation", a "500 mg" tablet row, Biogesic with a Compare link to `product:28928`; a Hydrocortisone fixture with a topical section → element `#topical` with "On the skin"; a medicine with no products → the "No registered products on file" line; canonicalisation: key `Hydrocortisone (topical)` with fixture `slug: 'hydrocortisone', requested: 'topical'` → `router.replace` called with `/medicines/hydrocortisone` and hash `#topical`; no text matching /interact/i; the footer shows `PUBLIC_DISCLAIMER`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm run test && npm run lint` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Medicine page: forms, brands and supply by country, route sections"`

### Task 5: The browse page and the menu

**Files:**
- Create: `medguard/src/views/MedicinesView.vue`, `medguard/src/views/MedicinesView.test.js`, `medguard/src/config/atcGroups.js` (+ test)
- Modify: `medguard/src/router/index.js` (`/medicines`), `medguard/src/config/site.js` (`navLinks`: Medicines between Compare and About; footer if it lists Compare), `medguard/src/views/CompareView.vue` (read `?a=` and `?b=` query to preselect picks, for the medicine page's Compare links), `medguard/public/sitemap.xml`

**Interfaces:**
- Consumes: Task 3's list endpoint; `/api/public/drugs` search; `/api/public/held-back`; `defaultMarket()`.
- Produces: `ATC_GROUPS: Record<string, string>` — the 14 first-level groups in plain words (from WHO's titles, shortened): A Alimentary tract and metabolism, B Blood, C Cardiovascular, D Skin, G Genito-urinary and sex hormones, H Hormones (systemic), J Anti-infectives, L Cancer and immune system, M Muscles and bones, N Nervous system, P Antiparasitics, R Respiratory, S Eyes and ears, V Various; plus `none: 'No class on file'`.
- Behaviour (spec §7.2): search box (debounced) → drug rows link to `/medicines/<drug_name>`, product rows to `/medicines/<first ingredient>`, and held-back matches as rows reading "Held back" with their reason in today's words; country chips with `counts`, opening on `defaultMarket()`; A–Z; group list; paged list (100 a page, "Load more"); each row: name, aliases, class, formulary mark, "N products + M combinations" for the chosen country. Sitemap: add `/medicines`; per-medicine entries are left out (2,000 static lines for a demo is not worth it; noted in the docs).

- [ ] **Step 1: Write the failing tests** — `ATC_GROUPS` has 15 keys; the view requests `country=PH` when `defaultMarket()` is PH; a held-back search result renders "Held back" and its reason; a drug result links to `/medicines/Diclofenac`; nav contains Medicines between Compare and About; Compare preselects from `?a=product:28928`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Medicines browse page, in the menu; Compare takes picks from its address"`

### Task 6: Links in from Check and Compare

**Files:**
- Modify: `medguard/src/components/SeverityBlock.vue`, `medguard/src/components/InteractionReadout.vue` (same-ingredient strip, panel pairs, the "only inside one product" fold), `medguard/src/views/CompareView.vue` (ingredient names)
- Create: `medguard/src/util/medicineLink.js`
- Test: `medguard/src/components/SeverityBlock.test.js`, `medguard/src/components/InteractionReadout.test.js`, `medguard/src/views/CompareView.test.js`

**Interfaces:**
- Produces: `medicineLink(drugName: string): string` → `'/medicines/' + encodeURIComponent(drugName)`. The page canonicalises (Task 4), so the SPA holds no route rule.
- Links are `RouterLink`s in ink colour with an underline on hover, never a severity colour; the found-by name stays the link text (`labels` map), the DDInter pair line beneath links each DDInter name. Printing: links print as plain text (no URL suffix).

- [ ] **Step 1: Write the failing tests** — a SeverityBlock for Diclofenac (topical) + Warfarin renders links to `/medicines/Diclofenac%20(topical)` and `/medicines/Warfarin`; the same-ingredient strip's drug links; Compare's ingredient "acetaminophen" links to its page.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm run test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Check in the browser** — Check: Warfarin + Voltaren (US gel) → finding link → Diclofenac page scrolled to "On the skin"; Compare: Biogesic → acetaminophen page; Medicines: browse PH, search Solmux, open Hydrocortisone. Screenshots for the PR.
- [ ] **Step 6: Commit** — `git commit -m "Findings and Compare link to the medicine pages"`

### Task 7: Record, PR, owner-gated rollout

**Files:** `CLAUDE.md` (Repository layout and Architecture §3 public routes: the two endpoints and `medicines.js`; §7 routes `/medicines`, `/medicines/:key`), `docs/audit/report-notes.md` (entry "Medicines encyclopedia"), `medguard-api/db/README.md` if it lists public endpoints.

- [ ] **Step 1: Write the docs** with the base counts from Task 1.
- [ ] **Step 2: Commit, push, PR into `develop`, CI, merge.**
- [ ] **Step 3: Ask the owner** before the release into `main` and the API and website deploys (no database change; deploy the API before the website, since the website calls the new endpoints).
