# US label facts (boxed warnings, storage) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the US FDA label's boxed warning on a medicine page and on a US product's brand page, and the label's storage text on the US product's brand page, each clearly marked as the US label.

**Architecture:** A harvest script asks openFDA's label API for every US product's RxNorm codes and writes a committed `db/data/openfda-labels.json`. `db:rebuild` imports it offline into `us_labels`, linked to products through the RxNorm codes `product_registrations` already holds (brand-page plan, Task 1). The product profile gains `usLabel`; a medicine gains `usBoxedWarning` from its single-ingredient US products.

**Tech Stack:** Node 24 `fetch` (no new dependency), openFDA `https://api.fda.gov/drug/label.json`, Postgres, Vue 3 + vitest.

**Spec:** `docs/audit/2026-10-29-brand-page-and-history-spec.md`

**Depends on:** `2026-10-29-brand-page-plan.md`, Tasks 1 to 3.

## Global Constraints

- Every display says it is the US label: "From the US prescribing label (FDA). Labels in the Philippines and Singapore may differ." Never on a Philippine or Singapore product as that box's own.
- A boxed warning is drawn as a black-ruled box in ink; never a `--sev-*` colour or severity badge (those are for interaction findings).
- Storage appears only on a US product's own brand page.
- Under each boxed warning: "Do not stop or change a medicine because of this. Talk to your pharmacist or doctor."
- Visibility: public, for everyone (owner, 2026-10-29; spec §3).
- A Philippine product's brand page links its own FDA-published insert or leaflet (brand page plan); the US label never stands in for it there.
- Label text is stored and shown as published; never summarised, shortened by a model or rewritten. Long text folds behind "Show the full warning", it is not cut.
- The harvest is never inside `db:rebuild`; openFDA without a key allows 240 requests a minute and 1,000 a day, so batch rxcuis (up to 50 per request with `openfda.rxcui:(a+b+…)`) and pause 300 ms between requests.
- Licence: confirm `https://open.fda.gov/license/` before the first commit of the data; add About and `db/data/README.md` lines.

## Review Focus

1. A combination product's boxed warning (a label with two ingredients) never appears on a single ingredient's medicine page. Pinned in Task 2.
2. Several labels for one product (relabellers): the product shows the label with the latest `effective_time`, and its DailyMed link is that label's set id. Pinned in Task 2.
3. A label with no `storage_and_handling` field: storage is the "Store…" or "Keep…" sentences of `how_supplied`, and NULL when there are none, never the whole section. Pinned in Task 1.
4. A Philippine product's brand page shows no US label section at all, even when its ingredient's US label has a boxed warning (the medicine page carries that). Pinned in Task 3.
5. openFDA failing midway: the harvest writes nothing and says which batch failed; the committed file is untouched. Pinned in Task 1.

---

### Task 1: Harvest the labels

**Files:**
- Create: `medguard-api/db/openfda.js` (pure), `db/openfda-harvest.js` (network), `db/data/openfda-labels.json`
- Modify: `package.json` (script `db:openfda-harvest`), `db/data/README.md`
- Test: `test/openfda.test.js`

**Interfaces:**
- Produces: `labelFacts(result) -> { setId, effective: 'YYYY-MM-DD', rxcuis: string[], ingredients: string[], boxedWarning: string | null, storage: string | null }` from one openFDA label result (`boxed_warning`, `storage_and_handling`, `how_supplied`, `openfda.rxcui`, `openfda.substance_name`, `effective_time`).
- Produces: `db/data/openfda-labels.json` = `{ source: 'openFDA drug label API', harvested, labels: labelFacts[] }`, sorted by set id; only labels sharing an rxcui with a US product.

- [ ] **Step 1: Failing tests** on saved fixtures (a warfarin label with a boxed warning; a label with only `how_supplied`, "…Store at 20° to 25°C (68° to 77°F). Protect from light."; a label with neither): `boxedWarning` starts "WARNING: BLEEDING RISK"; storage is "Store at 20° to 25°C (68° to 77°F). Protect from light."; the third gives `storage: null, boxedWarning: null`; a failed batch makes `harvest()` reject and `writeFileSync` is never called (inject `fetch` and the writer).
- [ ] **Step 2: Run** `node --test test/openfda.test.js`, expect FAIL.
- [ ] **Step 3: Implement**; the rxcuis come from `rxnorm-products.json` (every brand's `sbds`).
- [ ] **Step 4: Run** the tests, then `npm run db:openfda-harvest`; read the summary (labels, with boxed warning, with storage) and spot-check five products on DailyMed.
- [ ] **Step 5: Commit** `git commit -m "Harvest US label facts from openFDA"`

### Task 2: Import and serve them

**Files:**
- Modify: `medguard-api/db/schema.sql` (tables below), `db/grants.sql`, `db/fingerprint.sql`
- Create: `medguard-api/db/import-openfda.js`; add it to `db:rebuild` after the US products
- Modify: `src/services/drugs.js` (product branch of `getPublicProfile`), `src/services/medicines.js` (`getMedicine`), the two route schemas, `openapi.json`
- Test: `test/integration.test.js`, `test/api.test.js`

**Interfaces:**
- Consumes: `product_registrations` rows with `kind = 'rxnorm'` (ref = SBD rxcui).
- Produces: `us_labels (set_id TEXT PK, effective DATE NOT NULL, boxed_warning TEXT, storage TEXT)` and `product_labels (product_id INT FK ON DELETE CASCADE, set_id TEXT FK, PRIMARY KEY (product_id, set_id))`.
- Produces: product profile `usLabel: { setId, effective, boxedWarning, storage } | null` (US products only, latest `effective` of its labels); medicine `usBoxedWarning: { setId, effective, text } | null` (latest-effective boxed warning among the base drug's single-ingredient US products).

- [ ] **Step 1: Failing tests**: warfarin's medicine has `usBoxedWarning.text` starting "WARNING: BLEEDING RISK"; a US warfarin product's `usLabel.storage` is non-null; a Philippine warfarin product's profile has `usLabel: null`; a medicine whose only boxed-warning labels are combinations has `usBoxedWarning: null`; neither query reads `interactions`.
- [ ] **Step 2: Run** `npm run db:rebuild; npm test`, expect FAIL.
- [ ] **Step 3: Implement**; the import replaces both tables in one transaction and prints products linked and labels with a boxed warning.
- [ ] **Step 4: Run** `npm run db:rebuild; npm test`, expect PASS; `npm run openapi`.
- [ ] **Step 5: Commit** `git commit -m "Serve the US label's boxed warning and storage"`

### Task 3: Show them

**Files:**
- Create: `medguard/src/components/UsLabelNote.vue` (the box, the US-label caption, the do-not-stop line, the DailyMed link `https://dailymed.nlm.nih.gov/dailymed/lookup.cfm?setid=<setId>`, the fold for long text)
- Modify: `views/BrandView.vue` (US products: boxed warning, then "Storage (US label)"), `views/MedicineView.vue` (under the class line), `views/AboutView.vue` (attribution), `CLAUDE.md`
- Test: `components/UsLabelNote.test.js`, `BrandView.test.js`, `MedicineView.test.js`

**Interfaces:**
- Consumes: `usLabel`, `usBoxedWarning` (Task 2).
- Produces: `<UsLabelNote :text :set-id :effective />`.

- [ ] **Step 1: Failing tests**: the note always contains "From the US prescribing label (FDA)" and "Do not stop or change a medicine because of this"; its root has no class starting `sev-`; text over 600 characters shows the first paragraph and a "Show the full warning" control that reveals all of it; a Philippine product's brand page renders no `UsLabelNote` and no "Storage"; a US product's page renders storage under "Storage (US label)".
- [ ] **Step 2: Run** `npx vitest run`, expect FAIL.
- [ ] **Step 3: Implement**; add `.us-label-box` to `medguard.css` (2px `--ink` border, `--surface-card`, `--space-4` padding).
- [ ] **Step 4: Run** the suite, lint, build; screenshot warfarin's medicine page and a US warfarin brand page.
- [ ] **Step 5: Commit** `git commit -m "Show the US label's boxed warning and storage"`

### Release

Cloud SQL rebuild (two new tables, fingerprinted), then the API, then the website. The MCP and the agent are unchanged: label facts are not interaction data and no tool returns them.
