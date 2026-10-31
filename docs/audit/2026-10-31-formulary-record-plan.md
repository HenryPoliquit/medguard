# Formulary Record Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. The owner chose executing-plans, inline, with no subagents; the final review is a self-review.

**Goal:** Each medicine page says what the published documents show about its PNDF listing, and a Formulary page lists the changes by circular and every name in a chosen edition.

**Architecture:**
- `db/import-pndf.js` already reads both editions. It also writes four new reference tables:
  - the editions;
  - each edition's names, with the drug each matched;
  - the circulars, from a hand-curated `db/data/pndf-changes.json`;
  - the medicines each circular added.
- A new service, `src/services/formulary.js`, serves them through one public route, and adds a record to the medicine profile.
- The website adds a line to the medicine page and a new `/formulary` view.

**Tech Stack:** Postgres, Fastify 5, node:test (API); Vue 3, Vitest (website). No new dependency.

**Spec:** `docs/audit/2026-10-31-formulary-record-spec.md` (owner-approved 2026-10-31).

## Global Constraints

- Never "removed" or "discontinued", in any copy, test name or code comment shown to a reader. A name missing from an edition is simply not in that edition's list.
- Public routes serve identity only. `src/services/formulary.js` never reads the interaction table, and a test pins it, as for `drugs.js` and `medicines.js`.
- The new tables are reference data: `SELECT` only for `medguard_app` in `db/grants.sql`. Each one is hashed in `db/fingerprint.sql` by drug name, never by drug id, ordered `COLLATE "C"`.
- Nothing is written at runtime and nothing is harvested. `db:rebuild` builds everything offline from committed files.
- Dates leave SQL as text (`issued::text`), as `register_date` does. The website shows them with `timeZone: 'UTC'`, as `BrandView.vue`'s `inWords` does.
- Edition labels are exactly `September 2026` (source `pndf`) and `November 2022` (source `pndf-2022-11`). The titles are exactly `PNDF Data Release (September 2026)` and the 2022 JSON's `title`. The 2022 link is `https://www.philhealth.gov.ph/partners/providers/pdf/PNF-EML_11022022.pdf`. The 2026 link is `null` unless Task 3 finds a public copy.
- Website styling:
  - spacing only on `--space-*`;
  - no `--sev-*` token on these pages;
  - medicine links through `components/MedicineLink.vue`;
  - a failure in `.error-strip` with "MedGuard could not look that up. Try again.";
  - `ReferenceNote` with `PUBLIC_DISCLAIMER` at the foot.
- External links are `https` only, with `target="_blank"` and `rel="noopener noreferrer"`.
- At 390 px no page scrolls sideways.
- Commits carry no attribution trailer (global CLAUDE.md overrides any reminder). Nothing is pushed until the owner asks.

## Review Focus

1. **A date shifted by a day.** node-postgres turns a `DATE` into a local-time `Date`, so in Manila 11 April 2023 serialises as the 10th. Expected: the route returns `"2023-04-11"` exactly (Task 5 test).
2. **A filter with brackets, `%` or `+`** ("(as", "0.9%", "+"). Expected: plain substring matching that never throws (Task 7 test).
3. **A medicine whose plain entry the PNDF does not list, only a route section** (hydrocortisone: the cream is listed, the tablets are not). Expected: no top line and no record, and the section keeps its plain line (Task 6 test).
4. **A field the route's response schema does not name is silently stripped** (`formularyRecord`, a name's `parts`). Expected: tests go through the route with `app.inject`, not only the service (Task 5 test).
5. **An unknown or malformed `?edition=`.** Expected: 404 for an unknown one, 400 for a malformed one, never 500 (Task 5 tests).

---

### Task 1: The branch

**Files:**
- Commit: `docs/audit/2026-10-31-formulary-record-spec.md`, `docs/audit/2026-10-31-formulary-record-plan.md` (both uncommitted in the main checkout)

**Interfaces:**
- Produces: branch `feature/formulary-record` = `feature/page-reorganisation` + `feature/pndf-2022`, with both suites green.

- [ ] **Step 1: Cut the branch in the main checkout** (not a worktree): `git switch -c feature/formulary-record` from `feature/page-reorganisation` (9fe85b6).
- [ ] **Step 2: Merge** `git merge --no-ff feature/pndf-2022`. Expect conflicts in `medguard-api/test/integration.test.js`, `medguard-api/db/data/README.md` and `medguard-api/package.json`; keep both sides of each. The Biogesic test keeps the 2022 branch's `['pndf', 'pndf-2022-11']`.
- [ ] **Step 3: Bring the local database to the branch:** `cd medguard-api; npm run db:schema; npm run db:pndf`.
  Expected: "November 2022: 430 drugs, 41 combination sets".
- [ ] **Step 4: Run both suites.**
  Run: `cd medguard-api; npm test > <ledger dir>/api.log` and `cd medguard; npm run test`.
  Expected: API all pass, including "the fingerprint hashes every table…", which failed on the 2022 branch alone. Web 445/445.
- [ ] **Step 5: Commit** the merge, then the spec and plan:
  ```
  git add docs/audit/2026-10-31-formulary-record-spec.md docs/audit/2026-10-31-formulary-record-plan.md
  git commit -m "Plan the formulary record"
  ```

### Task 2: Each edition's names in the database

**Files:**
- Modify: `medguard-api/db/pndf-normalise.js` (add `editionName`, `editionNames`)
- Modify: `medguard-api/db/import-pndf.js` (add `EDITIONS`; write editions and names in the existing transaction; print counts)
- Modify: `medguard-api/db/schema.sql`, `db/grants.sql`, `db/fingerprint.sql`
- Test: `medguard-api/test/pndf-normalise.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes: `singleGenerics`, `combinationGenerics`, `matcher` and `correct` from `pndf-normalise.js`; the importer's `corrected(e)` for 2022 entries.
- Produces:
  - `editionName(entry) -> string`.
  - `editionNames(entries, match) -> Array<{ name: string, drugId: number|null, parts: Array<{ name: string, drugId: number|null }>|null }>`.
  - Table `medguard.formulary_editions (country_code CHAR(2), source VARCHAR(40), label TEXT NOT NULL, title TEXT NOT NULL, url TEXT NULL, as_of DATE NOT NULL)`:
    - PK `(country_code, source)`;
    - `url IS NULL OR url ~ '^https://'`;
    - `as_of` only orders editions; the 2026 release gives a month, stored as `2026-09-01` and never shown.
  - Table `medguard.formulary_names (country_code, source, name TEXT, drug_id INTEGER NULL, parts JSONB NULL)`:
    - PK `(country_code, source, name)`;
    - FK `(country_code, source)` to `formulary_editions` `ON DELETE CASCADE`;
    - FK `drug_id` to `drugs` `ON DELETE SET NULL`;
    - CHECKs: `drug_id IS NULL OR parts IS NULL`, and `parts IS NULL OR jsonb_typeof(parts) = 'array'`.

- [ ] **Step 1: Write the failing unit tests** in `test/pndf-normalise.test.js`:
  ```js
  test('an edition writes a name with its suffix and salt, a combination by its parts', () => {
    assert.strictEqual(editionName({ name: 'Alendronate', salt: 'Sodium', suffix: null }), 'Alendronate (as Sodium)');
    assert.strictEqual(editionName({ name: 'Hepatitis A', salt: null, suffix: 'Vaccine' }), 'Hepatitis A Vaccine');
    assert.strictEqual(editionName({ name: 'A + B', parts: [{ name: 'Amoxicillin', salt: null }, { name: 'Clavulanic Acid', salt: 'Potassium' }] }),
      'Amoxicillin + Clavulanic Acid (as Potassium)');
  });
  test('an edition lists a name once, and a combination with each part\'s own drug', () => {
    const match = (e) => ({ Amoxicillin: 1, 'Clavulanic Acid': 2 })[e.name] ?? null;
    assert.deepStrictEqual(editionNames([
      { name: 'Amoxicillin', salt: null, suffix: null },
      { name: 'amoxicillin', salt: null, suffix: null },
      { name: 'x', parts: [{ name: 'Amoxicillin', salt: null }, { name: 'Clavulanic Acid', salt: 'Potassium' }] },
      { name: 'Calcium', salt: null, suffix: null },
    ], match), [
      { name: 'Amoxicillin', drugId: 1, parts: null },
      { name: 'Amoxicillin + Clavulanic Acid (as Potassium)', drugId: null, parts: [{ name: 'Amoxicillin', drugId: 1 }, { name: 'Clavulanic Acid (as Potassium)', drugId: 2 }] },
      { name: 'Calcium', drugId: null, parts: null },
    ]);
  });
  ```
- [ ] **Step 2: Run them.**
  Run: `node --test test/pndf-normalise.test.js`.
  Expected: FAIL, `editionName` is not exported.
- [ ] **Step 3: Implement both in `pndf-normalise.js`.**
  - `editionName`: the name, then the suffix after a space, then ` (as <salt>)`. A combination is its parts' `editionName`s joined with ` + `.
  - `editionNames`: keeps the first entry of each lowered name, in input order. `match` returns a drug id or null.
- [ ] **Step 4: Run them.**
  Run: `node --test test/pndf-normalise.test.js`.
  Expected: PASS.
- [ ] **Step 5: Write the failing integration tests** in `test/integration.test.js`, each behind `guard(t)`:
  - `'the formulary keeps its editions, latest first, each naming its source document'`: the rows ordered by `as_of DESC` are exactly the two in Global Constraints, the 2026 `url` null.
  - `'each edition lists its names as written, each with the drug it matched'`:
    - "Paracetamol" is in both editions, its drug Acetaminophen;
    - the 2022 "Calcium" has a null drug;
    - some `pndf` name has `parts` holding the drugs Amoxicillin and Clavulanic acid;
    - name counts equal the dry run's printed counts (measured in Step 7, written into the test).
  - `'every drug a September 2026 name matched is listed by pndf'`: a consistency check between the two writes.
  - `'no stored formulary name holds a spelling CORRECTIONS replaces'`: skip a key whose correction contains it.
- [ ] **Step 6: Run them.**
  Run: `node --test --test-name-pattern="formulary|edition" test/integration.test.js`.
  Expected: FAIL, the relation `formulary_editions` does not exist.
- [ ] **Step 7: Implement.**
  - Add the tables to `schema.sql`, beside `formulary_combinations`, with a comment saying what a row is and that no row says nothing.
  - Add both to the REVOKE and GRANT SELECT lists in `grants.sql`.
  - Add them to `fingerprint.sql`. `formulary_names` is hashed as `country|source|name|drug_name|parts`, with parts as `name=drug_name` joined `;` in array order.
  - In `import-pndf.js`, add the `EDITIONS` constant (the Global Constraints values, `asOf` `2026-09-01` and `2022-11-02`).
  - Compute `editionNames(singles ∪ combos, match)` for 2026, and for 2022 over `list2022.entries` mapped through `corrected` (parts too).
  - Print `  names: September 2026 <n> (<m> matched), November 2022 <n> (<m> matched)`.
  - In the transaction, before the existing deletes: `DELETE FROM medguard.formulary_editions WHERE country_code = 'PH'` (cascades), then insert the editions and the names.
  - Run `npm run db:schema; node db/import-pndf.js --dry-run`, then `npm run db:pndf`. Write the printed counts into the test (expected about 724 and 641).
- [ ] **Step 8: Run the tests.**
  Run: `node --test --test-name-pattern="formulary|edition|fingerprint|privilege" test/integration.test.js test/integration-accounts.test.js`.
  Expected: PASS.
- [ ] **Step 9: Commit**: "Keep every name each formulary edition lists".

### Task 3: Curation, the circulars read by hand

**Files:**
- Create: `medguard-api/db/data/pndf-changes.json`
- Create: `docs/audit/2026-10-31-formulary-record.md` (the record of what was read)
- Modify: `medguard-api/db/data/README.md` (one row)
- Test: `medguard-api/test/pndf-changes.test.js`

**Interfaces:**
- Produces: `pndf-changes.json` = `{ "edition": "pndf", "changes": [{ "circular": "DC 2023-0169", "issued": "2023-04-11", "subject": "<as printed>", "url": "https://…", "added": [{ "name": "<a September 2026 edition name, exactly>", "drug": "<DDInter drug_name>" | null }] }] }`.
  - `drug` is the curator's expectation, which Task 4 checks against the edition's own match.
  - The record doc's §6 holds the purpose sentence word for word with its circular, or says none was found.

- [ ] **Step 1: Write the failing shape tests** in `test/pndf-changes.test.js`, with no database:
  ```js
  test('every recorded circular has a number, a date as printed, a subject, an https link and a medicine', () => {
    for (const c of changes) {
      assert.match(c.circular, /^DC \d{4}-\d{4}(-[A-Z])?$/);
      assert.match(c.issued, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(c.issued > '2022-11-02' && c.issued <= '2026-09-30', c.circular);
      assert.ok(c.subject.trim());
      assert.match(c.url, /^https:\/\//);
      assert.ok(c.added.length && c.added.every((a) => a.name.trim() && (a.drug === null || a.drug.trim())), c.circular);
    }
  });
  test('a circular is recorded once, and a medicine is added once', () => { /* unique circulars; unique lowered added names */ });
  ```
- [ ] **Step 2: Run them.**
  Run: `node --test test/pndf-changes.test.js`.
  Expected: FAIL, the file does not exist.
- [ ] **Step 3: Read every circular in spec §4**, both the known table and the still-to-read list, plus any new hits from hta.dost.gov.ph's issuances.
  - Download each into a new empty folder in the session scratchpad.
  - Extract the page images with pypdf (`python -I <script> <pdf> <outdir>`, the script in a different folder) and read them.
  - For each circular, write a row in the record doc's §2: the number, the date printed, the subject, and the verdict (medicine, preparation or neither) with the medicines.
  - Where sources disagree, the circular's date wins. A circular that cannot be found goes in §4 "Left out".
- [ ] **Step 4: Check each candidate medicine**, recording the evidence in the doc:
  - It is absent from the November 2022 PDF. Search `pndf-2022-11.json`'s names and other names, then the PDF's pages by hand.
  - It is a `pndf` name in `formulary_names`, written exactly as stored.
  - Its DDInter drug is the name's `drug_id`, by `drug_name`, or null.
  - A medicine absent from the September 2026 edition goes to §4, "waits for the next edition".
- [ ] **Step 5: Account for each drug only 2026 lists** (`drug_formulary` `pndf` with no `pndf-2022-11` row; 49 on 2026-10-30) in §3. Each is one of:
  - a route variant;
  - a 2022 name that matched nothing, naming that name;
  - a recorded circular.
- [ ] **Step 6: Search for a public copy of "PNDF Data Release (September 2026)"** (pnf.doh.gov.ph, doh.gov.ph) and record the result in §5. If one is found, set its URL in `EDITIONS` with a ledger ruling. Search the circulars read for the purpose sentence and record it in §6.
- [ ] **Step 7: Write `pndf-changes.json`** from the doc's verdicts, and add its row to `db/data/README.md`: "hand-curated from the DOH Department Circulars it links; read 2026-…; government works, RA 8293 §176.1".
- [ ] **Step 8: Run the shape tests.**
  Run: `node --test test/pndf-changes.test.js`.
  Expected: PASS.
- [ ] **Step 9: Commit**: "Record the medicines DOH circulars added since November 2022".

### Task 4: The changes in the database

**Files:**
- Modify: `medguard-api/db/pndf-normalise.js` (add `additionRows`)
- Modify: `medguard-api/db/import-pndf.js` (read the file; write changes and additions)
- Modify: `medguard-api/db/schema.sql`, `db/grants.sql`, `db/fingerprint.sql`
- Test: `medguard-api/test/pndf-normalise.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes:
  - Task 2's `editionNames` output for 2026 and `nameOf` (drug id to `drug_name`);
  - Task 3's file shape.
- Produces:
  - `additionRows(changes, names, label) -> Array<{ circular: string, name: string }>`, where `names` is `Map<lowered name, { name, drugName: string|null }>` and `label` is the edition's label (`September 2026`). It throws when an added name is not in the edition, or when its `drug` is not exactly the name's `drugName` (both null, or the same string).
  - Table `medguard.formulary_changes (circular VARCHAR(20) PRIMARY KEY, country_code CHAR(2), source VARCHAR(40), issued DATE NOT NULL, url TEXT NOT NULL CHECK (url ~ '^https://'))`, FK `(country_code, source)` to `formulary_editions` `ON DELETE CASCADE`. The subject stays in the file.
  - Table `medguard.formulary_additions (circular, country_code, source, name)`:
    - PK `(circular, name)`;
    - FK `circular` to `formulary_changes` `ON DELETE CASCADE`;
    - FK `(country_code, source, name)` to `formulary_names` `ON DELETE CASCADE`.

  The drug comes from the name, so the curated `drug` is a check, not a second copy. Ruling, against spec §3's "resolves a drug by its exact DDInter name": this is stricter, since a wrong match on a medicine we put a date on fails the run.

- [ ] **Step 1: Write the failing unit tests**:
  - `'a recorded medicine is a name in the edition, with the drug that name matched'`: two changes over a names map return their rows.
  - `'a recorded medicine the edition does not name fails the import'`: `assert.throws(…, /"Dapaglifozin" \(DC 2023-0169\) is not a name in the September 2026 edition/)`.
  - `'a recorded drug that is not the drug its name matched fails the import'`: `assert.throws(…, /DC 2023-0169: "Dapagliflozin" matched Dapagliflozin, not Empagliflozin/)`.
- [ ] **Step 2: Run them.**
  Run: `node --test test/pndf-normalise.test.js`.
  Expected: FAIL, `additionRows` is not exported.
- [ ] **Step 3: Implement `additionRows`** with exactly those messages.
  - In `import-pndf.js`: read `db/data/pndf-changes.json`; refuse an `edition` other than `pndf`; build the map from the 2026 names; call `additionRows` before `BEGIN`, so a failure writes nothing.
  - Insert the changes and additions after the names.
  - Print `  changes: <n> circulars, <m> medicines (<k> matched)`.
  - Add the tables to schema, grants and fingerprint. Additions are hashed as `circular|source|name`, changes as `circular|source|issued|url`.
- [ ] **Step 4: Write the failing integration tests**, behind `guard(t)`:
  - `'every medicine a recorded circular added is a name in the September 2026 edition'`.
  - `'a drug a recorded circular added is listed by pndf and not by pndf-2022-11'`.
  - `'every recorded circular has a date, a link and at least one medicine'`.
- [ ] **Step 5: Run.**
  Run: `npm run db:schema; npm run db:pndf; node --test --test-name-pattern="circular|formulary|fingerprint|privilege" test/integration.test.js test/integration-accounts.test.js`.
  Expected: the import prints the changes line; the tests PASS. The unit tests PASS too.
- [ ] **Step 6: Commit**: "Import the circulars' additions with the formulary".

### Task 5: The API

**Files:**
- Create: `medguard-api/src/services/formulary.js`
- Create: `medguard-api/src/routes/formulary.js`
- Modify: `medguard-api/src/app.js` (register the route), `src/services/medicines.js` (`getMedicine` adds `formularyRecord`), `src/routes/medicines.js` (the detail schema names it)
- Test: `medguard-api/test/integration.test.js`, `medguard-api/test/api.test.js`

**Interfaces:**
- Consumes: Task 2's and Task 4's tables.
- Produces:
  - `getFormulary(pg, { edition } = {}) -> null | { edition: string, editions: Array<{ source, label, title, url: string|null }>, changes: Array<{ circular, issued: 'YYYY-MM-DD', url, added: Array<{ name, drugName: string|null }> }>, names: Array<{ name, drugName: string|null, parts: Array<{ name, drugName: string|null }>|null, added: 'YYYY-MM-DD'|null }> }`.
    - `editions` latest first (`as_of DESC`);
    - `edition` defaults to the latest; null when the edition is unknown;
    - `changes` newest first (`issued DESC, circular DESC`), each one's `added` by `lower(name)`;
    - `names` by `lower(name)`. A name's `added` is the `issued` of the circular that added it. Additions belong to one edition (`pndf`), so every other edition's names have `added` null.
  - `formularyRecordOf(pg, drugId) -> { editions: Array<{ source, label }>, added: { circular, issued, url } | null }`. `editions` oldest first, only those whose `drug_formulary` lists the drug.
  - `getMedicine(...)` gains `formularyRecord: formularyRecordOf(pg, base.lead.drug_id)`, in its `Promise.all`.
  - `GET /api/public/formulary?edition=<source>`:
    - `edition` optional, `pattern: '^[a-z0-9-]{1,40}$'`, else 400;
    - 404 `"No such formulary edition"` when `getFormulary` returns null;
    - the `publicRateLimit` and `publicErrors` of `routes/medicines.js`;
    - a full response schema, `parts` typed `['array', 'null']`.

- [ ] **Step 1: Write the failing tests.**
  - In `integration.test.js`, through `buildApp` and `app.inject`:
    - `'formulary.js never reads interactions'` (static, as for `medicines.js`).
    - `'the formulary route lists the editions latest first, the changes newest first, and the chosen edition\'s names'`: `edition === 'pndf'`; `editions.map(e => e.label)` is `['September 2026', 'November 2022']`; changes sorted by `issued` descending; "Paracetamol" has `drugName` Acetaminophen; `?edition=pndf-2022-11` returns the 2022 names, with no name `added`.
    - `'a circular\'s date reaches the website as printed'`: the first change's `issued` equals the file's string exactly.
    - `'an unknown formulary edition is not found'`: `?edition=pndf-1999` gives 404.
    - `'a medicine page carries its formulary record through the route'`: `/api/public/medicines/acetaminophen` gives `formularyRecord.editions` labels `['November 2022', 'September 2026']` and `added` null; the first recorded medicine with a drug has `added.circular` from the file and editions `['September 2026']`.
  - In `api.test.js`, with the fake pg: `'a malformed formulary edition is refused'`: `?edition=DROP%20TABLE` gives 400.
- [ ] **Step 2: Run them.**
  Run: `node --test --test-name-pattern="formulary|circular" test/integration.test.js test/api.test.js`.
  Expected: FAIL, 404 from Fastify's not-found handler, and the static test fails to read the file.
- [ ] **Step 3: Implement the service, the route and the profile field.** Dates as `issued::text`. Drug names by joining `drugs` on `drug_id`; a part's name via `jsonb_array_elements(parts) WITH ORDINALITY`, kept in order.
- [ ] **Step 4: Run.**
  Run: `npm test > <ledger dir>/api.log`.
  Expected: all pass.
- [ ] **Step 5: Commit**: "Serve the formulary editions, changes and names".

### Task 6: The medicine page's line

**Files:**
- Create: `medguard/src/util/dates.js` (`inWords` moved from `BrandView.vue`, plus `monthYear`)
- Create: `medguard/src/util/formulary.js` (`formularyLine`)
- Modify: `medguard/src/views/BrandView.vue` (import `inWords`), `src/views/MedicineView.vue` (the line at `listedAtTop`)
- Test: `medguard/src/util/formulary.test.js`, `src/views/MedicineView.test.js`

**Interfaces:**
- Consumes: Task 5's `formularyRecord`.
- Produces:
  - `inWords(iso) -> '11 April 2023'` and `monthYear(iso) -> 'April 2023'`, both UTC.
  - `formularyLine(medicine) -> null | { kind: 'added', circular: '2023-0169', url, date: '11 April 2023' } | { kind: 'editions', text: 'in November 2022 and in September 2026' } | { kind: 'plain' }`, using `joinAnd` from `config/severity.js`.

- [ ] **Step 1: Write the failing tests.**
  - In `formulary.test.js`:
    - null when `listedAtTop` would be false, either because `formulary` is false or because `sections[0].section !== null` (Review Focus 3);
    - `added` wins over editions;
    - two editions give `'in November 2022 and in September 2026'`;
    - one edition gives `plain`;
    - `inWords('2023-04-11')` is `'11 April 2023'`;
    - `monthYear('2023-04-11')` is `'April 2023'`.
  - In `MedicineView.test.js`, adding `formularyRecord` to the fixtures:
    - `'says a medicine came onto the formulary by a dated circular, linked'`: the text is exactly "Added to the Philippine National Drug Formulary by DOH Department Circular 2023-0169, dated 11 April 2023."; the circular link has the file's `href`, `target="_blank"` and `rel="noopener noreferrer"`; the formulary words link to `/formulary`.
    - `'says a medicine is in both editions'`: "Listed in the Philippine National Drug Formulary in November 2022 and in September 2026."
    - `'keeps the plain line when the documents show nothing more'`: "Listed in the Philippine National Drug Formulary".
    - `'puts no line at the top when only a route section is listed'`: the hydrocortisone fixture; the topical section still says "Listed in the Philippine National Drug Formulary".
- [ ] **Step 2: Run them.**
  Run: `npx vitest run src/util/formulary.test.js src/views/MedicineView.test.js`.
  Expected: FAIL, the module is missing and the text doesn't match.
- [ ] **Step 3: Implement.** The `formulary-line` paragraph renders by `kind`. "Philippine National Drug Formulary" is a `RouterLink` to `/formulary`. "DOH Department Circular 2023-0169" is the external link, its number being `circular` without `DC `. The route-section line stays exactly as it is.
- [ ] **Step 4: Run.**
  Run: `npm run test; npm run lint`.
  Expected: all pass, lint clean.
- [ ] **Step 5: Commit**: "A medicine page dates its formulary listing from the documents".

### Task 7: The Formulary page

**Files:**
- Create: `medguard/src/views/FormularyView.vue`
- Modify: `medguard/src/router/index.js` (`/formulary`, meta title `` `Formulary · ${site.name}` ``), `src/config/site.js` (`navLinks` and footer Navigate entry), `public/sitemap.xml`
- Test: `medguard/src/views/FormularyView.test.js`, `src/config/site.test.js`

**Interfaces:**
- Consumes:
  - `GET /api/public/formulary[?edition=]` (Task 5);
  - `inWords`, `monthYear` (Task 6);
  - Task 3's record doc §6 for the purpose sentence. Put it in `FormularyView.vue` as a constant `{ text, circular, url }`, or leave it out if §6 found none.
- Produces: the page. Its copy, exactly:
  - heading "Philippine National Drug Formulary", with "Department of Health" as its eyebrow;
  - the edition group `aria-label="Edition"`, `aria-pressed` buttons labelled by `label`;
  - the edition's `title`, linked when `url` is set;
  - h2 `Changes since <oldest edition label>`, each entry "DOH Department Circular <number> · <inWords(issued)>" (the circular linked), then its medicines joined with `, `;
  - h2 `Names in the <label> edition`;
  - the count line `<n> names in this edition` (or `1 name`);
  - a filter labelled "Filter names", and when nothing matches, `No name in this edition matches “<q>”.`;
  - the tag `Added <monthYear(added)>`.

- [ ] **Step 1: Write the failing tests** in `FormularyView.test.js`, mocking `@/util/api` as `MedicineView.test.js` does. Each assertion uses the fixture's values:
  - `'asks for the latest edition and lists the editions latest first, each naming its document'`: the first call is `/api/public/formulary`; the buttons read September 2026, then November 2022; the 2022 title links to PhilHealth; the 2026 title is plain text.
  - `'lists the changes newest first, each circular linked in a new tab, its medicines linked when matched'`: an unmatched medicine is text.
  - `'lists every name, a matched one linked to its page and an unmatched one as text, a combination\'s parts each on its own'`.
  - `'counts the names and narrows them as you type, brackets and percent signs included'`: "0.9%" keeps "0.9% Sodium Chloride"; "(as" keeps the salted names; "+" keeps the combinations; "zzz" shows the no-match line (Review Focus 2).
  - `'marks a name a circular added'`: "Added April 2023".
  - `'picking an edition asks for it'`: the second call is `/api/public/formulary?edition=pndf-2022-11`; the change list is unchanged.
  - `'reads as loading until the answer comes'`: "Loading…" with `role="status"`, as on the medicine page.
  - `'says when the formulary could not be looked up'`: a rejected call shows `.error-strip` "MedGuard could not look that up. Try again."
  - `'never says removed or discontinued'`.
  - In `site.test.js`: change the two `reference` expectations to `['Medicines', 'Formulary', 'Compare']`, and add one that the footer's Navigate group holds Formulary after Medicines.
- [ ] **Step 2: Run them.**
  Run: `npx vitest run src/views/FormularyView.test.js src/config/site.test.js`.
  Expected: FAIL, the module is missing and the menu lacks Formulary.
- [ ] **Step 3: Implement the view, route, menu entry, footer link and sitemap entry** (`/formulary`, priority 0.8). Build from `EditorialHeader`, `.paper-card`, `MedicineLink` (same tab) and `ReferenceNote`. The filter is `name.toLowerCase().includes(q.trim().toLowerCase())`. A stale answer is dropped by a sequence counter, as `MedicineView.vue` does.
- [ ] **Step 4: Run.**
  Run: `npm run test; npm run lint; npm run build`.
  Expected: all pass, lint clean, build succeeds.
- [ ] **Step 5: Commit**: "A Formulary page: the changes by circular and every name in an edition".

### Task 8: Attribution, docs, rebuild and the browser

**Files:**
- Modify:
  - `medguard/src/views/AboutView.vue` (the PNDF attribution names both editions and the circulars, as works of the Government of the Philippines, RA 8293 §176.1);
  - `CLAUDE.md` (Stack: the four tables and counts; Commands: `db:pndf` writes editions, names and changes from `pndf-changes.json`; Architecture: the reference-table list and count, the public routes list, `/formulary` in the routes and menu, the medicine page's dated line);
  - `docs/audit/README.md` (spec, plan, record);
  - `docs/audit/report-notes.md` (one entry);
  - `docs/audit/2026-10-29-pndf-2022-plan.md` (Task 3 marked superseded by this spec).
- Test: the About page's existing test, if one pins the attribution text.

- [ ] **Step 1: Write the About change and docs.** Run `npx vitest run src/views/AboutView.test.js` if it exists. Expected: PASS after any pinned text is updated.
- [ ] **Step 2: Rebuild the local database from scratch inputs.**
  Run: `cd medguard-api; npm run db:rebuild > <ledger dir>/rebuild.log`.
  Expected: the PNDF step prints the names and changes lines; exit 0.
- [ ] **Step 3: Run every suite.**
  Run: `cd medguard-api; npm test`, `cd medguard; npm run test; npm run lint; npm run build`, `cd medguard-mcp; npm test`, `cd medguard-agent; .venv/Scripts/python -m pytest -q`.
  Expected: all pass. The agent tests call no model.
- [ ] **Step 4: Check in the browser** (the running API on 3000 and website on 5173), at 1280 px and an emulated 390 px:
  - `/formulary` in both editions, filtered by "0.9%" and "(as";
  - a matched name opening its medicine page;
  - one medicine of each line kind: a recorded circular, both editions (`/medicines/acetaminophen`) and a plain one, plus hydrocortisone's section;
  - the menu and footer.

  Expected: no sideways scroll and no console error.
- [ ] **Step 5: Commit**: "Record the formulary record".
- [ ] **Step 6: Final self-review** (executing-plans), then superpowers:finishing-a-development-branch. The PR is stacked on #57 (base `feature/page-reorganisation`), opened only when the owner asks.
