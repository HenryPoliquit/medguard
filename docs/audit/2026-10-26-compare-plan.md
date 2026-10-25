# Compare: one job, with forms and strengths — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Compare answers "are these two the same medicine?" with each product's forms and strengths, a strength-match line, and no brand lists; every presentation stores its strength per ingredient.

**Architecture:** A new `db/strength.js` reads each register's strength text and pairs it with the ingredients (never guessing); importers carry the pairing through `partitionProducts` into a new `product_presentations.strengths` column. The public API serves each presentation's country and strengths, for every product of the picked brand and ingredient set. The SPA gets pure helpers in `src/util/presentation.js` and a slimmer `CompareView.vue`.

**Tech Stack:** Node 24 (node:test), Postgres 17, Fastify 5, Vue 3 + Vuetify, vitest.

**Spec:** `docs/audit/2026-10-26-data-presentation-spec.md` (§5, §8, §9). Part 1 of 3; then `2026-10-26-check-plan.md`, then `2026-10-26-medicines-plan.md`.

## Global Constraints

- Branch `feature/compare-presentation` from `develop`; PR into `develop`; no attribution lines in commits or PR bodies.
- A strength is paired with an ingredient only when the number of strengths equals the number of ingredient parts and each part maps to one product ingredient; otherwise `strengths` is NULL. Never guess.
- Normalisation changes spacing and case only: never a number, never a unit ("500 mcg" stays mcg).
- Compare and every public route stay identity-only: nothing reads `interactions`.
- Public rate limit: **120 requests a minute** per route per client (was 30); the global limit stays 600.
- Brands are national: every country named; "Registered in" (PH, SG), "Sold in" (US) — `brandHeading`.
- Compare uses no severity colour. Icons are `@mdi/js` constants.
- Data reaches Cloud SQL only by `db:rebuild` through the guarded proxy, with the owner's word; deploys likewise.
- Each task ends green: `cd medguard-api && npm test`, `cd medguard && npm run test && npm run lint`.

## Review Focus

1. A combination whose register text has fewer or more strengths than ingredients (e.g. "Neozep Cold Tablet", five parts) → `strengths` NULL, label shown as written. Test in Task 1.
2. Two register parts that map to one DDInter drug (two salts of one moiety) → `strengths` NULL, not a merged or dropped pair. Test in Task 2.
3. An extended-release tablet beside an immediate-release one at the same strength → no "Both come as" line. Test in Task 4.
4. A drug picked by name (no product) beside a product → verdict shown, strength line omitted, no crash on missing `presentations`. Test in Task 4 and Task 5.
5. A brand registered in two countries (Panadol SG + US) → one card listing forms by country, every country in the heading. Test in Task 3 and Task 5.

---

### Task 1: `db/strength.js` — read and pair strengths

**Files:**
- Create: `medguard-api/db/strength.js`
- Test: `medguard-api/test/strength.test.js`

**Interfaces:**
- Produces:
  - `normaliseStrength(text: string): string | null` — spacing and case only: one space between number and unit; units `mg`, `mcg`, `g`, `kg`, `mL`, `L`, `IU`, `units` (RxNorm `UNT`), `mmol`, `mEq`, `%`; `/` with no spaces; "per 5 mL" → "/5 mL"; bracketed text dropped. Null when no number.
  - `strengthPart(label: string): string | null` — the leading strength of a register label, normalised ("250 mg/5 mL Syrup (Orange Flavor)" → "250 mg/5 mL").
  - `phStrengths(form: string, count: number): string[] | null` — PH FDA `form` column; amounts split on `/`; a shared denominator ("per 5 mL", "/5 mL", "per mL") is appended to each.
  - `sgStrengths(strength: string, count: number): string[] | null` — HSA `Strength`, split on `&&`.
  - `rxnormStrengths(name: string, ingredientNames: string[]): string[] | null` — RxNorm branded-drug name, components split on ` / `; each component pairs with the ingredient whose name it starts with (case-insensitive); result in `ingredientNames` order.
  - `isModifiedRelease(label: string): boolean` — extended, sustained, prolonged, controlled, modified or delayed release; ER, SR, XR, CR, MR as words; enteric-coated / enteric coated.

- [ ] **Step 1: Write the failing tests** (real spellings from the registers)

```js
test('normaliseStrength tidies spacing and case, never a number or unit', () => {
  for (const [raw, want] of [
    ['120mg/5mL', '120 mg/5 mL'], ['120 mg/ 5 mL', '120 mg/5 mL'], ['250 mg / 5 mL', '250 mg/5 mL'],
    ['65.0 mg', '65.0 mg'], ['500 MG', '500 mg'], ['32 MG/ML', '32 mg/mL'], ['70 UNT/ML', '70 units/mL'],
    ['500 mcg', '500 mcg'], ['5% w/v', '5% w/v'],
  ]) assert.equal(normaliseStrength(raw), want);
  assert.equal(normaliseStrength('Tablet'), null);
});
test('strengthPart keeps the strength and drops form and flavour', () => {
  assert.equal(strengthPart('500 mg Tablet'), '500 mg');
  assert.equal(strengthPart('250 mg/5mL Syrup (Melon Flavor) Syrup'), '250 mg/5 mL');
  assert.equal(strengthPart('100 mg / mL Suspension (Oral Drops) [Orange Sugar Free]'), '100 mg/mL');
  assert.equal(strengthPart('Cream'), null);
});
test('phStrengths pairs in order and shares a denominator', () => {
  assert.deepEqual(phStrengths('10 mg/ 2 mg/ 500 mg Tablet', 3), ['10 mg', '2 mg', '500 mg']);
  assert.deepEqual(phStrengths('2.5 mg/500 mcg/125 mg per 5 mL Syrup', 3), ['2.5 mg/5 mL', '500 mcg/5 mL', '125 mg/5 mL']);
  assert.deepEqual(phStrengths('200 mg/325 mg Tablet', 2), ['200 mg', '325 mg']);
  assert.deepEqual(phStrengths('250 mg/5 mL Syrup', 1), ['250 mg/5 mL']);
});
test('phStrengths refuses a count that does not match', () => {
  assert.equal(phStrengths('150 mg/2 mg/150 mg/25 mg/25 mg Tablet', 4), null);
  assert.equal(phStrengths('Tablet', 1), null);
});
test('sgStrengths splits on && and refuses a mismatch', () => {
  assert.deepEqual(sgStrengths('65.0 mg&&500 mg', 2), ['65.0 mg', '500 mg']);
  assert.deepEqual(sgStrengths('500mg', 1), ['500 mg']);
  assert.equal(sgStrengths('65mg&&500mg', 3), null);
});
test('rxnormStrengths pairs each component with its ingredient by name', () => {
  assert.deepEqual(
    rxnormStrengths('hydrochlorothiazide 25 MG / triamterene 37.5 MG Oral Tablet', ['triamterene', 'hydrochlorothiazide']),
    ['37.5 mg', '25 mg']);
  assert.deepEqual(rxnormStrengths('acetaminophen 500 MG Oral Tablet', ['acetaminophen']), ['500 mg']);
  assert.equal(rxnormStrengths('ampicillin 100 MG/ML / sulbactam 50 MG/ML Injectable Solution', ['ampicillin']), null);
});
test('isModifiedRelease spots release modifiers only', () => {
  assert.equal(isModifiedRelease('650 mg Extended-Release Tablet'), true);
  assert.equal(isModifiedRelease('25 mg Enteric Coated Tablet'), true);
  assert.equal(isModifiedRelease('8 HR acetaminophen 650 MG Extended Release Oral Tablet'), true);
  assert.equal(isModifiedRelease('500 mg Film-Coated Tablet'), false);
  assert.equal(isModifiedRelease('160 MG Chewable Tablet'), false);
});
```

- [ ] **Step 2: Run to verify failure** — `cd medguard-api && node --test test/strength.test.js` → FAIL, module not found.
- [ ] **Step 3: Implement the six functions** in `db/strength.js` with the signatures above. Comment the file's purpose in the house style of `db/dosage-form.js` ("Identity information only: nothing computes with a strength").
- [ ] **Step 4: Run to verify pass** — same command → all PASS.
- [ ] **Step 5: Commit** — `git commit -m "db/strength.js: read and pair register strengths, never guessing"`

### Task 2: Store each presentation's strengths per ingredient

**Files:**
- Modify: `medguard-api/db/schema.sql` (`product_presentations`), `medguard-api/db/products.js` (`partitionProducts`, `syncPresentations`), `medguard-api/db/phfda-normalise.js` (`productCandidates`), `medguard-api/db/hsa-normalise.js` (`productCandidates`), `medguard-api/db/import-rxnorm-products.js` (`presentationsOf`)
- Test: `medguard-api/test/products.test.js`, `medguard-api/test/phfda-normalise.test.js`, `medguard-api/test/hsa-normalise.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes: Task 1's `phStrengths`, `sgStrengths`, `rxnormStrengths`.
- Produces:
  - Candidate presentations gain `strengths: string[] | null`, aligned with the candidate's `ingredients` (keys). PH pairs against the row's parts *before* `ingredientsOf` dedups or a correction expands a key: if the key list's length differs from the raw part count, `strengths` is null. HSA pairs with `ingredientsOf(row)` before dedup, same rule. RxNorm pairs with the set's ingredient `name`s.
  - `partitionProducts` maps each presentation's `strengths` to `[{ drugId: number, strength: string }]` through the same `idOf` it uses for ingredients; null when any two keys map to one drug id or `strengths` is null.
  - Column `medguard.product_presentations.strengths JSONB NULL`, added idempotently (`ADD COLUMN IF NOT EXISTS`), with a CHECK that it is NULL or a JSON array. `syncPresentations` writes it.

- [ ] **Step 1: Write the failing unit tests**
  - `products.test.js`: `'partitionProducts carries strengths to drug ids'` — candidate `{ brand: 'Alaxan', ingredients: ['ibuprofen', 'paracetamol'], presentations: [{ label: '200 mg/325 mg Tablet', dosageForm: 'tablet', route: 'oral', strengths: ['200 mg', '325 mg'] }] }`, `drugFor` ibuprofen→7, paracetamol→14; assert `complete[0].presentations[0].strengths` deep-equals `[{ drugId: 7, strength: '200 mg' }, { drugId: 14, strength: '325 mg' }]`.
  - `products.test.js`: `'two parts that reach one drug leave strengths null'` — both keys map to 14; assert `strengths === null`.
  - `phfda-normalise.test.js`: `'a Philippine combination carries its strengths in register order'` — row `{ generic: 'Phenylephrine Hydrochloride + Chlorphenamine Maleate + Paracetamol', form: '10 mg/ 2 mg/ 500 mg Tablet', ... }` → presentation `strengths` `['10 mg', '2 mg', '500 mg']` aligned with `ingredients`.
  - `hsa-normalise.test.js`: `'a Singapore combination carries its strengths'` — `Activeingredients: 'CAFFEINE&&PARACETAMOL', Strength: '65.0 mg&&500 mg'` → `['65.0 mg', '500 mg']`.
- [ ] **Step 2: Run** — `npm test` → the four new tests FAIL.
- [ ] **Step 3: Implement** the schema column, the three candidate builders, `partitionProducts` and `syncPresentations` per the Interfaces block.
- [ ] **Step 4: Write the integration test** in `integration.test.js`: `'every presentation's strengths name its own product's ingredients'` — SQL: no row of `product_presentations` whose `strengths` holds a `drugId` absent from that product's `product_ingredients`; and `'Alaxan's tablet pairs ibuprofen 200 mg with acetaminophen 325 mg'` against the PH product.
- [ ] **Step 5: Rebuild local and run** — `cd medguard-api && npm run db:rebuild && npm test` → all PASS; note the count of presentations with non-null `strengths` (singles and combinations) for the record.
- [ ] **Step 6: Commit** — `git commit -m "Presentations store each ingredient's strength, paired only when the register's count matches"`

### Task 3: Public API serves countries and strengths; rate limit 120

**Files:**
- Modify: `medguard-api/src/services/drugs.js` (`PRESENTATIONS_SQL`, `getPublicProfile`), `medguard-api/src/routes/public.js` (`publicRateLimit`, the `presentations` schema, the profile schema, the 429 description and route descriptions that say 30)
- Test: `medguard-api/test/api.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:**
- Produces (every consumer of `presentations` — search product rows, the product profile):
  - each presentation: `{ label, dosage_form, route, country, strengths: [{ ingredient, strength }] | null }`, where `ingredient` is `COALESCE(generic_name, lower(drug_name))`, the same string the profile's `ingredients[].genericName` carries for that drug in `combinationProfile` (and in `publicDrugProfile` when `generic_name` is set).
  - `PRESENTATIONS_SQL(ids)` groups by product too, so the same label in two countries appears once per country.
  - A profile looked up as a product (`kind` drug or product) carries `countryCodes: string[]` and `presentations` for **every live product with the same `lower(brand)` and `ingredient_key`**, not only `entry.productId`.
  - `publicRateLimit = { rateLimit: { max: 120, timeWindow: '1 minute' } }`.

- [ ] **Step 1: Write the failing tests**
  - `api.test.js`: `'public routes allow 120 requests a minute'` — adapt the existing limiter test (line ~527) to send 121 and expect the 121st to be 429.
  - `api.test.js`: `'public product profile carries presentation countries and strengths'` — stubbed pg returns a presentation with `country` and `strengths`; assert both survive the response schema.
  - `integration.test.js`: `'Panadol by product id lists its Singapore and US forms'` — `getPublicProfile(pg, { productId })` for either Panadol product → `countryCodes` `['SG', 'US']`, presentations include `{ country: 'SG', label: '500 mg tablet' }` and a US oral solution.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** per Interfaces; extend the response schemas, since they strip unknown fields.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Public profiles serve every country's forms and strengths; public limit 120 a minute"`

### Task 4: SPA presentation helpers

**Files:**
- Create: `medguard/src/util/presentation.js`
- Test: `medguard/src/util/presentation.test.js`

**Interfaces:**
- Consumes: Task 3's presentation shape.
- Produces:
  - `groupForms(presentations): [{ country, forms: [{ dosageForm, route, strengths: string[] }] }]` — by country (in `countryCodes` order), then form + route; strengths are each presentation's paired strengths joined " + " in the ingredient's order (single-ingredient products are paired too, count 1), else the label exactly as written. The SPA never parses a strength itself. Unknown form groups under "Other".
  - `strengthMatch(a, b): { shared: { dosageForm, route, strength }[], line: string | null }` — a presentation pair matches when `dosage_form` and `route` are equal and non-null, `strengths` are equal as sets of `ingredient=strength`, and neither `isModifiedRelease(label)`. `line` per spec §5.1: "Both come as a 500 mg tablet." (one shared), "Both come as a 500 mg tablet and a 250 mg/5 mL syrup." (several), or null when either side has no presentations. When none match and both have presentations, `line` states each side in its own words: "<A name> is …; <B name> is …" (first two forms each).
  - `isModifiedRelease(label)` — the same word list as Task 1 (copied; the SPA has no import path into `db/`; a test pins the same cases).
  - `formLabel(dosageForm, route): string` — the display word: `solution`/`suspension` with route `parenteral` → "injection"; `drops` with route `oral` → "oral drops", `ophthalmic` → "eye drops", `otic` → "ear drops", `nasal` → "nose drops"; null form → "other"; otherwise the stored word.
  - `formsLine(presentations, { max = 3 }): string` — distinct `formLabel` + strength, joined " · ", the first `max`, then "+ N more": "tablet 25 mg · injection 25 mg/mL". Used by Check's chooser (Check plan).

- [ ] **Step 1: Write the failing tests** — `groupForms` on Panadol's SG + US presentations returns two countries; `strengthMatch` Biogesic (PH 500 mg tablet, syrups) × Panadol (SG 500 mg tablet) → line `'Both come as a 500 mg tablet.'`; extended-release 650 mg × plain 650 mg → `shared` empty; parenteral solution × oral solution, same strength → `shared` empty; one side `presentations` undefined → `line` null; Alaxan × Biogesic → no shared, line names each side; `formsLine` of Voltaren PH → `'tablet 25 mg · injection 25 mg/mL'`; `isModifiedRelease` the five cases from Task 1.
- [ ] **Step 2: Run** `cd medguard && npx vitest run src/util/presentation.test.js` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "util/presentation.js: group forms, match strengths, refuse modified release"`

### Task 5: Compare page shows forms; brand lists leave

**Files:**
- Modify: `medguard/src/views/CompareView.vue`, `medguard/src/composables/usePublicDrugProfile.js` (remove `marketsFor` if orphaned; keep `countryName`, `supplyLabel`, `brandHeading` — the Medicines plan uses them)
- Test: `medguard/src/views/CompareView.test.js`, `medguard/src/composables/usePublicDrugProfile.test.js`

**Interfaces:**
- Consumes: Task 4's `groupForms`, `strengthMatch`; Task 3's `countryCodes`, `presentations`.

- [ ] **Step 1: Update the tests first**
  - Remove the tests of the brand lists, the market selector, the supply chip and `marketsFor` (they test removed UI).
  - Add `'Compare states the strength match under the verdict'`: mounted with Biogesic and Panadol profiles (fixtures with presentations) → text contains "Same medicine" then "Both come as a 500 mg tablet."
  - Add `'each card lists its forms by country with an in-both mark'`: Panadol fixture with SG and US → card heading names "Singapore" and "the US"; the shared 500 mg tablet carries "in both".
  - Add `'a drug looked up by name shows no strength line'`: warfarin profile without `presentations` → verdict renders, no "Both come as".
  - Keep the formulary-line tests (`formularies` includes `pndf` → line shown; empty → nothing).
- [ ] **Step 2: Run** `npx vitest run src/views/CompareView.test.js` → new tests FAIL.
- [ ] **Step 3: Implement** — per spec §5.1: remove the market selector, `markets` rendering, brand chips, "All N brands" fold and supply chip; card heading "Registered in the Philippines" / "Registered in Singapore · Sold in the US" from `countryCodes` (`brandHeading` wording without "as"); "Forms and strengths" block from `groupForms`; the strength line from `strengthMatch` under the verdict's detail, in `.verdict-detail` style. Keep the example chips, the verdict and the formulary line. Use existing tokens and classes; no severity colour.
- [ ] **Step 4: Run** `npm run test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Check it in the browser** — `npm run dev` against the local API: Biogesic vs Panadol, Biogesic vs Alaxan, Warfarin vs Biogesic, a combination vs itself. Screenshot each for the PR.
- [ ] **Step 6: Commit** — `git commit -m "Compare: forms and strengths, the strength match, no brand lists"`

### Task 6: Record, PR, and the owner-gated rollout

**Files:**
- Modify: `CLAUDE.md` (Stack: `product_presentations.strengths`; Architecture §7: Compare's new shape; public limit 120), `docs/audit/report-notes.md` (entry "Compare: forms and strengths"), `medguard-api/db/README.md` (the strength rule)

- [ ] **Step 1: Write the docs** — figures from Task 2 Step 5; the pairing rule and its refusal count.
- [ ] **Step 2: Commit, push, open the PR into `develop`**, wait for CI, merge (approved by standing rule for `develop`).
- [ ] **Step 3: Stop and ask the owner** before: the release PR into `main`, the Cloud SQL export + guarded rebuild + fingerprint against local, and the API and website deploys (clients first is not needed: the new fields are additive).
