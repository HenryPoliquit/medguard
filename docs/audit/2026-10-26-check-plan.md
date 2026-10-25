# Check: say what was entered — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every product picked on Check (and the shelf, and Compare) says its country, ingredients and forms, and the "which one?" list tells Voltaren's tablet from its gel.

**Architecture:** One change to the shared search composable (`useDrugSearch`) and one to `slotFromParsed`, both rendering presentations through Compare's `formsLine`; the prescription parser's product rows gain the countries and presentations the search rows already carry. No change to the check itself.

**Tech Stack:** Vue 3 + Vuetify, vitest; Fastify + node:test for the parser.

**Spec:** `docs/audit/2026-10-26-data-presentation-spec.md` §6. Part 2 of 3. **Depends on** `2026-10-26-compare-plan.md` (Task 3's presentation shape, Task 4's `formsLine`) being merged into `develop`. Spec §6 item 3, links from findings to medicine pages, is built in `2026-10-26-medicines-plan.md`, because the pages it links to do not exist until then.

## Global Constraints

- Branch `feature/check-presentation` from `develop` after the Compare branch is merged.
- No change to severities, the three negatives, attribution, the "only inside one product" fold, or printing.
- No second lookup: Check never shows another product's grade.
- Every brand on screen names its country (`countryName`).
- Each task ends green: `cd medguard && npm run test && npm run lint`; `cd medguard-api && npm test`.

## Review Focus

1. A product with no presentations on record → the row and the slot still read (countries + ingredients), with no dangling "·". Test in Task 1.
2. A brand with many forms (Biogesic PH, nine presentations) → the line stays short (`formsLine` max 3, then "+ N more"). Test in Task 1.
3. A pasted prescription naming an ambiguous brand (Voltaren) → the slot's list shows the three choices with their countries and forms. Test in Task 2.
4. A drug picked by name (warfarin) → slot detail unchanged from today. Test in Task 1.
5. The patient shelf's search (`/api/public/drugs`) → same product rows as Check. Covered by Task 1, since both use `useDrugSearch`.

---

### Task 1: Search rows and picked slots show country and forms

**Files:**
- Modify: `medguard/src/composables/useDrugSearch.js` (`toItems`, product branch)
- Test: `medguard/src/composables/useDrugSearch.test.js`

**Interfaces:**
- Consumes: `formsLine(presentations, { max })` from `src/util/presentation.js`; `countryName` from `src/composables/usePublicDrugProfile.js`; search product rows `{ product_id, brand, country_codes, ingredients, presentations }`.
- Produces: product items' `subtitle` and `detail` read `"<countries> · <ingredients> · <forms>"`, e.g. `'Philippines · Diclofenac · tablet 25 mg · injection 25 mg/mL'`; countries joined with ", " using `countryName` without the article ("Philippines", not "the Philippines": add a `bare` option or a sibling `countryLabel(code)` in `usePublicDrugProfile.js`); empty parts are omitted. `heading` and `title` unchanged. Drug items unchanged.

- [ ] **Step 1: Write the failing tests**
  - `'a product row names its countries, ingredients and forms'`: row `{ kind: 'product', product_id: 30344, brand: 'Voltaren', country_codes: ['PH'], ingredients: ['Diclofenac'], presentations: [{ label: '25 mg Enteric Coated Tablet', dosage_form: 'tablet', route: 'oral', country: 'PH', strengths: [{ ingredient: 'diclofenac', strength: '25 mg' }] }, { label: '25 mg/mL Solution for Injection (IM/IV)', dosage_form: 'solution', route: 'parenteral', country: 'PH', strengths: [{ ingredient: 'diclofenac', strength: '25 mg/mL' }] }] }` → `subtitle` contains `'Philippines'`, `'Diclofenac'`, `'25 mg'`.
  - `'three Voltarens read as three different rows'`: PH, SG (suppository) and US (`Diclofenac (topical)`, gel) rows → three distinct subtitles, the US one containing `'gel'`.
  - `'a product with no presentations still reads'`: `presentations: []` → subtitle `'Philippines · Diclofenac'`, no trailing separator.
  - `'a long form list is cut short'`: nine presentations → subtitle ends `'+ 6 more'`.
  - `'a drug row is unchanged'`: existing drug-row expectations still pass.
- [ ] **Step 2: Run** `npx vitest run src/composables/useDrugSearch.test.js` → FAIL.
- [ ] **Step 3: Implement** in `toItems`. The slot (`MedicineSlot.vue`) already shows `detail` beneath the picked name, and Compare, Check and the shelf all build items here, so nothing else changes.
- [ ] **Step 4: Run** `npm run test && npm run lint` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "Search rows and picked products say their country and forms"`

### Task 2: A pasted prescription fills slots the same way

**Files:**
- Modify: `medguard-api/src/services/drugs.js` (`parsePrescription` product rows), `medguard-api/src/routes/*` schema for the parse response, `medguard/src/util/selection.js` (`slotFromParsed`)
- Test: `medguard-api/test/api.test.js` or `integration.test.js` (whichever already covers `parsePrescription`), `medguard/src/util/selection.test.js` (create if absent)

**Interfaces:**
- Produces: parsed product rows `{ kind: 'product', product_id, brand, ingredients, matched_text, country_codes, presentations }` (presentations via `PRESENTATIONS_SQL`, same shape as search); `slotFromParsed(row).detail` equals what `toItems` gives the same product (extract the detail builder from Task 1 into an exported `productDetail(row)` in `useDrugSearch.js` and call it from both).

- [ ] **Step 1: Write the failing tests** — API: `'a parsed product carries its countries and presentations'` (Alaxan in "Alaxan 1 tab TID" → `country_codes` `['PH']`, one presentation); SPA: `'slotFromParsed describes a product as the search list does'` → `detail` equals `productDetail(row)`.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement**; extend the parse route's response schema so the fields survive.
- [ ] **Step 4: Run** both suites → PASS.
- [ ] **Step 5: Check in the browser** — `/check` as the local pharmacist: type Voltaren (three choices), pick the PH one (slot reads its forms), paste "Warfarin 5mg OD\nVoltaren 25mg BD" (the Voltaren slot opens its list). Screenshots for the PR.
- [ ] **Step 6: Commit** — `git commit -m "Pasted products describe themselves as picked ones do"`

### Task 3: Record and PR

**Files:** `CLAUDE.md` (Architecture §7: what a slot and a search row show), `docs/audit/report-notes.md` (entry "Check: what was entered")

- [ ] **Step 1: Write the docs.**
- [ ] **Step 2: Commit, push, PR into `develop`, CI, merge.**
- [ ] **Step 3: Ask the owner** before the release into `main` and the API and website deploys (no database change in this part).
