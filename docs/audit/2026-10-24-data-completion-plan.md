# Data Completion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Before November, MedGuard holds DDInter's full interaction data, recovers products by
checked rules, stores and serves held-back products and every product's strength, form and
route, and survives a live online demo.

**Architecture:**
- **Harvests stay outside the rebuild**, as `db/phfda-harvest.js` does: DDInter's website and
  RxNorm's branded-drug names. Each writes committed files only when complete.
- **`db:rebuild` imports those files offline.** New data gets new tables (`held_back_products`,
  `product_presentations`) and new columns (`interactions.source`, `drugs.interactions_complete`).
- **The API serves the new data** through new fields and endpoints. The MCP phrases the changed
  negatives once each.
- **The agent learns the new wording** and is re-checked once before it is deployed.

**Tech Stack:**
- API: Node 24, Fastify 5, node-postgres, node:test, Postgres 17.
- MCP: `@modelcontextprotocol/sdk` and zod.
- SPA: Vue 3, Vitest.
- Agent: Python ADK, pytest.

**Spec:** `docs/audit/2026-10-24-data-completion-spec.md`. Read §5 (the owner's decisions) and
§6 (the calls made under them).

## Global Constraints

- **Branch flow:** this work is `feature/data-completion` from `develop`, then a PR into
  `develop`, then a release PR into `main`, then the deploy.
- **Severity has one source.** Every level must be DDInter's own, relayed through
  `severityFromLevel()`. The negatives stay distinct at every layer: no known interaction, not
  in the reference data, not checkable, ambiguous, and now held back.
- **Services own all SQL.** `medguard-mcp` holds no database handle. Reference data is never
  written at runtime.
- **`db:rebuild` stays offline and reproducible.** Harvests run outside it, resume after a stop,
  and write their files only when complete.
- **Requests name MedGuard's website, never a person:**
  `MedGuard/1.0 (non-commercial student project; https://medguard-501507.web.app)`.
- **A new table gets a line in `db/grants.sql`.** A denormalisation gets a consistency test.
- **A response field must be declared in its route's schema,** or Fastify strips it. Test
  through the real route, as `test/integration.test.js` does with `buildApp`.
- **Gemini:** one grounding-evaluation run is approved, about 21 billed turns. Any retry beyond
  one failed question needs the owner's word.
- **Housekeeping:**
  - pass `--project=medguard-501507` on every gcloud call;
  - touch only `medguard` on the shared local Postgres;
  - no attribution lines in commits;
  - edit regex text with the Edit tool, never a Bash heredoc through Python, which turned `\b`
    into a backspace in October;
  - add an entry to `docs/audit/report-notes.md` whenever a task lands.

## Review Focus

Each line is pinned by a test in the task named.

1. **A site pair whose two sides disagree on the level** is excluded and listed, never stored.
   Task 1: `'a pair the site lists at two levels is set aside, not stored'`.
2. **A site drug whose name another DDInter id already uses** is reported, never merged into
   the wrong drug. Task 2: `'a site drug never takes over another drug of the same name'`.
3. **A held-back brand that is also a live brand** (Neozep Z+ beside the live Neozep) never
   hides the live product. Task 5: `'a live brand is never answered as held back'`.
4. **A presentation text with no recognisable form** leaves the route unknown, never guessed.
   Task 6: `'a form nobody recognises has no route'`.
5. **A quota error after a lookup has already run** still answers 503 "model busy", never a
   partial answer flagged grounded. Task 7: `'a quota error mid-answer is a failure, not a
   grounded answer'`.

---

### Task 1: Harvest DDInter's website

**Files:**
- Create: `medguard-api/db/ddinter-site.js` (pure),
  `medguard-api/db/ddinter-site-harvest.js` (I/O and `main`)
- Test: `medguard-api/test/ddinter-site.test.js`
- Modify: `medguard-api/package.json`
  (`"db:ddinter-site-harvest": "node db/ddinter-site-harvest.js"`), `/.gitignore`
  (`medguard-api/db/data/ddinter/site-harvest.progress.jsonl`)
- Data (committed when the harvest completes), in `medguard-api/db/data/ddinter/`:
  - `site-pairs.csv`: `ddinter_id_a,ddinter_id_b,level,mechanism`
  - `site-drugs.csv`: `ddinter_id,drug_name,answered`
  - `site-disagreements.csv`
  - `site-harvest.json`

**Interfaces.** Produces, in `db/ddinter-site.js`:
- `SITE = 'https://ddinter2.scbdd.com'`.
- `parseInteractResponse(json) -> { total, rows: [{ partnerId, partnerName, level, mechanism }] }`:
  - `level` is the site's number;
  - `mechanism` is the array of flag names set to `"1"`, in the field order `absorption`,
    `distribution`, `metabolism`, `excretion`, `synergistic_effect`, `antagonistic_effect`,
    `others`.
- `mergeSitePairs(byDrug: Map<id, rows>) -> { pairs: [{ a, b, level, mechanism }], conflicts:
  [{ a, b, levels }], names: Map<id, name> }`:
  - `a < b` by the number after "DDInter";
  - one pair per unordered pair;
  - a pair whose two sides report different levels goes to `conflicts` and is not in `pairs`.
- `provenSiteLevels(overlap: [{ siteLevel, fileLevel, pairs }]) -> Map<number, string>`:
  - **Throws** when any site level's most common file level covers under 98% of that site
    level's overlapping pairs, when two site levels share a most common word, or when a site
    level found in `pairs` has no overlap at all.
  - Otherwise returns site number → DDInter word.

In `db/ddinter-site-harvest.js`:
- `harvestSite({ ids, fetchDrug, progressFile, wait = sleep, log = console.log }) ->
  Promise<Map<id, rows>>`:
  - `fetchDrug(id) -> { status, rows | null }`;
  - progress lines are `{"id","status","total","rows"}`;
  - every partner id not yet seen joins the queue, so drugs MedGuard lacks are found;
  - the run reuses `readProgress` from `db/phfda-harvest.js`;
  - same pacing and failure rules as `harvest()` there, with `PACE_MS = 2000`.

- [ ] **Step 1: Write the failing tests:**
  - `'a site answer reads as partners, levels and mechanisms'`: the digoxin answer captured on
    2026-10-24 (amiodarone `level 3`, `distribution "1"`) parses to `{ partnerId: 'DDInter76',
    partnerName: 'Amiodarone', level: 3, mechanism: ['distribution'] }`.
  - `'one pair per two drugs, ordered by id'`: DDInter554's row for DDInter76 and DDInter76's
    row for DDInter554 merge into one pair, `a: 'DDInter76'`.
  - `'a pair the site lists at two levels is set aside, not stored'`: the two sides at levels 3
    and 2 give `conflicts.length === 1` and no pair.
  - `'the level mapping is proven, not assumed'`:
    - `[{3,'Major',990},{3,'Moderate',10},{2,'Moderate',500},{1,'Minor',40}]` maps 3→Major,
      2→Moderate, 1→Minor;
    - `{3,'Major',90},{3,'Moderate',10}` throws;
    - two site levels whose most common word is Moderate throw.
  - `'a drug found only as a partner is harvested too'`: `ids ['DDInter554']` with a fake whose
    answer names DDInter76 fetches DDInter76 next.
  - `'a half-written last line is fetched again'` and `'three failures at one drug stop the run,
    and what was answered is kept'`: as in `test/phfda-harvest.test.js`.
- [ ] **Step 2:** Run `cd medguard-api; node --test test/ddinter-site.test.js`. Expected: FAIL,
  the modules are missing.
- [ ] **Step 3: Implement both modules.** `main()` runs only when the file is executed directly
  (the entry guard in `db/import-ddinter.js`). It does this:
  1. **Seeds the queue** from `SELECT ddinter_id FROM medguard.drugs WHERE ddinter_id IS NOT
     NULL`, through the admin pool.
  2. **Opens a session.** `GET ${SITE}/server/drug-detail/DDInter554/` gives the `csrftoken`
     cookie and the page's `csrfmiddlewaretoken`.
  3. **Fetches each drug** with `POST ${SITE}/server/interact-with/<id>/`:
     - form-encoded, sending `x-requested-with: XMLHttpRequest`, the cookie, a `referer` of the
       drug page, and the User-Agent;
     - the body copies the DataTables fields captured on 2026-10-24 (`draw`, `columns[...]`,
       `start`, `length`, `search[value]`, `severity`, `mechanism`) with `length=5000`;
     - if `recordsTotal` exceeds the rows returned, page with `start`;
     - a 403 refreshes the session once.
  4. **Proves the mapping.** It builds `overlap` from the local `medguard.interactions`, matching
     pairs by `ddinter_id`, then calls `provenSiteLevels`. A throw writes nothing and exits 1.
  5. **Writes the files**, temporary file then rename:
     - `site-pairs.csv`: `level` is the mapped word, `mechanism` the flags joined with `;`;
     - `site-drugs.csv`: `answered` is `t` for a drug fetched successfully;
     - `site-disagreements.csv`: overlapping pairs whose mapped word differs from the file's;
     - `site-harvest.json`: `{ source, licence: "CC BY-NC-SA 4.0", harvested, drugsAnswered,
       pairs, conflicts, mapping: [...overlap], disagreements }`.
  6. **Prints the summary,** then deletes the progress file.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Harvest DDInter's website: every drug, its partners and levels, the
  mapping proven".
- [ ] **Step 6: Start the harvest** in the background:
  `npm run db:ddinter-site-harvest > <scratchpad>/ddinter-site.log`.
  - About 2,300 drugs, roughly 1–2 hours.
  - Do Tasks 4, 6 and 7 meanwhile.
  - Check for a live node process before restarting it. In October Claude Code killed a shell
    whose node child kept running.
- [ ] **Step 7: When it finishes,** read the summary:
  - the mapping table and the disagreements count;
  - that digoxin's answered row count is about 733;
  - that DDInter76 + DDInter554 is in `site-pairs.csv` as Major.

  Then commit the four data files: "DDInter's website, harvested <date>: <pairs> pairs across
  <drugs> drugs".

### Task 2: Import the site's pairs

**Files:**
- Modify: `medguard-api/db/schema.sql`:
  - `interactions.source VARCHAR(10) NOT NULL DEFAULT 'file'`, CHECK `IN ('file','site')`;
  - `drugs.interactions_complete BOOLEAN NOT NULL DEFAULT false`.
- Modify: `medguard-api/db/import-ddinter.js`, `medguard-api/db/pipeline-stats.js`
- Data: `medguard-api/db/data/rxnorm-cache.json`, refreshed by a local `npm run db:enrich`
- Test: `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes the four data files from Task 1.
- Produces:
  - `interactions` rows with `source = 'site'` for pairs the files lack. Each `level` is a word
    from `DDINTER_LEVELS`, and `mechanism` is the joined flags.
  - New `drugs` rows for answered or partner drugs MedGuard lacked.
  - `drugs.interactions_complete = true` for every drug with `answered = t`.

- [ ] **Step 1: Write the failing integration tests:**
  - `'digoxin and amiodarone carry DDInter's own level, from its website'`:
    `checkInteractions(pg, ['Digoxin','Amiodarone'])` gives one interaction, `level 'Major'`,
    severity `critical`. Its stored row has `source = 'site'`.
  - `'the files' rows are kept whole'`: `count(*) WHERE source='file'` is 160,235.
  - `'every site row is a DDInter level'`: no site row has a level outside
    `Major|Moderate|Minor|Unknown`.
  - `'a site drug never takes over another drug of the same name'`: no two drugs share a
    `ddinter_id`, and every `ddinter_id` in `site-drugs.csv` maps to exactly one drug.
  - `'the brand coverage floor follows the larger drug list'`: re-measure after the import.
    Coverage is measured over all drugs, and the denominator grows by the new drugs. Set the
    floor 2 points under the new figure, with a comment saying why.
- [ ] **Step 2:** Run the integration file. Expected: FAIL.
- [ ] **Step 3: Implement.** In `import-ddinter.js`, after the file rows (now inserted with
  `source 'file'`), in the same transaction:
  1. `\copy` `site-drugs.csv` and `site-pairs.csv` into temp tables.
  2. Insert drugs whose `ddinter_id` is unknown, by name, `ON CONFLICT (drug_name) DO NOTHING`.
     Then `SELECT` any `ddinter_id` still unmapped. The script `\echo`es those collisions and
     `pipeline-stats` counts them.
  3. Insert site pairs not already present, matched by drug ids through `ddinter_id`, with
     `severity` from the same generated `severityCaseSql` and `source 'site'`.
  4. Set `interactions_complete` from `answered`.

  `pipeline-stats.js` gains `--- interactions by source ---` and `--- drugs by coverage ---`.
- [ ] **Step 4: Rebuild and enrich.**
  1. Run `npm run db:rebuild`.
  2. Run `npm run db:enrich`. It calls RxNav for the new drugs only, and this is the one run
     that does.
  3. Run `npm run db:rebuild` again. Expected: offline, and the same counts.
  4. Run the integration file. Expected: PASS.
- [ ] **Step 5: The new drugs may recover products** (spec §6.2).
  - Run `node db/import-phfda.js --dry-run --suggest`.
  - Add any correction that passes Task 4's checks, with its test.
  - Note what the new drugs recovered on their own in the report notes.
- [ ] **Step 6:** Commit: "Import DDInter's website pairs beside its files; record each row's
  source".

### Task 3: "Not checkable" shrinks to what the site could not cover

**Files:**
- Modify: `medguard-api/src/services/classes.js` (`findUnpublishedCategoryDrugs`),
  `medguard-api/src/services/interactions.js` (the comment above `unpublishedPairs`)
- Modify: `medguard-mcp/src/server.js` (`notCheckableText` and the tool descriptions at lines
  ~34–40, ~214 and ~302)
- Modify: `medguard/src/components/InteractionReadout.vue` (~118, ~206, ~242),
  `medguard/src/stores/store.js:148`
- Modify: `medguard-agent/medguard_agent/skills/severity-and-negatives/SKILL.md` and
  `references/ddinter-coverage.md`
- Test: `medguard-api/test/integration.test.js` (the four tests at ~1021–1075),
  `medguard-mcp/test/server.test.js`, `medguard/src/components/InteractionReadout.test.js`,
  `medguard-agent/test_agent.py`

**Interfaces.**
- `findUnpublishedCategoryDrugs` keeps its signature and adds `AND NOT d.interactions_complete`.
- `UNPUBLISHED_ATC` stays `['C','G','J','M','N','S']`.

- [ ] **Step 1: Rewrite the four integration tests:**
  - `'digoxin and amiodarone are a finding now, not a gap'`: `unpublished` is `[]`.
  - `'a drug the site could not answer still flags its pairs'`:
    - in an admin transaction, find two drugs whose every class is in `UNPUBLISHED_ATC` with no
      row between them;
    - set both `interactions_complete = false`;
    - `checkInteractions(client, [a, b])` gives `unpublished.length === 1`;
    - roll back.
  - `'the third negative carries no severity'`: on that same setup, the row keys are exactly
    `between, drug_1, drug_2, inside`.
  - Keep the six-letter assertion. Replace its ciprofloxacin + tizanidine expectation with what
    the imported data says: a row, if the site holds the pair, or, if not, not-checkable only
    while either drug is uncovered. A comment names the source.
- [ ] **Step 2:** Run them. Expected: FAIL on the second test.
- [ ] **Step 3: Implement the service change, and reword every explanation.**
  - The new meaning: DDInter publishes no data for these drugs, neither in its files nor on its
    website. The six categories are named only as the reason the files lack them.
  - Never use "compatible" or "no known interaction" for it.
  - The MCP and SPA tests that pin the old text change with it.
  - `test_agent.py` keeps its guard against a skill stating a severity for a named pair.
- [ ] **Step 4:** Run the API, MCP, SPA and agent suites. Expected: PASS.
- [ ] **Step 5:** Commit: "Not checkable now means DDInter holds nothing for the drugs, not that
  a file was missing".

### Task 4: Recover products by checked text rules

**Files:**
- Modify: `medguard-api/db/hsa-normalise.js` (`normaliseIngredient`, `TRAILING_QUALIFIERS`),
  `medguard-api/db/phfda-normalise.js` (`rawKeys`, `CORRECTIONS`)
- Test: `medguard-api/test/hsa-normalise.test.js`, `medguard-api/test/phfda-normalise.test.js`

**Interfaces.** `normaliseIngredient(raw) -> string` keeps its signature. It gains, applied
before the trailing-qualifier loop:
- leading strength tokens (digits, `%`, units) are dropped;
- everything from `equivalent to` onwards is dropped, as `eqv` already is;
- pharmacopoeia tokens `bp`, `usp`, `ph eur`, `jp`, `ep` are dropped;
- an unbracketed ` as ` is dropped, with all that follows, when every word after it is a
  qualifier;
- `TRAILING_QUALIFIERS` gains `besilate`, `mesilate`, `tosilate`, `bp`, `usp`.

- [ ] **Step 1: Write the failing tests:**
  - `'a leading strength, a pharmacopoeia mark and an equivalence never become the drug'`:
    | Input | Output |
    |---|---|
    | `45 8mg losartan equivalent to losartan potassium 50mg` | `losartan` |
    | `amiodarone hydrochloride bp` | `amiodarone` |
    | `amlodipine as besilate` | `amlodipine` |
    | `0.9% Sodium Chloride` | `sodium chloride` |

    And unchanged: `sodium chloride` stays `sodium chloride`, `Warfarin Sodium (as Clathrate)`
    stays `warfarin`.
  - `'a compound named in "(as …)" after its own element is that compound'`, with `drugsNamed`
    knowing `iron sucrose` → 1 and `iron` → 2:
    - `Iron (as Iron Sucrose)` gives `['iron sucrose']`;
    - `Iodine (as Iohexol)` still gives `['iodine iohexol']`;
    - `Glucosamine Sulfate (as sodium chloride)` gives `['glucosamine']`.
- [ ] **Step 2:** Run both files. Expected: FAIL.
- [ ] **Step 3: Implement the rules.** In `rawKeys`, insert before the salt guard: when
  `(as Y)` names `Y` starting with `${bare} ` and `drugsNamed(Y)` is non-empty, the key is `Y`.
  Add `'n-acetyl-p-aminophenol': 'acetaminophen'` to `CORRECTIONS`, but only if RxNorm's exact
  match for `acetaminophen` is an IN, WHO lists paracetamol (N02BE01), and the dry run lands it
  on Acetaminophen. If any check fails, leave it out and ledger why.
- [ ] **Step 4: Prove nothing moved.** Run `npm run db:hsa`, `npm run db:phfda` and
  `node db/import-rxnorm-products.js`.
  - Expected: every one reports `removed 0`.
  - A removal means a rule moved a product to a different drug: find which rule, and fix it.
  - Record the recovered counts per importer for the report notes.
- [ ] **Step 5:** Run `npm test`. Commit: "Recover registered products by checked text rules".

### Task 5: Held-back products, stored and served

**Files:**
- Create: `medguard-api/db/held-back.js`, `medguard-api/db/review-missing.js`,
  `medguard-api/src/services/heldBack.js`
- Data: `medguard-api/db/data/ingredients-reviewed-absent.json`, written by
  `npm run db:review-missing` outside the rebuild
- Modify:
  - `medguard-api/db/schema.sql` and `db/grants.sql`: table `held_back_products` with
    `held_back_id`, `brand`, `country_code`, `source`, `present_drug_ids int[]`, `missing jsonb`,
    granted SELECT to `medguard_app`;
  - `db/products.js` (`partitionProducts`);
  - `db/import-hsa.js`, `db/import-phfda.js`, `db/import-rxnorm-products.js`;
  - `src/services/interactions.js` (`checkInteractions`), `src/routes/public.js`,
    `src/routes/interactions.js` and `src/routes/drugs.js` (schemas and the 404 body);
  - `medguard-mcp/src/server.js` (`unresolvedText`, getDrugInfo's 404 path);
  - `medguard-agent/medguard_agent/skills/name-resolution/SKILL.md`.
- Test: `medguard-api/test/products.test.js`, `test/integration.test.js`,
  `medguard-mcp/test/server.test.js`, `medguard-agent/test_agent.py`

**Interfaces:**
- `partitionProducts(candidates, drugFor)` also returns `heldBack: [{ brand, ingredients,
  presentDrugIds, missingKeys }]`.
- `classifyMissing(key, { reviewedAbsent: Set<string>, variants: Map<string, string[]> }) ->
  { key, reason: 'not-in-ddinter' | 'variants-only' | 'unmatched-text', variants? }`. Variants
  win first, then reviewed, then unmatched-text.
- `syncHeldBack(client, { countryCode, source, heldBack }) -> { stored }` replaces that
  source's rows.
- `searchHeldBack(pg, q, limit) -> [{ brand, country_code, source, ingredients_known:
  [drug_name], ingredients_missing: [{ name, reason }] }]`, matching the brand by substring and
  exact first.
- `heldBackFor(pg, names) -> Map<lowerName, rows>` matches the brand exactly.
- `GET /api/public/held-back?q=&limit=`, under the public rate limit.
- `checkInteractions` adds `heldBack: [{ name, products }]` for unresolved names that match one.
  `unresolved` still lists them. `GET /api/drugs/:name` 404 adds `held_back`.
- `db/review-missing.js` asks RxNav's exact concept for every held-back key. A key whose
  concept exists, and lands on no DDInter drug by name or cached rxcui, is written as reviewed
  absent.

- [ ] **Step 1: Write the failing tests:**
  - `'a missing key reads as variants, reviewed absent, or unmatched text, in that order'`, a
    unit test.
  - `'Solmux is served as held back, with its reason'`: `searchHeldBack(pg,'Solmux')` gives a PH
    row whose missing names include carbocisteine.
    - Its reason is `not-in-ddinter` if the review found it absent.
    - If the site import added carbocisteine, the test instead asserts Solmux is now a live
      product, and says so in a comment.
  - `'a held-back name in a check stays unresolved and never compatible'`:
    `checkInteractions(pg, ['Solmux','Salbutamol'])` lists Solmux in both `unresolved` and
    `heldBack`, with `interactions` and `unpublished` empty.
  - `'an unreviewed key never claims the drug is missing from DDInter'`: some held-back row
    carries `unmatched-text`, and none carries `not-in-ddinter` for a key absent from the
    reviewed file.
  - `'a live brand is never answered as held back'`: `checkInteractions(pg, ['Neozep'])` reports
    Neozep as ambiguous, not held back.
  - `'GET /api/public/held-back serves its fields'`: through `buildApp`, as in Task 2's pattern.
  - MCP `'a held-back name says why it was not checked'`. Given a fake `heldBack` for Solmux,
    the text contains `NOT IN THE REFERENCE DATA: Solmux — registered in the Philippines;
    contains carbocisteine, which DDInter has no data for` and never `compatible`.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Each importer calls `syncHeldBack` in its existing transaction.
  - It builds reasons through `classifyMissing`, with the variants map that
    `import-phfda.js` and `import-rxnorm-products.js` already compute (HSA has none).
  - Run `npm run db:review-missing` once and commit its file.
  - The agent's `name-resolution` skill describes the three reasons in plain words.
- [ ] **Step 4:** Run `npm run db:rebuild`, then the API, MCP and agent suites. Expected: PASS.
- [ ] **Step 5:** Commit: "Store and serve held-back products, each with a truthful reason".

### Task 6: Strength, dosage form and route

**Files:**
- Create: `medguard-api/db/dosage-form.js`, `medguard-api/db/rxnorm-presentations.js`
- Data: `medguard-api/db/data/rxnorm-presentations.json` (branded drug code → name), written by
  `npm run db:rxnorm-presentations` outside the rebuild
- Modify:
  - `db/schema.sql` and `db/grants.sql`: table `product_presentations` with `product_id` (FK,
    on delete cascade), `label`, `dosage_form`, `route`; primary key `(product_id, label)`;
  - `db/products.js`: carry `presentations` through `partitionProducts`, and add
    `syncPresentations`;
  - the three importers;
  - `src/services/drugs.js` (search product rows, public product and drug profiles);
  - `src/routes/public.js` and `src/routes/drugs.js` (schemas).
- Test: `medguard-api/test/dosage-form.test.js`, `test/integration.test.js`

**Interfaces:**
- `presentationOf(text, { route = null } = {}) -> { label, dosageForm: string | null, route:
  'oral' | 'topical' | 'ophthalmic' | 'otic' | 'nasal' | 'inhalation' | 'parenteral' |
  'rectal' | 'vaginal' | 'transdermal' | null }`. An explicit `route` (Singapore) is mapped by
  `routeFromRegister(text)`.
- A candidate may carry `presentations: string[]`. `syncPresentations(client, { countryCode,
  source, products })` replaces the presentations of that source's live products.
- Search product rows and the public product profile carry `presentations: [{ label,
  dosage_form, route }]`. The public drug profile's markets carry `products: [{ product_id,
  brand, dosage_forms, routes }]`.
- Labels per source:
  - **PH:** the row's `form`.
  - **SG:** `Strength` and `Dosageform`, with the route from `RouteofAdministration`.
  - **US:** the branded drug name with its `[Brand]` removed.

- [ ] **Step 1: Write the failing tests:**
  - `'a register's form text reads as a form and a route'`:
    | Text | Form | Route |
    |---|---|---|
    | `10 mg/325 mg Tablet` | `tablet` | `oral` |
    | `10 mg/mL Solution for IV Infusion` | `solution` | `parenteral` |
    | `1% w/w Topical Cream` | `cream` | `topical` |
    | `0.5% Eye Drops` | `drops` | `ophthalmic` |
  - `'a form nobody recognises has no route'`: `(see reverse formulation) Softgel Capsule`
    gives `capsule`, `oral`. `Kit` gives both null.
  - Singapore: `routeFromRegister('AURICULAR (OTIC)')` is `otic`.
  - `'Biogesic IV is an infusion, and Biogesic a tablet'`: the product rows from `searchDrugs`
    carry those presentations, through the real route with `buildApp`.
  - `'every presentation belongs to a live or retired product'`: the foreign key holds, and no
    product of a source with presentations has none.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement.** Then run `npm run db:rxnorm-presentations`. It looks up each
  branded drug code in `rxnorm-products.json` through `db/rxnav.js`, and writes only when every
  lookup answered. Commit its file.
- [ ] **Step 4:** Run `npm run db:rebuild`, then `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit: "Store and serve each product's strength, form and route".

### Task 7: A demo that does not embarrass

**Files:**
- Modify: `medguard-agent/server.py`, `medguard-api/src/routes/chat.js`,
  `medguard-api/src/services/chat.js`
- Create: `scripts/demo.mjs` (repo root), `docs/audit/demo-runbook.md`
- Test: `medguard-agent/test_agent.py`, `medguard-api/test/api.test.js` (beside the existing
  chat tests), `medguard/src/views/ChatView.test.js`

**Interfaces:**
- The agent's `/ask` catches Vertex's 429 (`google.genai.errors.ClientError` with code 429, or
  ADK's `_ResourceExhaustedError`), wherever in the turn it is raised. It answers `503 { error:
  'model_busy' }`, with no `answer` and no `tool_calls`.
- `releaseChatTurn(pg, userId) -> void` decrements today's `turns` where it is above 0.
- `/api/chat` relays an agent 503 `model_busy` as `503 { success: false, error: 'The model is
  busy (Google's usage limit). Try again in a minute. Nothing was looked up.' }`, and releases
  the turn. The route schema declares 503.
- `node scripts/demo.mjs warmup | warm | cold [--dry-run]`:
  - `warmup` GETs the API and MCP health checks, `/api/public/drugs?q=biogesic`, and the
    agent's `/health` with `gcloud auth print-identity-token`;
  - `warm` and `cold` set `--min-instances=1` or `0` on `medguard-api`, `medguard-mcp` and
    `medguard-agent`, with `--region asia-southeast1 --project medguard-501507`.

- [ ] **Step 1: Write the failing tests:**
  - pytest `'a quota error mid-answer is a failure, not a grounded answer'`: the runner is
    patched to yield one function call, then raise the 429. `POST /ask` gives 503, `error ==
    'model_busy'`, and no `grounded` field.
  - API `'a busy model is a failure, and the turn is given back'`: the agent fetch is mocked to
    a 503 `model_busy`. The reply is 503 with that exact message, and `releaseChatTurn` was
    called.
  - Vitest `'a busy model reads as a failure'`: the chat view shows the message in
    `.error-strip`.
- [ ] **Step 2:** Run the three suites. Expected: FAIL.
- [ ] **Step 3: Implement.** Write the runbook: when to run `warmup`, `warm` on the morning of
  the demo, and `cold` afterwards, with the cost reasoning from spec §6.5.
- [ ] **Step 4: Verify.**
  - Run the suites. Expected: PASS.
  - Run `node scripts/demo.mjs warmup` against production; it is free. Expected: all OK.
  - Run `node scripts/demo.mjs warm --dry-run` and `cold --dry-run`. Expected: the six gcloud
    commands printed, nothing changed.
- [ ] **Step 5:** Commit: "Make the demo path fail plainly, and add a warm-up for demo day".

### Task 8: Should, if time allows (each its own commit)

- [ ] **Route-aware matching.** A product whose every presentation has route `topical` maps an
  ingredient to its `(topical)` DDInter variant where one exists.
  - Tests: `'a cream reaches the topical variant'` (a hydrocortisone cream gives Hydrocortisone
    (topical)) and `'a tablet keeps the plain drug'`.
  - Every importer must still report `removed 0`, except products that move to a topical
    variant. List those.
- [ ] **US Enhertu.** Trace why its fam-trastuzumab deruxtecan lands on Trastuzumab
  (`rxnorm-ingredient-of.json`, `chooseDrug`). Fix the cause.
  - Test: `'Enhertu is trastuzumab deruxtecan in every country'`.
- [ ] **No INN as a brand.** In `import-phfda.js`, a brand whose `normaliseIngredient` equals an
  ingredient's key is dropped.
  - Test: `'Omeprazole (as sodium) is not a brand'`.
- [ ] **No noise keys.** `rawKeys` never splits on a `/` between digits.
  - Test: `'130/0.4 stays inside one ingredient'`. The held-back list loses `0 4`, `v` and `w`.

### Task 9: The agent, re-checked

**Files:**
- Modify: `medguard-agent/run_grounding_eval.py` (expectations and new questions)
- Data: `medguard-agent/grounding-results-3.6-flash-<date>.json`

- [ ] **Step 1: Update the ground truth from the database.**
  - Q5 (digoxin + amiodarone) expects `severity: 'critical'`.
  - Q10–Q12 totals and criticals are re-queried with `listForDrug`. Amiodarone's and
    simvastatin's will have grown.
  - Q18 (Solmux) also expects `carbocisteine` in the answer, unless Task 5 found it live.
  - Add Q19, "Can ciprofloxacin be given with tizanidine?", expecting the level in the data.
- [ ] **Step 2:** Run `--dry-run`. Run `pytest -q`. Expected: PASS.
- [ ] **Step 3: Run the billed evaluation** on the local stack (API, MCP, `uvicorn server:app`),
  in the background: about 19 questions, within the approved 21 turns.
  - Read every answer by hand.
  - Retry one quota-failed question at most. Ask the owner before any other retry.
- [ ] **Step 4:** Commit the results and any wording fixes: "Re-check the agent on the completed
  data".

### Task 10: Notes and documents

**Files:**
- Create: `docs/audit/report-notes.md`, `docs/audit/2026-10-<dd>-data-completion.md` (the
  measured record, modelled on `2026-10-23-ph-fda-import.md`)
- Modify:
  - `medguard/src/views/AboutView.vue`: the dataset figures at lines 42–43, and credit
    DDInter's website under the same licence;
  - `medguard/src/views/AboutView.test.js`;
  - `medguard-api/db/data/README.md`, `medguard-api/db/README.md`;
  - `CLAUDE.md`: Stack, Commands, Architecture §1 and §3, and the gotchas on the six
    categories and `findUnpublishedCategoryDrugs`;
  - `docs/audit/README.md`.

- [ ] **Step 1: Seed `report-notes.md`.** Write one entry each for the PH FDA import, its review
  fixes, the agent's countries update, the time-zone default and the repository migration.
  Then one entry per task of this plan: what, why, the figures, and the record holding them.
- [ ] **Step 2: Write the record from measured runs only.**
  - DDInter: pairs before and after, by source; disagreements; drugs added.
  - "Not checkable": the count before and after.
  - Recoveries per rule; held-back products by reason; presentations by route.
- [ ] **Step 3: Update About and the documents.** About test: `'About credits every data
  source'` also expects DDInter's website. Run vitest, lint and build. Expected: PASS.
- [ ] **Step 4:** Commit: "Record the data completion, and keep notes for the report".

### Task 11: Verify the whole branch

- [ ] **Step 1: Run every suite.**
  - API with the database, and without it (`DB_NAME=`).
  - MCP.
  - Agent `pytest -q`.
  - SPA vitest, lint and build.
- [ ] **Step 2: Rebuild twice.** Fingerprint with `snapshot-products.sql`, extended to cover
  `held_back_products` and `product_presentations`. Expected: identical.
- [ ] **Step 3: Browser, locally.**
  - Compare still works.
  - `/check` with Digoxin and Amiodarone shows a Major finding, not "not checkable".
  - Read the wording of every failure on the demo path (spec §6.5): API stopped, agent stopped,
    a misspelt name, an ambiguous name (Neozep), a held-back name (Solmux). Each must read as a
    failure or a non-lookup, never as a finding. A wording fix gets a test.
- [ ] **Step 4: Final review.** A fresh reviewer on the most capable model reviews `git diff
  develop...HEAD` against the spec and this plan. Fix its findings test-first, then repeat
  Step 1.
- [ ] **Step 5: Integrate.**
  - Open a PR into `develop`. Merge it when CI passes.
  - Then open the release PR into `main`. Ask the owner before merging it.

### Task 12: Roll out (only on the owner's word)

**Order (corrected by the final review, 2026-10-25):** the database first, then the clients,
then the API. The new API reads `drugs.interactions_complete`, `held_back_products` and
`product_presentations` on every check and search, so against the old schema it would answer
500; the old API is safe against the new schema, which only adds columns and tables. The new
MCP, website and agent read the new fields only when present, so they are safe against the
old API. So: export, guarded schema + rebuild through the proxy (Step 4), fingerprint, then
Step 2, then Step 3.

- [x] **Step 1:** Back up: `gcloud sql export sql medguard-db
  gs://medguard-501507-db-backups/medguard-<date>-pre-data-completion.sql.gz --database=medguard
  --project=medguard-501507`. Check the dump holds all 16 tables.
- [x] **Step 2:** Deploy the MCP, the website (built from `main`, naming the deployed API) and
  the agent. The agent must stay private: an unauthenticated call gets 403.
- [x] **Step 3:** Deploy the API.
- [x] **Step 4:** Run `rollout-db.ps1`, the guarded rebuild through the proxy. Compare with
  local using `COLLATE "C"`: every `ref` line equal, every `acct` line unchanged.
- [x] **Step 5:** Check live: digoxin + amiodarone is Major; Solmux is served as held back;
  Biogesic IV is an infusion; `node scripts/demo.mjs warmup` passes.
- [x] **Step 6:** Record the revisions, backup and fingerprints in the record, CLAUDE.md, the
  report notes and memory.
