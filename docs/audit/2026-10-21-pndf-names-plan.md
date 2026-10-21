# PNDF names Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Correct every misspelling in the PNDF release as it is read, match PNDF generics to
MedGuard drugs through RxNorm when the strings differ, and make the corrected PNDF names
searchable through a generated, committed alias file.

**Architecture:**
- Corrections are applied in `singleGenerics()`.
- A new pure module, `db/pndf-names.js`, decides identity (RxNorm concept or moiety, plus the
  PNDF's ATC class as a second key) and which names to add.
- A new script, `db/pndf-aliases.js`, does the RxNav I/O once per release and writes
  `db/data/pndf-aliases.json`.
- `db/seed-aliases.js` seeds that file beside `inn-aliases.json`. `db:pndf` then matches through
  the seeded names, so the rebuild never calls the network for this.

**Tech Stack:** Node 24 ESM, `node:test`, `pg`, RxNav REST (exact match, properties, related).

**Spec:** [`2026-10-21-pndf-names-spec.md`](./2026-10-21-pndf-names-spec.md)

## Global Constraints

- **Database.** Local `medguard` database only (the shared server holds 18 databases). Cloud SQL
  is untouched.
- **Credentials.** Use `medguard-api/.env`'s `DB_ADMIN_*`. Never write a password anywhere.
- **Dependencies.** No new ones.
- **Commits.** None, and no attribution trailer. The owner commits on request.
- **Offline rebuild.** `db:rebuild` must not call the network for PNDF names. Only
  `db:pndf-aliases` does.
- **Spelling.** British spelling in prose and comments. Corrected names keep the PNDF's own
  casing (Title Case).
- **Corrections.** These ten, exactly as in spec §3:
  - Propylthiouracyl→Propylthiouracil
  - Mycophenolate Acid→Mycophenolic Acid
  - Lumefantrin→Lumefantrine
  - Leuproreline→Leuprorelin
  - Ceftaxidime→Ceftazidime
  - 5-fluoroyctosine→5-fluorocytosine
  - 4-methylprazole→4-methylpyrazole
  - Petroleum→Petroleum Jelly
  - Tromethamol→Trometamol
  - Carmona retusa (Vahl) Masam (Fam. Boraglinaceae)→Carmona retusa (Vahl) Masam (Fam. Boraginaceae)
- **Temporary files.** Measurements and scratch output go to the session scratchpad.

## Review Focus

1. **RxNav fails mid-run** (HTTP error, timeout, rate limit). The generator must exit non-zero
   and leave the committed file untouched, never writing a partial one. Task 4 makes every lookup
   before the single write.
2. **Re-running the generator after its own output has been seeded** must produce the same file.
   It computes existing names from `inn-aliases.json`, never from the database's `alt_names`.
   Task 6 runs it twice and diffs.
3. **Case and spacing variants of an existing name** ("Amlodipine besilate" against
   "Amlodipine Besilate") must not be added twice or reported as collisions. The comparison
   ignores case; Task 3's test pins this.
4. **One new name confirmed for two different drugs** by two PNDF generics must be dropped from
   both and reported. Task 3's test pins this.
5. **An `inn-aliases.json` name that the PNDF also yields for the same drug** must be seeded once.
   Task 5's union ignores case, and its integration test pins "every alias comes from a file".

---

### Task 1: Corrections applied as the release is read

**Files:**
- Modify: `medguard-api/db/pndf-normalise.js`: `CORRECTIONS` (exported, the ten rows),
  `singleGenerics`, `matcher` (drop its own correction), and new `staleCorrections`,
  `PNDF_FILE`, `pndfTables`.
- Modify: `medguard-api/db/import-pndf.js`: use `PNDF_FILE` and `pndfTables`, print stale
  corrections, update the header comment.
- Test: `medguard-api/test/pndf-normalise.test.js`

**Interfaces:**
- Produces:
  - `CORRECTIONS: Record<string, string>`;
  - `PNDF_FILE = 'pndf-2026-09.xlsx'`;
  - `pndfTables(book: { rows(name): any[][] }) -> { masterlist, generics, ingredients, salts }`;
  - `singleGenerics(tables)`, whose entries carry corrected `name`, `salt` and `otherNames`;
  - `staleCorrections({ ingredients, salts }) -> string[]`, the wrong spellings found in no
    ingredient name, other-name token or salt.

- [ ] **Step 1: Write the failing tests.** Replace the test "a misspelling in the PNDF is
  corrected before matching" with two tests:
  - "every name a generic carries is corrected as the release is read". It builds
    `singleGenerics` from four one-ingredient generics using release rows:
    - Propylthiouracyl (`s_genID` 474);
    - Ceftazidime, with `s_othname` "Ceftaxidime";
    - Ketorolac, with a salt `{ salthy_ID: '068', salt_hydration: 'Tromethamol' }`;
    - Petrolatum, with `s_othname` "Petroleum".

    It asserts the entries' `name` is "Propylthiouracil", `otherNames` is `['Ceftazidime']`,
    `salt` is "Trometamol" and `otherNames` is `['Petroleum Jelly']`. It also asserts that
    `JSON.stringify(entries)` contains no key of `CORRECTIONS`.
  - "a correction the release no longer needs is reported". `staleCorrections({ ingredients:
    [propylthiouracyl], salts: [] })` deep-equals every `CORRECTIONS` key except
    "Propylthiouracyl", in the object's key order.
- [ ] **Step 2: Run** `node --test test/pndf-normalise.test.js` from `medguard-api/`.
  Expected: the two new tests FAIL, because `staleCorrections` is not exported and the names are
  uncorrected.
- [ ] **Step 3: Implement.**
  - Correct each field with `CORRECTIONS[s] ?? s`: the name, every token of the split other
    names, and the salt string.
  - `matcher()` stops looking up `CORRECTIONS`.
  - `pndfTables` holds the four `tableOf` calls that `import-pndf.js` makes today, with the same
    key columns.
- [ ] **Step 4: Update `import-pndf.js`.**
  - Use `path.join(__dirname, 'data', PNDF_FILE)` and `pndfTables(book)`.
  - After the first summary line, print ``  corrections: ${n} applied${stale.length ? `; no longer needed: ${stale.join(', ')}` : ''}``,
    where `n` is the number of keys minus the stale ones.
  - Header comment: names are corrected as read, and the importer still writes none. They
    reach search through `db/data/pndf-aliases.json`; see `db/pndf-aliases.js`.
- [ ] **Step 5: Run** `node --test test/pndf-normalise.test.js`. Expected: all PASS.
- [ ] **Step 6: Run** `npm run db:pndf -- --dry-run`. Expected: "corrections: 10 applied", the
  same "matched 490/671 … to 432 drugs" as before, and none of the ten wrong spellings in the
  unmatched list.

### Task 2: Identity through RxNorm (pure)

**Files:**
- Create: `medguard-api/db/pndf-names.js`
- Test: `medguard-api/test/pndf-names.test.js`

**Interfaces:**
- Consumes: entries from Task 1, shaped `{ id, name, salt, suffix, otherNames, atc }`.
- Produces:
  - `fullName(entry) -> string`: `${name} ${salt}` if salted, else `${name} ${suffix}` if
    suffixed, else `name`.
  - `rxnormIdentity({ drugs, concepts, families }) -> { resolves(name, entry), identify(entry) }`,
    where:
    - `drugs` is `Array<{ drug_id: number, drug_name: string, rxcui: string|null, classes: string[] /* level 4 */ }>`;
    - `concepts` is `Map<lowerName, Array<{ rxcui: string, tty: string, ingredient: string|null }>>`,
      where `ingredient` is the IN of a PIN and null otherwise;
    - `families` is `Map<inRxcui, Set<rxcui>>`, the IN and all its PINs;
    - `resolves` returns `{ drugId }` or `{ reason }`, the reason being one of
      `'family name' | 'no RxNorm route' | 'ambiguous' | 'class disagrees'`;
    - `identify` tries `[fullName(entry), ...entry.otherNames]` in order and returns
      `{ drugId, via }` for the first that resolves, or `{ drugId: null, reason }` with the
      distinct reasons joined by ", ".

- [ ] **Step 1: Write the failing tests.** One fixture set, with RxNorm ids from spec §3 or made
  up where marked:
  - Acyclovir: rxcui "281", classes `['J05AB']`.
  - Leucovorin: "6313", `['V03AF']`.
  - Hydrocortisone: "5492", `['H02AB']`; Hydrocortisone butyrate: "103468", `['D07AB']`.
  - Conjugated estrogens and "Conjugated estrogens (topical)": both "4099", `['G03CA']`.
  - Medroxyprogesterone acetate: "1000112", `['G03AC']`.
  - Asparaginase Erwinia chrysanthemi: "1431738", `['L01XX']`; Asparaginase Escherichia coli:
    rxcui null, `[]`.
  - Scopolamine: "9601", `['A04AD','N05CM','S01FA']`.
  - Isosorbide and Isosorbide mononitrate: both "28004", `['C01DA']`.
  - Edetate calcium disodium anhydrous: "1368950", `[]`.

  The tests:
  1. "a name RxNorm knows as the drug's own concept" → `identify(Aciclovir, atc ['J05AB01'])`
     gives Acyclovir's id, `via` "Aciclovir".
  2. "a salt is its moiety's drug when MedGuard holds only one" → Calcium Folinate (PIN
     "225852", ingredient "6313"; family "6313" → {6313, 225852}) gives Leucovorin.
  3. "among a moiety's drugs, the one holding the ingredient itself" → Hydrocortisone, salt
     "Sodium Succinate", atc ['H02AB09'] (PIN "5493" made up; family "5492" → {5492, 103468,
     5493}) gives Hydrocortisone.
  4. "route variants sharing a concept go to the base drug" → Conjugated Estrogen gives
     Conjugated estrogens.
  5. "the bare name of a salted generic is never tried" → Medroxyprogesterone, salt "Enanthate",
     where only "medroxyprogesterone" (IN "6691", family {6691, 1000112}) is known. Expected
     `drugId` null.
  6. "a name that begins other drugs' names is a family, not a drug" → Asparaginase (IN "1156",
     family {1156, 1431738}) gives `drugId` null and a reason containing "family name".
  7. "the PNDF's own class must agree" → `resolves('Hyoscine', entry with atc ['A03BB01'])`
     where "hyoscine" → IN "9601". Expected `{ reason: 'class disagrees' }`.
  8. "a concept two drugs claim is ambiguous" → "isosorbide 5-mononitrate" (PIN "28004")
     gives `drugId` null and a reason containing "ambiguous".
  9. "no class on the drug means no confirmation" → Sodium Calcium Edetate (PIN "1903",
     ingredient "1368950", family {1368950, 1903}) gives a reason containing "class disagrees".
- [ ] **Step 2: Run** `node --test test/pndf-names.test.js`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `rxnormIdentity` in `db/pndf-names.js`** by the rules of spec §4.2.
  - G2 uses the drugs' lower-cased names: `n.startsWith(key + ' ') && !n.startsWith(key + ' (')`,
    and the key is not itself a drug name.
  - The "base drug" filter keeps drugs whose name has no " (" when exactly one does.
  - G3 compares `entry.atc` codes of length ≥ 5, cut to 5 characters, with the drug's
    `classes`.
- [ ] **Step 4: Run** `node --test test/pndf-names.test.js`. Expected: 9 PASS.

### Task 3: Which names become search names (pure)

**Files:**
- Modify: `medguard-api/db/pndf-names.js`
- Test: `medguard-api/test/pndf-names.test.js`

**Interfaces:**
- Consumes: `fullName`, and `resolves` from Task 2.
- Produces:
  - `searchNames(matches, { resolves, known }) -> { names: Map<drug_id, string[]>, collisions: Array<{ name, drugId }> }`,
    where:
    - `matches` is `Array<{ entry, drugId }>`;
    - `known` is `Map<lowerName, Set<drug_id>>`, built from `drug_name`, `generic_name`,
      `brand_names` and the curated aliases;
    - each list in `names` is sorted.
  - `misdirected(entries, intended, matchAfter) -> entry[]`: the entries where
    `matchAfter(e) !== intended.get(e.id)`.

- [ ] **Step 1: Write the failing tests:**
  1. "a salt form RxNorm confirms is added". Amlodipine (12), salt Besilate, with `resolves`
     stubbed to give `{ drugId: 12 }` for "Amlodipine Besilate", gives
     `names.get(12)` = `['Amlodipine Besilate']`.
  2. "a name the drug already has is not added, whatever its case". Known "amlodipine besilate"
     → {12} gives no names and no collisions.
  3. "a name another drug carries is a collision, not an alias". Known "calcium folinate" → {99}
     with drugId 7 gives `collisions` `[{ name: 'Calcium Folinate', drugId: 7 }]`.
  4. "nothing RxNorm does not confirm is added". `resolves` gives `{ reason: 'no RxNorm route' }`,
     so `names.size` is 0.
  5. "a vaccine is named with its suffix, never by the disease alone". Entry "Yellow Fever",
     suffix "Vaccine": `resolves` is called only with "Yellow Fever Vaccine".
  6. "a name confirmed for two drugs goes to neither". Two entries both yield "Heparin Sodium"
     for drugs 1 and 2, giving no names and two collisions.
  7. "the self-check finds a generic an alias would send elsewhere". `misdirected([e1, e2],
     Map{e1→3, e2→null}, e => e === e2 ? 5 : 3)` gives `[e2]`.
- [ ] **Step 2: Run** `node --test test/pndf-names.test.js`. Expected: the 7 new tests FAIL.
- [ ] **Step 3: Implement `searchNames` and `misdirected`.** Candidate names are
  `[fullName(entry), ...entry.otherNames]`.
- [ ] **Step 4: Run** `node --test test/pndf-names.test.js`. Expected: 16 PASS.

### Task 4: The generator, `db:pndf-aliases`

**Files:**
- Create: `medguard-api/db/pndf-aliases.js`
- Create (by running it): `medguard-api/db/data/pndf-aliases.json`
- Modify: `medguard-api/package.json`, adding the script
  `"db:pndf-aliases": "node db/pndf-aliases.js"`.

**Interfaces:**
- Consumes:
  - `pndfTables`, `singleGenerics`, `matcher` and `PNDF_FILE` (Task 1);
  - `rxnormIdentity` and `fullName` (Task 2);
  - `searchNames` and `misdirected` (Task 3).
- Produces: `db/data/pndf-aliases.json`, shaped
  `{ "_comment": [...], "<drug_name>": ["Name", ...] }`, with keys and names sorted. The
  `_comment` says the file is generated, which rules confirm each name, and that it is reviewed
  as a diff.

- [ ] **Step 1: Write the script.**
  1. Read the release and build the singles.
  2. Read drugs (`drug_id`, `drug_name`, `generic_name`, `brand_names`) and level-4
     `drug_classes` with `adminPoolConfig()`. Read `inn-aliases.json` and `rxnorm-cache.json`
     (`rxcui` by `drug_name`).
  3. Build `drugsCurated`: the database rows, with `alt_names` from `inn-aliases.json` only. Set
     `exact = matcher(drugsCurated)`.
  4. **RxNav.** Make every lookup first, at concurrency 6, with 3 retries and lower-cased
     queries:
     - `/rxcui.json?name=…&search=0` for each distinct candidate string
       (`fullName` + `otherNames` of every single);
     - `/rxcui/{id}/properties.json` for the tty;
     - `/rxcui/{id}/related.json?tty=IN` for a PIN's ingredient;
     - `/rxcui/{in}/related.json?tty=PIN` for each family.

     Any failure throws, so the script exits 1 before writing.
  5. **Spelling report.** For every ingredient name, other-name token, salt and generic other
     name in the release that has no exact concept, print one line with
     `/spellingsuggestions.json`'s first three suggestions. This is how a new release's typos
     surface.
  6. Identify each single: `exact(e)`, else `rx.identify(e)`. Build `known` and run
     `searchNames`.
  7. **Self-check.** Run `misdirected(singles, intended, matcher(drugsCurated + new names))`.
     If it is non-empty, print each entry and exit 1.
  8. Print the totals: bridged generics, each with its `via`; unmatched generics with reasons;
     collisions; names added. Then write the JSON.
- [ ] **Step 2: Run** `npm run db:pndf-aliases`. Expected:
  - bridged about 15 (spec §3), including Aciclovir → Acyclovir, Calcium Folinate → Leucovorin
    and Sodium Valproate → Valproic acid;
  - none of: Medroxyprogesterone (as Enanthate), Asparaginase, Hyoscine (as N-Butyl Bromide);
  - self-check clean;
  - the file written with about 200 names.
- [ ] **Step 3: Read the generated file in full** (it is short) and record anything doubtful in
  Task 7's audit update. No name in it may be a key of `CORRECTIONS`:
  `grep -c` for each key gives 0.

### Task 5: The seeder loads both files and drops stale names

**Files:**
- Modify: `medguard-api/db/seed-aliases.js`
- Test: `medguard-api/test/integration.test.js`, in the INN/BAN aliases section.

**Interfaces:**
- Consumes: `db/data/inn-aliases.json` and `db/data/pndf-aliases.json` (Task 4).
- Produces: `drugs.alt_names` holds the union per drug (curated first, ignoring case), and is
  NULL on every drug in neither file.

- [ ] **Step 0: Record the Singapore baseline** while `alt_names` still holds only the curated
  names: `node db/import-hsa.js --dry-run > <scratchpad>/hsa-before.txt`. Task 7 compares
  against it.
- [ ] **Step 1: Write the failing integration test** "every alias comes from one of the two
  alias files".
  - Read both JSON files (drop `_comment`) and build drug_name → Set(lower-cased names).
  - Run `SELECT drug_name, alt_names FROM medguard.drugs WHERE alt_names IS NOT NULL`.
  - Assert every alias of every row is in its drug's set.
  - Assert the row count equals the number of distinct keys that match a drug.
- [ ] **Step 2: Run** `node --test test/integration.test.js`. Expected: FAIL. The PNDF file is
  not seeded yet, so the count differs.
- [ ] **Step 3: Implement.**
  - Merge the two files in order into drug_name → names, de-duplicating ignoring case.
  - In one transaction on a pooled client: `UPDATE medguard.drugs SET alt_names = NULL WHERE
    alt_names IS NOT NULL`, then the per-key UPDATEs.
  - Report unmatched keys with their file's name.
  - Header comment: two files, cleared and replaced on each run.
- [ ] **Step 4: Run** `npm run db:aliases`, then `node --test test/integration.test.js`.
  Expected: PASS. Seeded about 250 names. 0 unmatched keys, or each reported one explained.

### Task 6: The import matches through the new names; integration tests

**Files:**
- Test: `medguard-api/test/integration.test.js`, in the PNDF section.

**Interfaces:**
- Consumes: the seeded `alt_names` (Task 5) and `CORRECTIONS` (Task 1).

- [ ] **Step 1: Write the failing integration tests:**
  1. "a PNDF name in another spelling finds its medicine, and the medicine is flagged". For
     `[['Calcium Folinate','Leucovorin'], ['Aciclovir','Acyclovir'], ['Sodium Valproate','Valproic acid']]`,
     `(await drugs.searchDrugs(pg, name, 5))[0]` has that `drug_name` and `matched_alias` equal
     to the name. Then `flagged(['Acyclovir','Leucovorin','Valproic acid'])` deep-equals all
     three.
  2. "no misspelling from the release is a name anywhere". For every `CORRECTIONS` key,
     `interactions.checkInteractions(pg, [key, 'Warfarin'])` has `unresolved` including the key.
  3. "a look-alike never takes another medicine's PNDF name". For "Hyoscine N-Butyl Bromide",
     "Medroxyprogesterone Enanthate" and "Asparaginase", `checkInteractions(pg, [name,
     'Warfarin']).unresolved` includes the name.
- [ ] **Step 2: Run** `node --test test/integration.test.js`. Expected: test 1 FAILS on the flag,
  since `db:pndf` has not re-run. Tests 2 and 3 PASS already, because they guard against
  regression.
- [ ] **Step 3: Run** `npm run db:pndf`. Expected: the matched count rises by the bridged
  generics, and "corrections: 10 applied".
- [ ] **Step 4: Run** `npm test` from `medguard-api/`. Expected: every test passes. Then run the
  CI-like run, with `DB_NAME` set to an empty string; the integration tests skip and the rest
  pass.
- [ ] **Step 5: Run `npm run db:pndf-aliases` again and diff the file.** Expected: no change.
  This is Review Focus 2.

### Task 7: Rebuild, measure, document

**Files:**
- Modify:
  - `docs/audit/2026-10-21-pndf-import.md` (§2, §3, §5, §6, §7);
  - `docs/audit/README.md`;
  - `CLAUDE.md` (Stack, Commands, the PNDF gotcha);
  - `medguard-api/db/README.md`;
  - `medguard-api/db/data/README.md`;
  - `docs/report/appendices/data-provenance.md` (in the report's own repository).

- [ ] **Step 1: Run** `node db/import-hsa.js --dry-run > <scratchpad>/hsa-after.txt` and compare
  its "resolved" and "brand rows" lines with Task 5's `hsa-before.txt`. List the newly resolved
  ingredients, so the Singapore change is measured, not assumed.
- [ ] **Step 2: Run** `npm run db:rebuild`. Expected: every step is green and `pipeline-stats`
  prints.
- [ ] **Step 3: Measure** into the scratchpad:
  - drugs flagged;
  - the not-checkable share of formulary pairs, by the query in the 2026-10-21 audit §3 method
    (pairs among `drug_formulary` drugs whose classes all start with C, G, J, M, N or S, with no
    interactions row);
  - alias names and drugs;
  - HSA resolved ingredients and SG brands and drugs.
- [ ] **Step 4: Update the docs.**
  - **Audit doc:**
    - §2: rules, and "names" no longer "not done";
    - §3: new figures;
    - §5: what the rules now match, and what still needs a pharmacist;
    - §6: add Tromethamol, Boraglinaceae and the two ATC errors;
    - §7: the Isosorbide identity.
  - **CLAUDE.md:**
    - Stack counts;
    - `db:pndf-aliases` in Commands;
    - rewrite the PNDF gotcha. Names are now corrected and seeded through a generated, reviewed
      file. RxNorm plus ATC is the identity rule. The importer still writes no names.
  - **`db/README.md` and `data/README.md`:** the new file and command.
  - **Report appendix:** the matching rules and the figures.
- [ ] **Step 5: Run the other suites,** since nothing in them changed but the checks are cheap:
  `npm test` in `medguard-mcp`, `pytest -q` in `medguard-agent`, and `npm run test`,
  `npm run lint` and `npm run build` in `medguard`. Expected: all green, the same counts as on
  2026-10-21 (MCP 42, agent 14, SPA 156).
