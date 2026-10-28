# Combination names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** "Co-amoxiclav", "Co-trimoxazole" and the other approved combination names resolve to their ingredient sets in search, paste, Check, Compare, the Medicines search and the patient's list.

**Architecture:** A curated file becomes a reference table `combination_names`. Name lookup (`lookupNames`, shared by resolution and the paste parser) tries drug names, then combination names, then brands. A combination name becomes an entry of kind `combination` holding its ingredients, checked exactly as a combination product is. The patient's list stores a combination by its name.

**Tech Stack:** Fastify 5 + node-postgres, node:test; Vue 3, vitest; the MCP server (plain Node).

**Spec:** `docs/audit/2026-10-27-combination-names-spec.md` (approved 2026-10-27, shelf included).

## Global Constraints

- The eleven names of spec §3, nothing else: Co-amoxiclav, Co-trimoxazole, Co-careldopa, Co-codamol, Co-triamterzide, Co-amilozide, Co-tenidone, Co-dydramol, Co-amilofruse, Co-codaprin, Co-zidocapt. Each ingredient by its DDInter drug name.
- Resolution order: a drug's own names, then combination names, then product brands.
- No severity, no guess: an ingredient matching zero or several drugs fails the import.
- `combination_names` is reference data: read-only at runtime, a line in `db/grants.sql`.
- The shelf: exactly one of drug, product, combination per row; `label` never free text.
- Each task ends green: `cd medguard-api && npm test`; `cd medguard && npm run test && npm run lint`; `cd medguard-mcp && npm test` when it changes.

## Review Focus

1. Spelling variants of a name ("co amoxiclav", "Coamoxiclav", "CO-AMOXICLAV") resolve like the name. Test in Task 2.
2. A combination name with one of its own ingredients or a brand of the same set gives the same-ingredient finding, never doubled pairs. Test in Task 2.
3. A name with no product of its set anywhere (Co-dydramol) still resolves and checks, and Compare shows its ingredients with no countries. Tests in Task 2 and Task 6.
4. A shelf row whose name later leaves the file shows as not in the reference data, never a crash or an all-clear. Test in Task 4.
5. A pasted "Co-amoxiclav 625mg TID" fills its slot and is marked read; the dose picks nothing. Test in Task 6.

---

### Task 1: The list and its table

**Files:** Create `medguard-api/db/data/combination-names.json`. Modify `medguard-api/db/schema.sql`, `medguard-api/db/grants.sql`, `medguard-api/db/seed-aliases.js`. Test: `medguard-api/test/integration.test.js`.

**Interfaces:**
- Produces: table `medguard.combination_names (name VARCHAR(100) PRIMARY KEY, ingredient_key TEXT NOT NULL)`, where `ingredient_key` is the sorted drug ids joined with `+` (the products' own key format, `keyOf` in `src/services/drugs.js`).
- The JSON file: `{ "_comment": "...", "Co-amoxiclav": ["Amoxicillin", "Clavulanic acid"], ... }`, with the comment naming the sources (BNF approved combination names, RxNorm).

- [ ] **Step 1: Failing tests:** `'every combination name is stored, with its ingredients'` (11 rows; `Co-amoxiclav`'s key equals the key of Amoxicillin and Clavulanic acid's drug ids); `'the API cannot write combination names'` (as the existing reference-table write test, with the `medguard_app` login); and the existing "every table has a privilege decision" test now names the table.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement.** Add the table to `schema.sql`. Add a SELECT grant beside `formulary_combinations`. `seed-aliases.js` reads the file and resolves each ingredient by a drug's own three names (`drugNameMatches`). In the same transaction as the aliases, and after them, it replaces every row of `combination_names`. It exits non-zero, writing nothing, when an ingredient matches zero or several drugs.
- [ ] **Step 4: Run** `npm run db:schema && npm run db:aliases && npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "combination_names: the approved combination names and their ingredient sets"`

### Task 2: Resolution, the check and the profile

**Files:** Modify `medguard-api/src/services/resolve.js`, `src/services/interactions.js`, `src/services/drugs.js`, and `src/routes/schemas.js` with `src/routes/public.js` (kind enums). Test: `test/integration.test.js`.

**Interfaces:**
- `lookupNames(pg, wanted)` also returns `comboHits: Map<string, { name: string, key: string, ingredients: {drugId, drugName}[] }>`, keyed by the lowered name asked for. Names are compared with spaces and hyphens removed, case-insensitively. Brands are looked up only for names that are neither a drug nor a combination.
- `resolveEntries`: a combination hit becomes `{ key: 'combination:' + key, name: <the table's name>, kind: 'combination', productId: null, ingredients }`.
- A combination is an entry with more than one ingredient, whatever its kind. `listForDrug`, `getDrug` and `getPublicProfile` test `entry.ingredients.length > 1`, not `kind === 'product'`. `getPublicProfile` answers a combination name with `combinationProfile` and `kind: 'combination'`, without the product-only block (`countryCodes`, `presentations`, `brand`).

- [ ] **Step 1: Failing tests:**
  - `resolveEntries(pg, { names: ['Co-amoxiclav'] })` gives one entry `{ kind: 'combination', name: 'Co-amoxiclav' }` whose ingredients are Amoxicillin and Clavulanic acid.
  - `'co amoxiclav'`, `'Coamoxiclav'` and `'CO-AMOXICLAV'` each give the same entry.
  - `checkInteractions(pg, ['Co-amoxiclav', 'Amoxicillin'], [])` has a `sameIngredient` row for Amoxicillin naming both entries.
  - `checkInteractions(pg, ['Co-dydramol', 'Warfarin'], [])` resolves both, with nothing unresolved.
  - `listForDrug(pg, 'Co-trimoxazole')` gives `combination.ingredients` of Sulfamethoxazole and Trimethoprim.
  - `getPublicProfile(pg, { name: 'Co-amoxiclav' })` has `kind: 'combination'`, two ingredients carrying `drugName`, and no `presentations`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "A combination name resolves to its ingredients, after drug names and before brands"`

### Task 3: Search and paste

**Files:** Modify `medguard-api/src/services/drugs.js` (`searchDrugs`, `parsePrescription`) and the row schemas in `src/routes/drugs.js` and `src/routes/public.js`. Test: `test/integration.test.js`, `test/api.test.js`.

**Interfaces:**
- A search or parse row of `{ kind: 'combination', name, ingredients: string[], country_codes: string[] }`, plus `matched_text` from parse. `country_codes` lists the countries with a live product of that set (`[]` when none).
- `searchDrugs`: combination rows come after drug rows and before product rows. They match by substring of the name with spaces and hyphens removed, an exact match first.

- [ ] **Step 1: Failing tests:**
  - `searchDrugs(pg, 'co-amox')` has a row `{ kind: 'combination', name: 'Co-amoxiclav' }` before any product row, with `country_codes` `['PH', 'US']`.
  - `parsePrescription(pg, 'Co-amoxiclav 625mg TID')` gives `[{ kind: 'combination', name: 'Co-amoxiclav', matched_text: 'co-amoxiclav' }]` with its ingredients.
  - `GET /api/public/drugs?q=co-trimox` returns the combination row through the response schema (api.test with a shape-answering mock).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Search and paste find combination names"`

### Task 4: The patient's list

**Files:** Modify `medguard-api/db/schema.sql`, `src/services/users.js` (`addMedication`, `listMedications`, `removeMedication`) and `src/routes/me.js`. Test: `test/integration-accounts.test.js`, `test/me.test.js`.

**Interfaces:**
- `patient_medications.combination_name VARCHAR(100)`. `patient_medications_one_kind_chk` is restated as `CHECK (num_nonnulls(drug_id, product_id, combination_name) = 1)`. Add a unique index on `(patient_id, lower(combination_name))`.
- `addMedication` stores a combination entry as `combination_name = label = entry.name`. A different label is a `badLabel`.
- `listMedications` rows `{ kind: 'combination', name, label, ingredients }`. Ingredients come through `combination_names`, and are `[]` when the name has left the file.
- `removeMedication(pg, patientId, { combinationName })`; route `DELETE /api/me/medications/combinations/:name`.
- The shelf check passes combination names among the names. A lone combination is checked (the route's `loneCombination`).

- [ ] **Step 1: Failing tests:**
  - Adding `'Co-amoxiclav'` lists one row of kind `combination` with its two ingredients.
  - A label of `'Augmentin'` is refused as `badLabel`.
  - A raw insert with both `drug_id` and `combination_name` fails on the constraint.
  - The shelf check of Co-amoxiclav with a single-amoxicillin product reports the same ingredient.
  - The route removes it, and a second remove is a 404.
  - After `DELETE FROM medguard.combination_names WHERE name = 'Co-amoxiclav'` (restored after the test), the shelf check reports it unresolved, never an all-clear.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm run db:schema && npm test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "The patient's list can hold a combination name"`

### Task 5: The MCP's words

**Files:** Modify `medguard-mcp/src/server.js` (`searchDrugs` lines, `getDrugInfo`). Test: `medguard-mcp/test/server.test.js`.

**Interfaces:**
- A combination row reads `Co-amoxiclav (Amoxicillin + Clavulanic acid) [combination name; PH, US]`.
- `getDrugInfo` on a `kind: 'combination'` profile uses the words already used for a combination product, without a supply class.

- [ ] **Step 1: Failing tests:** the two outputs above, from stubbed REST rows. **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "MCP: combination names in search and drug info"`

### Task 6: The website

**Files:** Modify `medguard/src/util/selection.js`, `src/composables/useDrugSearch.js`, `src/views/InteractionsView.vue`, `src/views/CompareView.vue`, `src/views/MedicinesView.vue`, `src/views/DashboardView.vue` and `src/stores/store.js`. Tests: each view's or util's test file.

**Interfaces:**
- `combinationToken(name) = 'combination:' + name`; `combinationNameOf(value): string | null`. `splitSelection` sends a combination token's name among `drugs`.
- `toItems`: a combination row becomes `{ title: name, heading: name, value: combinationToken(name), subtitle, detail }`. The detail is the countries, then the ingredients joined with " + ", as a product's is.
- `slotFromParsed`: a combination fills the slot with its token, labelled by its name. `readBack` marks it read.
- Check's `lonePick` counts a combination token too.
- Compare: a `kind: 'combination'` profile shows the "Active ingredients" card and no forms.
- The browse search's combination hit opens `medicineLink(ingredients[0])`.
- The shelf adds a combination by its name, shows its ingredients, and removes it through the new route.

- [ ] **Step 1: Failing tests:**
  - `toItems` maps a combination row.
  - `splitSelection(['combination:Co-amoxiclav', 'product:3'])` gives `{ drugs: ['Co-amoxiclav'], products: [3] }`.
  - `slotFromParsed` on a combination row.
  - Pasting "Co-amoxiclav 625mg TID" fills one slot with no note, and the read-back marks "Co-amoxiclav".
  - A lone combination pick is checked.
  - Compare shows Co-dydramol's two ingredients and no countries.
  - The browse search's combination hit links to its first ingredient.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** `npm run test && npm run lint && npm run build` → PASS.
- [ ] **Step 5: Check in the browser:** Check with "Co-amoxiclav 625mg TID / Warfarin 5mg OD"; Compare "Co-amoxiclav" against "Augmentin"; the browse search for "co-trim".
- [ ] **Step 6: Commit** — `git commit -m "Website: combination names in search, paste, Check, Compare and the list"`

### Task 7: Record and rollout

- [ ] **Step 1:** Update CLAUDE.md (Stack: the table and the file; Architecture §3 resolution order and the entry kind; §4 the shelf's third kind; §5 the MCP rows; Commands: `db:aliases` seeds the names) and `docs/audit/report-notes.md` (an entry "Combination names").
- [ ] **Step 2:** PR into `develop`, CI, merge.
- [ ] **Step 3:** Ask the owner for the release. Cloud SQL needs a backup and a rebuild (new table and column), fingerprinted against local (`db/fingerprint.sql` hashes `combination_names` since the final review). Then deploy the MCP and the website, then the API: clients first (final review, 2026-10-28). The deployed MCP and website have no combination branch, so a new API in front of them would print `undefined` for a combination row and hand the model a false identity; the new clients are harmless against the old API, which never sends one.
