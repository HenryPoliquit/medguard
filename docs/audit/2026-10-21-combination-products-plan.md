# Combination Products Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** One product model, in which a brand is a product with one or more DDInter
ingredients. Every brand source is rebuilt into it, and search, Check, Compare, the shelf, the MCP
and the agent all read it.

**Architecture:**
- **New tables:** `products` (brand, country, source, `ingredient_key`) and
  `product_ingredients` (product → DDInter drug), plus `formulary_combinations` for the PNDF's
  combination generics.
- **Expand, then contract.** Importers write the new tables beside the old `drug_brands` /
  `drugs.brand_names` until every reader has moved, so every task leaves the suites green. A
  final script drops the old pair: locally in Task 14, and on Cloud SQL only after the new API is
  live (Task 16).
- **Resolution** becomes "drug names first (name, generic, alias), then product brands". It
  returns **entries** (what the user entered), so a check can say which products bring each pair
  together and when one ingredient arrives twice.

**Tech Stack:**
- API: Node 24, Fastify 5, node-postgres, node:test, Postgres 17.
- MCP: `@modelcontextprotocol/sdk` + zod.
- Agent: Python, ADK, pytest.
- SPA: Vue 3, Vuetify, Vitest.

**Spec:** `docs/audit/2026-10-21-combination-products-spec.md`. Read it first: §5 holds the
owner's decisions and §6 my calls.

## Global Constraints

- Interactions come only from DDInter, and severity only from `severityFromLevel()`. Nothing
  computes, defaults or adjusts a severity for a product (spec §3, §4).
- No strengths, dosage forms or doses are stored (spec §3).
- A product with any ingredient DDInter lacks is not stored. Its ingredients go on the committed
  list (spec §5.1).
- **Layers:**
  - services own all SQL;
  - `medguard-mcp` holds no DB handle and no SQL;
  - the agent reaches data only through the MCP;
  - reference tables are never written at runtime;
  - every new table gets a line in `db/grants.sql`, read-only for `medguard_app`.
- **The negatives stay distinct:** "no known interaction", "not in the reference data", "not
  checkable", an unreachable API. A new "ambiguous" answer is reported, never a union and never a
  silent pick (spec §6.10).
- Ingredient matching uses the HSA three-column rule: `drug_name`, `generic_name`, `alt_names`,
  never brands. Ties go to the exact name, then an alias, then the lowest id.
- `db:rebuild` builds from committed inputs, is idempotent, and keeps accounts and drug ids.
  Network is allowed only for enrichment cache misses. The RxNorm product harvest is a separate,
  once-per-refresh command, never inside `db:rebuild`.
- Exact copy (spec §5.2, §5.3):

  | Where | Text |
  |---|---|
  | Same-ingredient line | "{Drug} is in {A} and {B}." (three or more: "{A}, {B} and {C}") |
  | Fold title | "Only inside one product" |
  | Pair line | "{A} + {B} · also inside {P}" |
  | Compare verdicts | "Same medicine", "Shares an ingredient", "Same drug class", "Different medicines" |
  | Compare details | "Both contain {X}, {Y} and {Z}.", "Both contain {X}. {B} also contains {Y} and {Z}.", "Together, they are two sources of {X}." |
  | Compare label | "Active ingredients" for a combination |

- Ingredient names display as `generic_name`, exactly as Compare shows "Active ingredient" today.
  So the copy reads "acetaminophen", not the mockup's "paracetamol".
- Caps:
  - 25 entries per check or shelf (unchanged numbers, now counting entries);
  - `MAX_INGREDIENTS = 60` distinct ingredients per check, else HTTP 400 (my call).
- Commits:
  - the repo's style: a plain-sentence subject, a why-first body;
  - **no `Co-Authored-By` or any attribution trailer**;
  - British spelling in prose.
- Shared Postgres: touch only the `medguard` database. Cloud SQL and deploys only in Task 16,
  and only on the owner's word.

## Review Focus

Each line is pinned by a test in the task named.

1. **One brand string, two ingredient sets** (a brand family, or the same name in the US and
   SG). It must come back as ambiguous with both candidates, never a union. Task 6:
   `'a brand with two ingredient sets is ambiguous, never a union'`.
2. **The same product entered twice, or in two spellings** (`Excedrin`, `EXCEDRIN`). It is one
   entry and raises no same-ingredient finding. Task 7: `'the same product entered twice is one
   entry'`.
3. **Two salt forms in one product mapping to one DDInter drug** count once. Task 1:
   `'a product whose ingredients map to one drug twice keeps it once'`.
4. **A shelf entry when its product is re-imported.** The product id is stable and the shelf
   row survives. Task 9: `'a shelf entry survives a re-import of its product'`.
5. **An INN that is a substring of a brand** ("Paracetamol" in "Axcel Paracetamol-120"). An
   exact drug hit hides products that merely contain the query. Task 8: `'an exact generic hit
   hides products that merely contain it'`.

---

## File map

| File | Responsibility |
|---|---|
| `medguard-api/db/schema.sql`, `db/grants.sql` | `products`, `product_ingredients`, `formulary_combinations`; shelf `product_id` |
| `medguard-api/db/products.js` (new) | `ingredientKey`, `partitionProducts`, `syncProducts`: the one product writer |
| `medguard-api/db/missing-ingredients.js` (new) | `writeMissingIngredients`: the committed list `db/data/ingredients-not-in-ddinter.json` |
| `medguard-api/db/rxnav.js` (new) | `get`, `each`, lifted from `db/pndf-aliases.js` unchanged |
| `medguard-api/db/rxnorm-products.js` (new) | the harvest, writing `db/data/rxnorm-products.json` (`npm run db:rxnorm-products`) |
| `medguard-api/db/import-rxnorm-products.js` (new) | US products from that file (in `db:rebuild`) |
| `db/import-hsa.js`, `db/import-pndf.js`, `db/pndf-normalise.js` | SG products incl. `&&` combinations; PNDF combination generics |
| `medguard-api/src/services/resolve.js` (new) | `resolveEntries`; `drugNameMatches` joins `nameMatch.js` |
| `medguard-api/src/services/attribution.js` (new) | `attributePairs`, `sameIngredient` (pure) |
| `src/services/{interactions,drugs,users}.js`, `src/routes/{interactions,drugs,public,me,schemas}.js` | entries, product rows and profiles, the shelf |
| `medguard-mcp/src/{client,server}.js` | product names and ids; four new lines of output |
| `medguard-agent/medguard_agent/skills/{regimen-review,name-resolution}/SKILL.md` | what the new fields mean |
| `medguard/src/util/selection.js` (new) | `splitSelection`: `product:<id>` tokens |
| `medguard/src/composables/{useDrugSearch,usePublicDrugProfile}.js`, `stores/store.js`, `components/{InteractionReadout,SeverityBlock}.vue`, `views/{InteractionsView,CompareView,DashboardView}.vue` | the agreed layouts |
| `medguard-api/db/contract-brand-columns.sql` (new) | drops `drug_brands` and `drugs.brand_names` once nothing reads them |

---

### Task 1: Product tables, the product writer, and the list

**Files:**
- Modify: `medguard-api/db/schema.sql` (after `drug_formulary`), `medguard-api/db/grants.sql`
- Create: `medguard-api/db/products.js`, `medguard-api/db/missing-ingredients.js`,
  `medguard-api/test/products.test.js`
- Test: `medguard-api/test/integration.test.js`, `medguard-api/test/integration-accounts.test.js`

**Interfaces:**
- Produces:
  - `ingredientKey(drugIds: number[]) -> string`: ids deduplicated, sorted numerically,
    joined with `+`, e.g. `"12+340"`.
  - `partitionProducts(candidates: {brand, ingredients: string[]}[], drugFor: Map<string, number>) -> { complete: {brand, drugIds: number[]}[], missing: {ingredient: string, brands: string[]}[] }`.
    `complete` holds only candidates whose every ingredient is in `drugFor`. `missing` holds one
    row per absent ingredient, with its brands sorted.
  - `syncProducts(client, { countryCode, source, products: {brand, drugIds}[] }) -> { inserted, unchanged, removed, keptForShelves }`.
  - `writeMissingIngredients(source: string, missing) -> void`.

- [ ] **Step 1: Schema.**
  - Add `medguard.products`: `product_id` identity PK; `brand VARCHAR(200) NOT NULL`;
    `country_code CHAR(2)` with the same CHECK as `drug_brands`; `source VARCHAR(40)`;
    `ingredient_key TEXT NOT NULL`; `created_at`.
  - Its unique index is on `(country_code, source, lower(brand), ingredient_key)`, plus indexes
    on `lower(brand)` and `ingredient_key`.
  - Add `medguard.product_ingredients(product_id FK products ON DELETE CASCADE, drug_id FK drugs ON DELETE CASCADE, PK (product_id, drug_id))`.
  - Write a comment block in the file's voice: the source of truth for brands, the identity
    includes the ingredient set, and reference data is never written at runtime.
  - In `grants.sql`, add both tables to the reference REVOKE/GRANT SELECT lists.
- [ ] **Step 2: Write the failing unit tests in `test/products.test.js`.**
  - `ingredientKey([340, 12, 12])` → `'12+340'`.
  - `'a product whose ingredients map to one drug twice keeps it once'`: `partitionProducts`
    with ingredients `['paracetamol', 'paracetamol (as x)']`, both mapped to 7, gives
    `drugIds: [7]`.
  - A candidate with one unmapped ingredient is absent from `complete`, and that ingredient
    appears in `missing` with its brand.
  - `writeMissingIngredients('hsa', …)` into a temp copy replaces only the `hsa` section, and its
    output is byte-identical on a second run. Use sorted keys, at most 10 brands per ingredient
    plus the count.
- [ ] **Step 3:** Run `cd medguard-api && node --test test/products.test.js`. Expected: FAIL,
  because the module is missing.
- [ ] **Step 4: Implement both modules.**
  - `syncProducts` upserts by the natural key, so a product's id never changes. It inserts
    ingredient rows for new products only, all inside the caller's transaction.
  - Products of `(countryCode, source)` absent from the new list are deleted, unless a
    `patient_medications.product_id` references them (that column arrives in Task 9; guard with
    `to_regclass`/column existence). Kept ones are counted in `keptForShelves`.
  - The list file has the shape `{ "<source>": { "<ingredient>": { "products": n, "brands": [...] } } }`,
    written atomically (tmp then rename), the way `db/pndf-aliases.js` writes its file.
  - `syncProducts` reads and writes only rows of its own `(countryCode, source)`. One import can
    therefore never relabel or remove another's: this is the product model's form of the old
    brand-loss guard.
- [ ] **Step 5: Integration tests.**
  - `'products and their ingredients agree on the ingredient key'`: zero rows where
    `ingredient_key` differs from `string_agg` of the product's `drug_id`s ordered numerically.
  - In `integration-accounts.test.js`: the API login can `SELECT` both tables and cannot
    `INSERT`/`UPDATE`/`DELETE` them, the same pattern as the existing `pharmacist_domains`
    assertion.
- [ ] **Step 6:** Run `npm run db:schema`, then `npm test`. Expected: all pass, with the new
  tables empty.
- [ ] **Step 7:** Commit:
  - `git add` the files above.
  - Subject: "Product tables: a brand is a product with one or more ingredients".

### Task 2: Harvest RxNorm's products

**Files:**
- Create: `medguard-api/db/rxnav.js`, `medguard-api/db/rxnorm-products.js`,
  `medguard-api/db/data/rxnorm-products.json`
- Modify: `medguard-api/db/pndf-aliases.js` (import `get`/`each` from `rxnav.js`),
  `medguard-api/package.json` (`"db:rxnorm-products": "node db/rxnorm-products.js"`)
- Test: `medguard-api/test/products.test.js`

**Interfaces:**
- Produces:
  - `productSets(sbds: {rxcui, ingredients: {in, pin, name}[]}[]) -> {sbds: string[], ingredients: {in, pin, name}[]}[]`:
    one entry per distinct ingredient set, compared by `in`, and sorted.
  - The file `db/data/rxnorm-products.json`, shaped
    `{ "<brand>": [ { "sbds": [...], "ingredients": [ { "in", "pin", "name" } ] } ] }`, with
    keys sorted.

- [ ] **Step 1: Failing unit tests.**
  - Two SBDs with the same ingredient set collapse to one entry listing both SBDs.
  - Two SBDs with different sets give two entries.
- [ ] **Step 2:** Run `node --test test/products.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** The brand list is the union of `brands` in
  `db/data/rxnorm-cache.json`. For each brand:
  1. Call `GET /drugs.json?name=<brand>` and keep SBD and BPCK concepts whose name ends
     `[<brand>]`, case-insensitive.
  2. For each one, call `GET /rxcui/{id}/related.json?tty=IN+PIN`.
  3. Pair each PIN with its IN by `GET /rxcui/{pin}/related.json?tty=IN`.

  Run all I/O first, through `each` at concurrency 6 with `get`'s retries. Write nothing if any
  lookup fails, and write atomically. Support `--only a,b,c` for verification.
- [ ] **Step 4: Verify the relation before relying on it.** Run
  `npm run db:rxnorm-products -- --only Augmentin,Tylenol,Excedrin,Locoid` and print the sets.
  Expected:
  - Augmentin → {amoxicillin, clavulanate};
  - Tylenol → a set of {acetaminophen}, plus any other Tylenol-named sets as separate entries;
  - Excedrin → sets that include {acetaminophen, aspirin, caffeine};
  - Locoid → {hydrocortisone, with PIN hydrocortisone butyrate}.

  If RxNav answers otherwise, ledger a ruling and adjust Step 3, not the expectation.
- [ ] **Step 5:** Run the full harvest: `npm run db:rxnorm-products`. This is roughly 20,000
  RxNav calls, about 20 to 40 minutes, and needs no permission. Record the brand and product
  counts and the runtime in the ledger.
- [ ] **Step 6:** Run `node --test test/products.test.js`. Expected: PASS.
- [ ] **Step 7:** Commit:
  - the new files, `pndf-aliases.js` and `package.json`;
  - subject: "Harvest RxNorm's own products, so a US brand carries its real ingredients".

### Task 3: US products from the harvest

**Files:**
- Create: `medguard-api/db/import-rxnorm-products.js`
- Modify: `medguard-api/db/rebuild.js`. Add `'import-rxnorm-products.js'` after
  `'sync-brands.js'`; the old path stays until Task 14.
- Test: `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes: `syncProducts`, `partitionProducts` and `writeMissingIngredients` (Task 1); the
  Task 2 file.
- Produces: US/`rxnorm` products.

- [ ] **Step 1: Failing integration tests.**
  - `'Augmentin is one US product: amoxicillin and clavulanic acid'`. Exactly one US product
    row has `lower(brand) = 'augmentin'` and that ingredient set, and its ingredient drug names
    are `['Amoxicillin', 'Clavulanic acid']`.
  - `'Amoxicillin is the single ingredient of a US product'`.
  - `'Excedrin is a US product containing acetaminophen'`. Task 7 relies on it.
- [ ] **Step 2:** Run `npm test`. Expected: those three FAIL.
- [ ] **Step 3: Implement the import.** Map an ingredient to a DDInter drug, in this order:
  1. the PIN, if a cached drug's `rxcui` equals it;
  2. otherwise the IN, by a cached `rxcui`;
  3. otherwise the IN, by `ingredient_rxcui`.

  Ties go to the drug whose name has no route bracket, then the lowest id.

  Build `drugFor` keyed by the RxNorm ingredient name, from this mapping. Pass candidates whose
  `ingredients` are those names to `partitionProducts`, so `missing` reads in RxNorm's names.
  Then:
  - call `syncProducts(client, { countryCode: 'US', source: 'rxnorm', products })` and
    `writeMissingIngredients('rxnorm', missing)`;
  - print inserted, unchanged, removed and kept;
  - print how many brands that resolve today through `brand_names` now go on the list. This is
    spec §5.1's intended consequence.
- [ ] **Step 4:** Run `npm run db:rebuild`, then `npm test`. Expected: all pass. Commit the list
  file.
- [ ] **Step 5:** Commit:
  - the new script, `rebuild.js`, the list file and the test;
  - subject: "US brands as products, from RxNorm's own records".

### Task 4: Singapore products, combinations included

**Files:**
- Modify: `medguard-api/db/import-hsa.js`, `medguard-api/db/hsa-normalise.js` (export
  `productCandidates`)
- Test: `medguard-api/test/products.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:**
- Produces: `productCandidates(rows) -> { candidates: {brand, ingredients: string[]}[], counts }`.
  It skips veterinary rows and rows with no brand. A single-ingredient row has one ingredient;
  an `&&` row has several.

- [ ] **Step 1: Failing tests.**
  - Unit: a row with `Activeingredients: 'PARACETAMOL && CAFFEINE'` gives one candidate with
    both normalised ingredients.
  - Integration: `'Singapore combination products are imported, each with all its ingredients'`.
    Count SG products with more than one ingredient, greater than 0. Every one of them has as
    many `product_ingredients` rows as its key has ids.
  - Integration: `'every product's country matches its source'`. `rxnorm` is only US, and `hsa`
    only SG.
- [ ] **Step 2:** Run the tests. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Resolve every distinct ingredient with the existing three-column query.
  - Then `partitionProducts`,
    `syncProducts(client, { countryCode: 'SG', source: 'hsa', products })` and
    `writeMissingIngredients('hsa', missing)`.
  - Keep the `drug_brands` insert and `REBUILD_BRAND_NAMES` for single-ingredient rows until
    Task 14. Legal status stays per drug, from single-ingredient rows, as today.
  - Print the combination count against today's 791, and the combinations sent to the list.
- [ ] **Step 4:** Run `npm run db:rebuild` and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Singapore combinations come in as products instead of being skipped".

### Task 5: The PNDF's combination generics

**Files:**
- Modify: `medguard-api/db/schema.sql`, `db/grants.sql`, `db/pndf-normalise.js`,
  `db/import-pndf.js`
- Test: `medguard-api/test/pndf-normalise.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:**
- Produces:
  - `combinationGenerics(tables) -> {id, name, parts: {name, salt, otherNames}[]}[]`, with
    `CORRECTIONS` applied as `singleGenerics` does.
  - The table `formulary_combinations(country_code, source, ingredient_key, name, PK (country_code, source, ingredient_key))`,
    read-only for the API.

- [ ] **Step 1: Failing tests.**
  - Unit, on the committed workbook: Co-Amoxiclav's parts are amoxicillin and clavulanic acid,
    by `s_genname`. Take `name` from the genlvl2 generic-name column (find it with `pndfTables`).
    If there is none, join the part names with `' + '`, and ledger that choice.
  - Integration: `'a combination the PNDF lists is recorded by its ingredient set'`. Augmentin's
    `ingredient_key` is in `formulary_combinations`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Match each part with the existing matcher.
  - Insert fully matched sets, replaced wholesale in the same transaction as `drug_formulary`.
  - Write incomplete sets to `writeMissingIngredients('pndf', …)`.
  - Print the counts.
- [ ] **Step 4:** Run `npm run db:rebuild` and `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Record the PNDF's combinations by their ingredients".

### Task 6: Resolve names to entries

**Files:**
- Create: `medguard-api/src/services/resolve.js`
- Modify: `medguard-api/src/services/nameMatch.js` (add `drugNameMatches`, the three drug
  columns; leave `nameMatches` for its remaining callers until Task 14),
  `src/services/interactions.js` (`resolveDrugIds` delegates to `resolveEntries`)
- Test: `medguard-api/test/integration.test.js`

**Interfaces:**
- Produces: `resolveEntries(pg, { names = [], productIds = [] }) -> { entries, unresolved, ambiguous }`.
  - `entry = { key, name, kind: 'drug'|'product', productId: number|null, ingredients: {drugId, drugName}[] }`.
  - `key` is `drug:<id>`, or `product:<lower(brand)>:<ingredient_key>`.
  - `ambiguous = { name, candidates: {productId, brand, countryCodes: string[], ingredients: string[]}[] }[]`.
- Rules:
  1. A name matching the drug columns is a drug entry, whatever brands share it. A generic is
     not a trade name.
  2. Otherwise, products with `lower(brand) = name`, across countries. One distinct
     `ingredient_key` makes a product entry, with `productId` the lowest id of that set. Two or
     more are ambiguous.
  3. Otherwise the name is unresolved.
  4. A `productId` that doesn't exist is unresolved, as `#<id>`.
  5. Entries are de-duplicated by `key`.

- [ ] **Step 1: Failing integration tests.**
  - `'a generic name resolves to its drug before any brand'` (`'Paracetamol'` →
    Acetaminophen).
  - `'a brand resolves to its product and its ingredients'` (`'Augmentin'`).
  - `'a brand with two ingredient sets is ambiguous, never a union'`. Insert two products
    `'Zz Test'` with different keys inside a `BEGIN … ROLLBACK` on the admin pool, the pattern
    `integration-accounts.test.js` uses, and assert one `ambiguous` with two candidates and no
    entry.
  - `'a product id resolves to that product'`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** with two set-based queries over `unnest`, never one per name.
  `checkInteractions` keeps its current return shape, built from the union of entry
  ingredients.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including the existing check tests.
- [ ] **Step 5:** Commit: "Resolve a name to what was entered: a drug, a product, or an
  ambiguity".

### Task 7: Checks that know products

**Files:**
- Create: `medguard-api/src/services/attribution.js`
- Modify: `src/services/interactions.js`, `src/routes/interactions.js`, `src/routes/schemas.js`
- Test: `medguard-api/test/products.test.js` (pure), `test/integration.test.js`,
  `test/api.test.js`

**Interfaces:**
- Consumes: `resolveEntries` (Task 6).
- Produces:
  - `attributePairs(rows: {drug_1, drug_2}[], entries) -> rows + { between: [string, string][], inside: string[] }`.
    `between` holds pairs of different entries, one contributing each drug, sorted and
    de-duplicated. `inside` holds entries containing both drugs.
  - `sameIngredient(entries) -> { drug: string, entries: string[] }[]` for a drug reached
    through two or more entries.
  - `checkInteractions(pg, names, productIds = []) -> { interactions, unresolved, ambiguous, duplications, unpublished, sameIngredient, entries }`.
    `interactions` and `unpublished` rows carry `between` and `inside`, and the call throws a
    400 (`err.statusCode = 400`) above `MAX_INGREDIENTS = 60`.
  - `listForDrug` adds `combination: { name, ingredients: string[] } | null`. For a product entry
    it returns empty interactions and the combination.
  - `POST /api/interactions/check` accepts `products: integer[]` beside `drugs`. The 25 cap
    covers both together, enforced in the handler as 400. The response carries the new fields.

- [ ] **Step 1: Failing unit tests.** Use the spec's §5.2 worked example as fixture entries:
  Biogesic {Acetaminophen}, Neozep {Phenylephrine, Chlorpheniramine, Acetaminophen}, Medicol
  {Ibuprofen}.
  - Acetaminophen + Chlorpheniramine: `between [['Biogesic','Neozep']]`, `inside ['Neozep']`.
  - Acetaminophen + Ibuprofen: `between [['Biogesic','Medicol'],['Medicol','Neozep']]`.
  - Phenylephrine + Chlorpheniramine: `between []`, `inside ['Neozep']`.
  - `sameIngredient` → `[{ drug: 'Acetaminophen', entries: ['Biogesic','Neozep'] }]`.
- [ ] **Step 2: Failing integration tests.**
  - `'one ingredient through two products is reported, with both products'`: Tylenol and
    Excedrin.
  - `'the same product entered twice is one entry'`: `['Excedrin','EXCEDRIN']` gives no
    `sameIngredient`.
  - `'more than 60 ingredients is refused'`, using a service call that builds 61 drug names.
- [ ] **Step 3:** Run them. Expected: FAIL.
- [ ] **Step 4: Implement.** `findDuplications` stays over the distinct ids, so a same drug
  never doubles as a same class.
- [ ] **Step 5:** Run `npm test`. Expected: PASS. `api.test.js` covers the body schema (the
  cap) and the OpenAPI document.
- [ ] **Step 6:** Commit: "A check names the products behind each pair, and one ingredient
  taken twice".

### Task 8: Search, profiles and parsing

**Files:**
- Modify: `src/services/drugs.js`, `src/routes/drugs.js`, `src/routes/public.js`,
  `src/routes/schemas.js`
- Test: `test/integration.test.js`, `test/api.test.js`

**Interfaces:**
- **`searchDrugs(pg, q, limit)`** returns drug rows and product rows.
  - Drug rows: `{ kind: 'drug', drug_name, generic_name, matched_alias }`. They no longer carry
    `matched_brand`.
  - Product rows: `{ kind: 'product', product_id, brand, country_code, ingredients: string[] }`.
  - Drug rows come first, ranked as today. Product rows rank by exact brand, then prefix, then
    substring.
  - When any drug matches exactly (name, generic or alias), product rows whose brand only
    contains the query are dropped.
- **`getDrug(pg, name)`** returns one of:
  - `{ kind: 'drug', …today's fields, brand_names }`, where `brand_names` is computed from
    single-ingredient products;
  - `{ kind: 'product', product_id, brand, country_code, ingredients: {drug_name, generic_name, class_atc, class_name}[] }`;
  - `{ kind: 'ambiguous', candidates }`.

  The route answers 409 `{ success: false, error: 'ambiguous', candidates }` for the last.
- **`getPublicProfile(pg, { name, productId })`** returns one of:
  - **a single-ingredient product** (or a drug): the drug shape, plus `kind: 'drug'` and
    `ingredients: [{genericName, className, classAtc}]`;
  - **a combination**: `{ kind: 'product', brand, ingredients, markets, formularies }`.
    - `markets` lists products with the same `ingredient_key`, grouped by country, with empty
      `legalStatuses`.
    - `formularies` is `['pndf']` when the key is in `formulary_combinations`.

  New route `GET /api/public/products/:id` (public rate limit, identity only).
  `GET /api/public/drugs/:name` uses the same function and answers 409 for ambiguous.
- **`parsePrescription`** rows are one of:
  - `{ kind: 'drug', drug_name, matched_text }`;
  - `{ kind: 'product', product_id, brand, ingredients, matched_text }`;
  - `{ kind: 'ambiguous', matched_text, candidates }`.

  The longest match wins and consumes its span, as today.

- [ ] **Step 1: Failing tests.** Rewrite the existing
  `'a brand resolves to the drug it belongs to, and to no neighbour'` deliberately:
  - Nexium still gives Esomeprazole alone;
  - Augmentin gives exactly one product row with both ingredients;
  - its old "includes Amoxicillin and Clavulanic acid as drug rows" line is replaced. Say why in
    the commit.

  Add:
  - `'searching a brand returns one row per product'`;
  - `'an exact generic hit hides products that merely contain it'`: "Paracetamol" returns no
    product whose brand merely contains it;
  - `'a combination profile lists each ingredient with its class'`: Augmentin's public profile;
  - `'parsing a combination brand returns the product, not one ingredient'`: "Augmentin 625 mg
    BID".

  In `api.test.js`, the existing assertion that public routes never return interaction fields
  covers `/api/public/products/:id` too.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Product row lookups use `products` + `product_ingredients`, never
  `brand_names`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Search, profiles and prescription parsing read products".

### Task 9: The shelf holds products

**Files:**
- Modify: `db/schema.sql`, `src/services/users.js`, `src/routes/me.js`
- Test: `test/integration-accounts.test.js`

**Interfaces:**
- Schema:
  - `patient_medications.product_id INTEGER NULL REFERENCES products ON DELETE RESTRICT`.
  - `drug_id` drops NOT NULL.
  - CHECK `(drug_id IS NULL) <> (product_id IS NULL)`, added in a `DO` block if absent.
  - Unique `(patient_id, product_id)`; the existing `(patient_id, drug_id)` stays.
- `addMedication(pg, patientId, { drug, productId, label }) -> { added, unresolved, limit, badLabel, ambiguous }`.
  - A brand name resolves as in Task 6, and a product is stored by `product_id`.
  - A product's `label` must equal its brand, ignoring case, or be null, in which case it is the
    brand.
  - `MAX_SHELF` (25) counts rows.
- `listMedications` rows are `{ kind, drug_id, product_id, drug_name, brand, label, ingredients }`.
- `removeMedication(pg, patientId, { drugId, productId })`.
- Routes:
  - `POST /api/me/medications` takes `{ drug?, product_id?, label? }`, exactly one of the
    first two;
  - new `DELETE /api/me/medications/products/:productId`;
  - the shelf check passes `names` and `productIds` to `checkInteractions` and returns the
    Task 7 envelope.

- [ ] **Step 1: Failing tests.**
  - `'two products sharing an ingredient can both be on a shelf, and the check flags it'`:
    Tylenol and Excedrin, then `sameIngredient` names both.
  - `'a product label must be the product's own brand'`.
  - `'a shelf entry survives a re-import of its product'`: run `syncProducts` again with the
    same list, and the row and its `product_id` are unchanged.
  - Keep the existing invariant tests: rows belong to the account, and there is no free text.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Apply `db:schema`, which is idempotent.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "The medicine shelf saves products, so two sources of one ingredient
  show".

### Task 10: The MCP speaks products

**Files:**
- Modify: `medguard-mcp/src/client.js` (`checkInteractions(drugs, products)`),
  `medguard-mcp/src/server.js`
- Test: `medguard-mcp/test/server.test.js`, `medguard-mcp/test/http.test.js` (fake API fixtures)

**Interfaces:**
- `checkInteractions` and `checkInteraction` accept optional
  `products: z.array(z.number().int()).max(25)`. Text output adds, in this order after the
  CRITICAL/CAUTION lines:
  - `SAME INGREDIENT (not an interaction, and not graded): {drug} is in {A} and {B}. Report this as two products containing one ingredient.`
  - each pair suffixed ` — via {A} + {B}`, and ` (also inside {P})` where applicable;
  - `ONLY INSIDE ONE PRODUCT (the maker combined these; not something to change at the counter): …`;
  - `AMBIGUOUS: "{name}" matches several products ({brand}: {ingredients} [product {id}]; …). Nothing was checked for it; call again with its product id.`,
    placed before the unresolved line.

  `structuredContent` adds `sameIngredient`, `ambiguous` and `entries`.
- `searchDrugs` lists product rows as `{brand} ({ingredients}) [product {id}]`.
- `getDrugInfo` handles a product profile, and answers ambiguous as above.
- `listInteractionsBySeverity` on a combination says
  `{name} is a combination of {ingredients}. Ask about each ingredient by name, or check them together with checkInteractions.`

- [ ] **Step 1: Failing tests in `server.test.js`.** The stubbed client returns each new field.
  - Assert each line's text.
  - Assert that neither "compatible" nor a severity word appears in the SAME INGREDIENT and
    ONLY INSIDE lines.
  - Assert that `products` passes through to the client.
- [ ] **Step 2:** Run `cd medguard-mcp && npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npm test`. Expected: PASS (42 + new).
- [ ] **Step 5:** Commit: "The MCP names the products behind each finding".

### Task 11: The agent's skills

**Files:**
- Modify: `medguard-agent/medguard_agent/skills/regimen-review/SKILL.md`,
  `skills/name-resolution/SKILL.md`
- Test: `medguard-agent/test_agent.py` (existing guards)

- [ ] **Step 1: Update `regimen-review`.** Describe `sameIngredient`, pairs only inside one
  product, and `ambiguous`. They are classifications or non-lookups, never severities. Add
  reporting order: same ingredient after the critical interactions.
- [ ] **Step 2: Update `name-resolution`.** An ambiguous name is recovered by calling again
  with the product id from `searchDrugs`.
- [ ] **Step 3:** Run `cd medguard-agent && .venv/Scripts/python -m pytest -q`. Expected: 14
  passed. The guard that no skill states a severity for a named pair still passes. **Calls no
  model.**
- [ ] **Step 4:** Commit: "Tell the agent what the product findings mean".

### Task 12: Website search and Check

**Files:**
- Create: `medguard/src/util/selection.js` (+ `selection.test.js`)
- Modify: `composables/useDrugSearch.js`, `stores/store.js`, `views/InteractionsView.vue`,
  `components/InteractionReadout.vue`, `components/SeverityBlock.vue`
- Test: `useDrugSearch.test.js`, `store.test.js`, `InteractionReadout.test.js`,
  `SeverityBlock.test.js`

**Interfaces:**
- `splitSelection(values: string[]) -> { drugs: string[], products: number[] }`. A value
  `product:<id>` is a product.
- `useDrugSearch`:
  - Product rows become items `{ value: 'product:<id>', title: brand }`.
  - A single-ingredient item reads `heading` = the ingredient, `subtitle` = `Brand: {brand}`, as
    today.
  - A combination reads `heading` = brand, `subtitle` = the ingredients joined with ` + `.
- `store.checkInteractions(values)` posts `{ drugs, products }` and keeps `sameIngredient`,
  `ambiguous` and `entries`.
- **The readout, in order:**
  1. the same-ingredient strip, using the exact copy;
  2. the interaction list, of rows whose `between` is not empty, each with its `between` line,
     plus "also inside {P}";
  3. the fold "Only inside one product", grouped by product, for rows whose `between` is empty;
  4. the ambiguous strip, reusing `.warn-strip`, since nothing was looked up.

  Severity badges are unchanged, and the `labels` map still applies to drug-entry names. The
  ambiguous strip says which name matched several products and asks the pharmacist to pick one.
- **Prescription paste** (`InteractionsView`), following Task 8's parse rows:
  - a `product` row fills a slot with `product:<id>` and its brand as the label;
  - an `ambiguous` row fills an empty slot's search box with its `matched_text`, so the dropdown
    offers the candidates and the pharmacist picks.

- [ ] **Step 1: Failing tests.**
  - `splitSelection`.
  - `useDrugSearch` items for both product kinds.
  - The readout with the §5.2 fixture:
    - the strip text is "Acetaminophen is in Biogesic and Neozep.";
    - Phenylephrine + Chlorpheniramine is only in the fold;
    - Acetaminophen + Chlorpheniramine shows "Biogesic + Neozep · also inside Neozep".
  - The store posts `products` for product tokens.
- [ ] **Step 2:** Run `cd medguard && npx vitest run`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use tokens and classes from `medguard.css`; add no new colours.
  `--sev-*` stays on findings only, so the same-ingredient strip uses ink and surface tokens.
- [ ] **Step 4:** Run `npx vitest run`, `npm run lint` and `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: "Check shows products, the pairs they bring together, and one
  ingredient twice".

### Task 13: Website Compare and the shelf

**Files:**
- Modify: `composables/usePublicDrugProfile.js`, `views/CompareView.vue`,
  `views/DashboardView.vue`, `stores/store.js`
- Test: `usePublicDrugProfile.test.js`, `CompareView.test.js`

**Interfaces:**
- `verdictFor(a, b)` compares `ingredients[].genericName` as sets.
  - **Both single:** today's three answers.
  - **Equal sets:** `{ label: 'Same medicine', detail: 'Both contain X, Y and Z.' }`.
  - **Overlap:** `{ label: 'Shares an ingredient', glyph, detail, sources: 'Together, they are two sources of X.' }`.
  - **Otherwise:** "Different medicines".

  Product names in the detail come from `profile.brand`. Pick the glyph within the design
  system's tokens; ∩ is a placeholder.
- The profile loads by `GET /api/public/products/:id` for a product token, and by name
  otherwise.
- A combination card reads "Active ingredients", each with its class.
- **The shelf:**
  - `store.addMedication` posts `product_id` for tokens;
  - `removeMedication` uses the products route;
  - the shelf's readout is Task 12's component, unchanged.

- [ ] **Step 1: Failing tests.**
  - `verdictFor` for {acetaminophen} vs {phenylephrine, chlorpheniramine, acetaminophen} gives
    "Shares an ingredient":
    - detail "Both contain acetaminophen. Neozep also contains phenylephrine and
      chlorpheniramine.";
    - sources "Together, they are two sources of acetaminophen.".
  - Equal sets give "Same medicine".
  - `CompareView` renders "Active ingredients" and the sources line, and still shows no
    formulary line for an empty list.
  - The page still carries its "does not tell you whether two medicines are safe to take
    together" line, as spec §5.3 requires.
- [ ] **Step 2:** Run `npx vitest run`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4:** Run `npx vitest run`, `npm run lint` and `npm run build`. Expected: PASS.
- [ ] **Step 5:** Commit: "Compare answers combinations from their ingredients".

### Task 14: Retire the old brand columns

**Files:**
- Delete: `db/brand-columns.js`, `db/sync-brands.js`
- Create: `db/contract-brand-columns.sql`, which drops `medguard.drug_brands` and
  `medguard.drugs.brand_names`, refusing via a `DO` block unless US and SG products both exist
- Modify:
  - `db/import-hsa.js` (no `drug_brands`);
  - `db/enrich-rxnorm.js`: no `brand_names` write; `--brands` selects drugs whose cache entry
    has no brands;
  - `db/rebuild.js` (drop `sync-brands.js`);
  - `db/schema.sql`: remove `drug_brands` and the `brand_names` column from the CREATE;
  - `db/grants.sql` (remove `drug_brands`);
  - `db/pipeline-stats.js` (products funnel);
  - `src/services/nameMatch.js` (delete the four-column `nameMatches` once unused);
  - `package.json`: remove `db:brands`; add `"db:contract-brands"`, which runs the script
    through `db/_psql.js`.
- Test: `test/integration.test.js`

- [ ] **Step 1: Rewrite the tests that pinned the old pair. The commit says why.**
  - `'every pooled brand is also recorded against a country'` and
    `'every country-scoped brand is resolvable'` become `'every product has at least one ingredient'`
    and `'every product brand resolves to its product'` (via `resolveEntries`).
  - Brand coverage becomes the share of drugs in at least one product. Set its floor to the value
    measured after Task 4, minus five points, and write the measured value in the comment.
  - Add `'the old brand columns are gone'`.
  - Any remaining test that reads `brand_names` or `drug_brands` takes its brand from `products`
    instead. That includes `'a brand name resolves through checkInteractions'`,
    `'searchDrugs resolves a brand name…'`, `'parsing resolves brands and aliases…'` and
    `'a common drug resolves by brand name'`.
- [ ] **Step 2:** Run `npm run db:contract-brands`, then `npm run db:rebuild`, then `npm test`.
  Expected: PASS.
- [ ] **Step 3:** Run all suites:
  - API `npm test`, and also with `DB_NAME=` unset, as CI runs it;
  - MCP `npm test`;
  - agent `pytest -q`;
  - SPA `npx vitest run`, `npm run lint` and `npm run build`.

  Expected: all PASS.
- [ ] **Step 4:** Commit: "Retire drug_brands and brand_names: products are the only brand
  store".

### Task 15: Documents

**Files:**
- `CLAUDE.md`. The sections to update:
  - Stack figures;
  - Commands: `db:rxnorm-products`, `db:contract-brands`, the `db:rebuild` step list, and
    removing `db:brands`;
  - Architecture §1: the tables;
  - Architecture §3: entries, `sameIngredient`, `ambiguous`, `between`/`inside`;
  - Architecture §5 (the MCP) and §7 (the website);
  - the gotchas: remove the brand-loss trap paragraphs, now obsolete, and replace them with the
    product rules;
  - the three deliberate denormalisations: `brand_names` goes, and `ingredient_key` joins with
    its assertion.
- `medguard-api/db/README.md` and `db/data/README.md`: rows for `rxnorm-products.json` and
  `ingredients-not-in-ddinter.json`.
- The spec: an "As built" note.
- `docs/audit/README.md`.
- In the report repo: `appendices/data-provenance.md`, plus the ERD in `figures/make_figures.py`,
  rebuilding `fig2-erd.png`. Commit from inside `docs/report`.

- [ ] **Step 1: Write them.** Every number comes from the last `db:rebuild` and
  `pipeline-stats`, never from memory.
- [ ] **Step 2:** Commit each repo separately: "Document the product model".

### Task 16: Roll out

**Only on the owner's word.** Pass `--project=medguard-501507` on every command.

- [ ] **Step 1: Back up and rebuild Cloud SQL.**
  - GCS export `medguard-<date>-pre-products.sql.gz`, and check it holds every table.
  - `db:rebuild` through the proxy, using the guarded script pattern from 2026-10-21.
  - Fingerprint against local with `COLLATE "C"`.
  - The old API keeps working on the old columns, which are stale but present.
- [ ] **Step 2: Deploy the API**, then check the live `/health`, a product search and a
  combination profile.
- [ ] **Step 3: Deploy the SPA and the MCP**, then redeploy the agent so it has the new skills.
  Check in a browser:
  - Check with Tylenol + Excedrin shows the same-ingredient strip;
  - Compare with Augmentin shows "Active ingredients".
- [ ] **Step 4: Retire the old columns on Cloud SQL.** Run `db:contract-brands` there, then
  fingerprint again.
- [ ] **Step 5:** Record the rollout in the audit doc and commit.
