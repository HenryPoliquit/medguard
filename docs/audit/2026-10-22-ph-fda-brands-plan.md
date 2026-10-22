# Philippine Brands from the FDA Register: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development
> (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use
> checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every current Philippine drug registration whose brand and ingredients can be matched
becomes a MedGuard product (country `PH`, source `phfda`), with the FDA's supply classes, and
Compare opens on the Philippines.

**Architecture:**
- **Harvest once, outside the rebuild.**
  - `db/phfda-harvest.js` searches the FDA Verification Portal's feed for every name MedGuard
    knows, slowly and resumably.
  - It writes `db/data/phfda-products.json` only when every search has answered.
  - That committed file is the input. Nothing calls the portal at runtime or in `db:rebuild`.
- **Import offline, inside the rebuild.**
  - `db/import-phfda.js` runs after the Singapore import.
  - Pure rules in `db/phfda-normalise.js` decide what is kept, and how brands and ingredients
    read.
  - Ingredients match through one matcher shared with Singapore.
  - Products go through `syncProducts`, and supply classes into `drug_legal_status`, in one
    transaction.
- **Compare** lists the Philippines first and by default. It says "registered" for the two
  registers, and labels supply in each country's own words.
- **Tools stay short.** The REST drug profile caps its pooled brand list, so the MCP's
  `getDrugInfo` answer stays small.

**Tech Stack:**
- API: Node 24, Fastify 5, node-postgres, node:test, Postgres 17.
- MCP: `@modelcontextprotocol/sdk` + zod.
- SPA: Vue 3, Vitest.

**Spec:** `docs/audit/2026-10-22-ph-fda-brands-spec.md`, approved by the owner on 2026-10-22.
- §5 holds the owner's decisions, and §6 my calls.
- Where this plan departs from §6, "Measured since the spec" gives the reason.

## Before you start

- **Branch.** Work on `feature/ph-fda-brands`, which holds the spec (`1ff05ff`).
  - First, commit this plan there: `git add docs/audit/2026-10-22-ph-fda-brands-plan.md`,
    subject "Plan: Philippine brands from the FDA register".
  - Never `git pull` or push: the remote still has the pre-rewrite history.
- **Effort.** The owner asked for high effort: run the session at `/effort high`, and give any
  subagent `effort: "high"`.
- **The first harvest is already approved.** Approving the design approved it (spec §6.2), so
  Task 3 runs it without asking. Later harvests are the owner's call.
- **Roll out only on the owner's word** (Task 12).
- **Scratch files** go in your session's scratchpad. The planning session's scratchpad,
  `C:\Users\PERSONAL\AppData\Local\Temp\claude\D--Other-Projects-Pharmacy\6b96515d-7f9b-4f0d-9966-d4afa7c04f72\scratchpad\`,
  holds:
  - the probe responses (`fda-probe\`);
  - the last rollout's guarded scripts: `rollout-db.ps1`, `cloudsql-env.ps1`, `run-sql.mjs`,
    `is-cloudsql.sql`, `snapshot-products.sql`;
  - `scripts\test-brands-today.mjs`.

  If they are gone, memory `cloud-sql-operations.md` describes the guarded pattern.

## Measured since the spec

From seven probe requests on 2026-10-22, and read-only queries on local `medguard`.

**The portal and its data:**
1. **Rate.** The portal sends `x-ratelimit-limit: 15`, and one request every 3 s would be 20 a
   minute. So the harvest goes one request every 5 s, and waits a minute when
   `x-ratelimit-remaining` reaches 1. It honours `Retry-After`. That is about 3½ hours.
2. **No result cap.** "paracetamol" returned 1,307 drug rows (2 MB) in one answer. They hold
   1,298 registration numbers: 8 repeat within the answer, 2 of them identically.
3. **The register's text** (Task 2's tests carry the examples):
   - generic names separate ingredients with "/" as well as "+", and sometimes with nothing;
   - the three classes come in 11 spellings;
   - placeholder brands in those 1,307 rows: "None" 91, blank 27, "Unbranded" 23, and `null`;
   - veterinary rows have registration numbers starting VR- or VRP-, or "(Vet.)", "(Vet)" or
     "[Vet.]" in the generic name or the application type;
   - any field may carry trailing spaces or embedded newlines.

**MedGuard's side:**
4. **2,213 search terms**, not 2,403: dropping a bracketed variant suffix ("Acyclovir (topical)" →
   "acyclovir") repeats an existing name.
5. **417 Philippine single-ingredient paracetamol brands.** Compare's longest list today is 52
   (Singapore, acetaminophen).
6. **MCP `getDrugInfo` prints every pooled brand**, twice: in `content` and in
   `structuredContent`.
7. **The test brands' ingredients all match today**, through existing aliases:
   - paracetamol → Acetaminophen, chlorphenamine → Chlorpheniramine, phenylephrine →
     Phenylephrine, ibuprofen → Ibuprofen;
   - carbocisteine, zinc, guaifenesin and thiamine do not match;
   - DDInter has Scopolamine but no butylscopolamine (hyoscine butylbromide), and zinc only as
     its salts.
8. **The deployed API survives Philippine rows.** Fastify serialises a status outside the
   schema's enum without complaint.

## Global Constraints

- **Legal basis and credit** (spec §5.1):
  - no copyright subsists in a Philippine government work (RA 8293 §176.1), and approval is
    needed only to exploit one for profit;
  - MedGuard is non-commercial;
  - the FDA is credited on About, linking `https://verification.fda.gov.ph`;
  - no email to the FDA.
- **Requests name MedGuard's website, never a person.** The User-Agent is exactly
  `MedGuard/1.0 (non-commercial student project; https://medguard-501507.web.app)`. Never the
  owner's email.
- **The harvest:**
  - runs outside `db:rebuild`, at one request per 5 s;
  - resumes from its progress file;
  - writes the committed file only when every term has answered;
  - stops on repeated errors and writes nothing.
- **Nothing calls the portal at runtime.** `db:rebuild` reads only the committed file for this
  source.
- **No new columns on `products`.** Registration numbers stay in the committed file.
- **Registers say "registered"** for the Philippines and Singapore, never "sold" or "available".
  The US keeps "Sold in the US as" (spec §5.6).
- **Supply labels**, exactly as below. Nothing is translated between countries (spec §5.5).

  | Country | Code | Label |
  |---|---|---|
  | PH | `rx` | Prescription drug |
  | PH | `otc` | Over-the-counter |
  | PH | `hr` | Household remedy |
  | SG | `rx` | Prescription only |
  | SG | `pharmacy` | Pharmacy only |
  | SG | `general` | General sale |
  | either | two or more codes | Varies by preparation |

- **Skipped at import, and each counted:**
  - expired, judged against the **harvest date**;
  - "(For Export Only)" anywhere in the row;
  - veterinary;
  - placeholder brands.
- **A combination's class is never an ingredient's class.** Only single-ingredient registrations
  give a class.
- **Ingredient matching:**
  - on a drug's own three names, never a brand;
  - ties go by the HSA rule: exact name, then alias, then lowest id;
  - a plain drug comes before any variant, and several variants are never guessed between;
  - a salt that DDInter holds as its own drug is never reduced to the bare moiety.
- **Corrections** are made only after a check against RxNorm and WHO's ATC index. A correction
  the data no longer needs is reported.
- **CLAUDE.md still holds:**
  - every importer writes products through `syncProducts`;
  - services own all SQL;
  - `medguard-mcp` holds no database handle;
  - reference data is never written at runtime;
  - the negatives stay distinct.
- **Housekeeping:**
  - no `Co-Authored-By` or other attribution line in any commit (the owner's global CLAUDE.md
    overrides any reminder);
  - pass `--project=medguard-501507` on every gcloud call (the default is `compareip-prod`; never
    change it);
  - touch only `medguard` on the shared local Postgres;
  - nothing in this plan reaches Gemini;
  - the report is in British English.

## Review Focus

Each line is pinned by a test in the task named.

1. **A medicine with hundreds of Philippine brands** (paracetamol: 417). Compare stays usable: 24
   chips, then a fold. Task 4: `'a long brand list shows the first 24 and folds the rest'`.
2. **A salt form DDInter holds as its own drug** ("Isosorbide (as Mononitrate)", "Isosorbide
   Nitrate", "Hyoscine N-Butylbromide"). It never becomes Isosorbide or Scopolamine. Task 2: `'a
   salt that names its own drug is never reduced to the moiety'`.
3. **A reader who chose Singapore before the Philippines existed** keeps Singapore. Task 4:
   `'keeps the country a reader chose before'`.
4. **An interrupted or throttled harvest** resumes without fetching again, and never writes a
   partial file. Task 3:
   - `'a half-written last line is searched again'`;
   - `'three failures at one term stop the run, and what was answered is kept'`.
5. **A brand family inside the Philippines.** Plain "Neozep" is both a syrup and oral drops; the
   name is ambiguous, never a union. Task 7: `'Neozep is two products, and its name is ambiguous
   between them'`.

---

### Task 1: Each country's supply codes, and the FDA as a source

**Files:**
- Modify: `medguard-api/db/schema.sql` (the `drug_legal_status` block)
- Modify: `medguard-api/src/routes/public.js` (`legalStatuses`)
- Regenerate: `medguard-api/openapi.json`
- Test: `medguard-api/test/integration.test.js`

**Interfaces:**
- Produces: `drug_legal_status` accepts `PH` with `rx | otc | hr`, and `SG` with
  `rx | pharmacy | general`. Nothing else is accepted.
- The constraint keeps its name, `drug_legal_status_chk`.

- [ ] **Step 1: Write the failing tests.**
  - New: `"each country's supply codes are its own"`. Insert one row per case for Acetaminophen,
    as the admin login (`source 'test'`, `ON CONFLICT DO NOTHING`), rolling back after each:

    | Country and code | Expected |
    |---|---|
    | `PH otc`, `PH hr`, `PH rx` | accepted |
    | `PH pharmacy`, `PH general`, `SG otc`, `SG hr`, `US rx` | refused, `err.code === '23514'` |

  - Extend `"every product's country matches its source"` with
    `OR (source = 'phfda' AND country_code <> 'PH')`.
- [ ] **Step 2:** Run `cd medguard-api; node --test test/integration.test.js`. Expected: FAIL on
  `PH otc`.
- [ ] **Step 3: Widen the CHECK in `db/schema.sql`.**
  - The definition is `(country_code = 'SG' AND status IN ('rx','pharmacy','general')) OR
    (country_code = 'PH' AND status IN ('rx','otc','hr'))`.
  - In the `CREATE TABLE`, the column comment reads `SG: rx | pharmacy | general (HSA); PH: rx |
    otc | hr (FDA)`.
  - Below the table, for databases made earlier: `DROP CONSTRAINT IF EXISTS
    drug_legal_status_chk`, then `ADD CONSTRAINT` with the same definition. This re-runs safely
    and loses no row.
  - Comment: each country's codes are its own, and nothing is translated between them (spec
    §5.5).
- [ ] **Step 4:** Run `npm run db:schema`, then the integration file. Expected: PASS.
- [ ] **Step 5: Document the codes in `src/routes/public.js`.**
  - `legalStatuses.items.enum` becomes `['rx', 'pharmacy', 'general', 'otc', 'hr']`.
  - Add to its description: "Each country's codes are its own: Singapore (HSA) rx, pharmacy,
    general; the Philippines (FDA) rx, otc, hr."
  - Run `npm run openapi`, then `npm test`. Expected: all pass.
- [ ] **Step 6:** Commit "Give each country its own supply codes, and the Philippines the FDA's
  three".

### Task 2: Reading the FDA register

**Files:**
- Create: `medguard-api/db/phfda-normalise.js`
- Test: `medguard-api/test/phfda-normalise.test.js`

**Interfaces.** Everything here is pure, with no I/O.

*Shapes and file* (the tests carry the examples):
- `PHFDA_FILE = 'phfda-products.json'`.
- `isoDate(text) -> string|null`: the register's "6 August 2027" as ISO; anything else `null`.
- `projectRow(raw) -> Row`. A Row is `{ reg, brand, generic, form, classification, issued,
  expires, app }`, from `registration_number`, `brand_name`, `generic_name`,
  `dosage_strength_form`, `classification`, `issuance_date`, `expiry_date` and `app_type`.
  Strings are whitespace-collapsed, and the dates go through `isoDate`.
- `mergeRegistrations(rows) -> Row[]`: one row per `reg`, sorted by `reg` in code-point order. A
  repeated `reg` keeps the latest `issued`, then the latest `expires`, then the first by
  `JSON.stringify` in code-point order.
- `searchTerms(drugs: {drug_name, generic_name, alt_names}[]) -> string[]`: every name with its
  brackets removed, lowercased, of 3 characters or more, deduplicated and sorted.

*Kept or skipped:*
- `skipReason(row, harvested) -> null | 'export only' | 'veterinary' | 'no expiry date' |
  'expired'`. The first reason that applies wins, in this order:
  - **export only:** `/for export only/i` in `reg`, `generic` or `brand`;
  - **veterinary:** `reg` matches `/^VRP?-/i`, or `/[(\[]\s*vet\.?\s*[)\]]/i` matches `generic`,
    `app` or `brand`;
  - **no expiry date:** `expires` is missing;
  - **expired:** `expires < harvested`, compared as ISO strings. The clock is never read.

*Brands:*
- `brandOf(row) -> string|null`:
  - collapse whitespace;
  - remove any bracket, round or square, that contains "flavor", "flavour" or "flavored";
  - apply `titleCaseBrand`;
  - return `null` for a blank, "None" or "Unbranded", in any case.

*Ingredients:*
- `saltStems(drugNames: string[]) -> (name) => boolean`. True when another DDInter drug is named
  `${name} <salt>`, but not `${name} (`. This is `saltForms` from `matcher()` in
  `db/pndf-normalise.js`.
- `ingredientsOf(row, { corrections = CORRECTIONS, isSaltStem = () => false } = {}) -> string[]`
  gives one key per part, deduplicated. For each part:
  1. Split `generic` on `/\s*[+/]\s*/`, dropping empties.
  2. Fix the register's typing of salts: `\bhc[i1]\b` → `HCl`, and `\bhbr\b` → `hydrobromide`.
  3. `bare` = `normaliseIngredient(part)` from `db/hsa-normalise.js`, unchanged.
  4. `salted` = the part lowercased, with:
     - `(as X)` turned into ` X`;
     - every other bracket removed;
     - `[^a-z0-9 -]` turned into spaces;
     - whitespace collapsed.
  5. The key is `salted` when `bare !== salted && isSaltStem(bare)`, and `bare` otherwise.
  6. `corrections[key]` replaces the key. A value containing `' + '` gives several keys.

*Classes:*
- `supplyStatus(classification) -> 'rx'|'otc'|'hr'|null`.
  - Lowercase it and collapse its whitespace.
  - Test three patterns: rx `/\bprescription\b|\brx\b/`, otc `/over-the-counter|\botc\b/`, hr
    `/household remedy|\bhr\b/`.
  - Exactly one must match; otherwise return `null`.

*Rows to candidates:*
- `productCandidates(rows, harvested, opts) -> { candidates: {brand, ingredients}[], counts }`.
  A row is counted under the first that applies:
  - its `skipReason`;
  - `'no brand'`;
  - `'no usable ingredient'`: no key, or an empty one.

  Every other row is a candidate, counted as `single` or `combination`. `counts.rows` counts
  every row. `opts` goes to `ingredientsOf`.
- `supplyStatuses(rows, harvested, opts) -> { statuses: Map<key, Set<code>>, unknown:
  Map<spelling, number> }`.
  - It reads only rows that have no `skipReason` and exactly one key.
  - Unbranded rows count too: an unbranded generic still has a class.
  - An unmapped spelling goes in `unknown`, and is never guessed.

*Corrections:*
- `CORRECTIONS = {}`, filled in Task 8.
- `staleCorrections(rows, { corrections = CORRECTIONS, isSaltStem } = {}) -> string[]`: the
  correction keys no row produces any more. Keys are derived as `ingredientsOf` derives them, with
  the same `isSaltStem` and before corrections apply. Otherwise a correction for a salted key
  would read as stale.

- [ ] **Step 1: Write the failing tests**, with these names and these exact values.
  - `'dates read as the register writes them'`:
    - `isoDate('06 August 2027')` and `isoDate('6 August 2027')` both give `'2027-08-06'`;
    - `isoDate('2027-08-06')` and `isoDate('')` give `null`.
  - `'a raw row is projected clean'`. This raw row:

    ```js
    { registration_number: 'DRP-15620', brand_name: 'Biogesic IV \n', generic_name: 'Paracetamol \n',
      dosage_strength_form: '10 mg/mL Solution for IV Infusion \n', classification: 'Prescription Drug (Rx)',
      issuance_date: '14 August 2024', expiry_date: '14 August 2029', app_type: 'Initial',
      packaging: 'x', importer: null }
    ```

    projects to this, deep-equal:

    ```js
    { reg: 'DRP-15620', brand: 'Biogesic IV', generic: 'Paracetamol', form: '10 mg/mL Solution for IV Infusion',
      classification: 'Prescription Drug (Rx)', issued: '2024-08-14', expires: '2029-08-14', app: 'Initial' }
    ```

    With `brand_name: null`, `brand` is `''`.
  - `'a registration seen twice is kept once, at its latest issue'`: `DR-1` issued `2023-01-05`
    and `2025-10-26` gives one row, the later.
  - `'search terms are every name once, variants folded into their drug'`. From these three
    drugs:
    - `Acyclovir (topical)`, generic `acyclovir`;
    - `Acetaminophen`, generic `acetaminophen`, alias `Paracetamol`;
    - `Zn`, no generic.

    The terms are `['acetaminophen', 'acyclovir', 'paracetamol']`.
  - `'only a current, domestic, human registration is kept'`, with `harvested '2026-10-22'`:

    | Row | Reason |
    |---|---|
    | `reg` `DR-XY24987 (For Export Only)` | `'export only'` |
    | `generic` `Carbocisteine (For Export Only)` | `'export only'` |
    | `reg` `VRP-061` | `'veterinary'` |
    | `reg` `VR-4040` | `'veterinary'` |
    | `generic` `Paracetamol + Bromhexine hydrochloride (Vet)` | `'veterinary'` |
    | `app` `Initial [Vet.]` | `'veterinary'` |
    | `expires` `null` | `'no expiry date'` |
    | `expires` `2026-10-21` | `'expired'` |
    | `expires` `2026-10-22` | `null` |

  - `'expiry is judged against the harvest date, never the clock'`: `expires '2020-01-02'` with
    `harvested '2020-01-01'` gives `null`.
  - `'a bracketed flavour leaves the brand, and other brackets stay'`:

    | Brand | `brandOf` |
    |---|---|
    | Biogesic (Strawberry Flavor) | Biogesic |
    | Tempra Forte (Orange Flavor) | Tempra Forte |
    | No-Drowse Decolgen (Reformulated) | unchanged |
    | Neozep Z+ Forte | unchanged |
    | Biogesic 325 | unchanged |
    | BIOGESIC | Biogesic |

  - `'a placeholder is not a brand'`: `'Unbranded'`, `'None'`, `'none'`, `''` and `null` all give
    `null`.
  - `'a combination splits on "+" or "/", however it is spaced'`:

    | Generic | Keys |
    |---|---|
    | Phenylephrine Hydrochloride + Chlorphenamine Maleate+ Paracetamol | phenylephrine, chlorphenamine, paracetamol |
    | Ibuprofen/Paracetamol | ibuprofen, paracetamol |
    | Paracetamol/ Vitamin B1/ Vitamin B6/ Vitamin B12 | paracetamol, vitamin b1, vitamin b6, vitamin b12 |

  - `"salts, and the register's typings of them, are stripped"`:

    | Generic | Key |
    |---|---|
    | Phenylephrine HCl, Phenylephrine HCI, Phenylephrine HC1 | phenylephrine |
    | Dextromethorphan HBr | dextromethorphan |
    | Salbutamol (as sulfate) | salbutamol |
    | Warfarin Sodium (as Clathrate) | warfarin |
    | Paracetamol (Alcohol Free) | paracetamol |

  - `'a salt that names its own drug is never reduced to the moiety'`, with
    `isSaltStem = (n) => n === 'isosorbide'`:

    | Generic | Key |
    |---|---|
    | Isosorbide (as Mononitrate) | isosorbide mononitrate |
    | Isosorbide Nitrate | isosorbide nitrate |
    | Isosorbide Mononitrate | isosorbide mononitrate |
    | Hyoscine N-Butylbromide (default `isSaltStem` too) | hyoscine n-butylbromide |

  - `'a correction replaces a spelling, and can restore a missing "+"'`. With corrections
    `{ dextromethophan: 'dextromethorphan', 'phenylephrine hydrochloride chlorphenamine':
    'phenylephrine + chlorphenamine' }`:
    - "Paracetamol +Dextromethophan Hydrobromide" gives `['paracetamol', 'dextromethorphan']`;
    - "Paracetamol + Phenylephrine Hydrochloride Chlorphenamine Maleate" gives
      `['paracetamol', 'phenylephrine', 'chlorphenamine']`.
  - `'a stale correction is reported'`:
    `staleCorrections([{ generic: 'Paracetamol' }], { corrections: { dextromethophan:
    'dextromethorphan' } })` gives `['dextromethophan']`.
  - `'every spelling of the three classes reads as one code'`:
    - each of these 11 spellings maps to its code: "Prescription Drug (Rx)", "Prescription Drug
      (RX)", "Prescription (Rx) Drug", "Over-the-Counter (OTC) Drug", "Over-The-Counter (OTC)
      Drug", "Over-the-Counter Drug (OTC)", "Over-the-Counter (OTC)", "Over-the-counter (OTC)",
      "Over-the-Counter (OTC) Drug " (trailing space), "Household Remedy (HR)", "Household Remedy
      (HR) \n";
    - "Prescription Drug (Rx) / OTC" and `''` give `null`.
  - `'a product candidate is every kept row with a brand, combinations included'`. Five rows go
    in:

    | Row | Outcome |
    |---|---|
    | Biogesic, OTC | candidate |
    | Neozep, three ingredients | candidate |
    | Unbranded warfarin | counted `'no brand'` |
    | an export-only registration | counted `'export only'` |
    | expired before the harvest date | counted `'expired'` |

  - `'supply classes come from single-ingredient registrations only, branded or not'`:

    | Row | Result |
    |---|---|
    | Biogesic, OTC | `paracetamol` {otc} |
    | Unbranded warfarin, Rx | `warfarin` {rx} |
    | Neozep, OTC | nothing |
    | export-only, Rx | nothing |
    | classification "Dangerous Drug" | counted in `unknown` |

- [ ] **Step 2:** Run `node --test test/phfda-normalise.test.js`. Expected: FAIL, because the module
  is missing.
- [ ] **Step 3: Implement it.**
  - The header follows `db/hsa-normalise.js`: it is pure, and every rule came from the register,
    as measured in this plan's "Measured since the spec".
  - It imports `normaliseIngredient` from `./hsa-normalise.js` and `titleCaseBrand` from
    `./brand-case.js`. It changes neither file.
- [ ] **Step 4:** Run the file, then `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit "Read the FDA register: what is kept, and how brands, ingredients and
  classes read".

### Task 3: The harvest

**Files:**
- Create: `medguard-api/db/phfda-harvest.js`, `medguard-api/test/phfda-harvest.test.js`
- Modify: `medguard-api/package.json` (`"db:phfda-harvest": "node db/phfda-harvest.js"`)
- Modify: `/.gitignore` (`medguard-api/db/data/phfda-harvest.progress.jsonl`)

**Interfaces:**
- Consumes: `projectRow`, `mergeRegistrations`, `searchTerms` and `PHFDA_FILE` (Task 2).
- Produces:
  - `PACE_MS = 5000`.
  - `harvest({ terms, search, progressFile, wait = sleep, log = console.log }) -> Promise<{ rows:
    Row[], refused: string[] }>`.
  - `search(term) -> Promise<{ status, retryAfter: number|null, remaining: number|null, rows:
    object[]|null }>`.
  - `db/data/phfda-products.json`, one registration per line so its diff reads by row:

    ```text
    {
     "source": "Food and Drug Administration, Republic of the Philippines: Verification Portal search feed, drug (cdrr) results",
     "portal": "https://verification.fda.gov.ph",
     "harvested": "2026-10-23",
     "terms": 2213,
     "refused": [],
     "rows": [
    {"reg":"DR-153","brand":"Biogesic",...},
    ...
    ]
    }
    ```

**Behaviour, which the tests pin:**
- **Progress is a JSON Lines file**, one line per answered term: `{"term","status","rows"}`, with
  the rows already projected.
  - At start, the file is read. A last line that does not parse is dropped, and its term is
    searched again.
  - Terms already in the file are skipped.
- **Pacing.** Every request but the first waits first, sized by the previous answer:
  - `PACE_MS`;
  - or 60 000 ms, if that answer's `remaining` was 1 or less.
- **Answers:**

  | Answer | Then |
  |---|---|
  | 200 with a `rows` array | append its line |
  | 200 with no `rows` array | throw "the feed changed shape" |
  | 400 or 422 | append the line with `rows: []`, record the term in `refused`, go on |
  | 429 | wait `retryAfter` × 1000 ms (60 000 if absent), then retry |
  | any other status, or a thrown error | wait 30 000 ms × the attempt number, then retry |

- **Three failed attempts at one term**, 429s included, throw an error naming the term. The
  progress file keeps every term answered so far.
- **On success**, it resolves with the merged rows of every line, and the refused terms.
- **`main()`** runs only when the file is executed directly, using the entry guard in
  `db/import-ddinter.js` (lines 129–130). It:
  1. reads the terms from local `medguard` (`SELECT drug_name, generic_name, alt_names FROM
     medguard.drugs`, admin pool);
  2. searches each with `fetch('https://verification.fda.gov.ph/api/search?q=' +
     encodeURIComponent(term))`;
     - sending the Global Constraints User-Agent and `Accept: application/json`;
     - reading `retry-after`, `x-ratelimit-remaining` and `body.cdrr`;
  3. logs every 50 terms: done/total, rows so far, time elapsed;
  4. after `harvest()` resolves, writes the file (tmp then rename), with `harvested` set to the
     UTC date it finished;
  5. deletes the progress file;
  6. prints a summary:
     - terms, refused, rows and distinct brands;
     - the 10 terms with the most rows (a round number like 1,000 would suggest a cap);
     - rows with no readable expiry;
     - each classification spelling, with its count.

  On a failure it exits 1 and writes nothing. Its header says how to resume (run it again), and
  how to start over (delete the progress file).

- [ ] **Step 1: Write the failing tests.** Use a fake `search`, and a `wait` that records `ms` and
  resolves at once. Put progress files in `os.tmpdir()`.
  - `'a term already answered is not searched again'`: progress holds `warfarin`, and the terms
    are `['warfarin', 'neozep']`. Only `neozep` is searched, and the result holds both terms' rows.
  - `'a half-written last line is searched again'`: the progress file ends in `{"term":"neoz`.
    `neozep` is searched.
  - `'searches are spaced at least PACE_MS apart, and a minute when the budget is nearly spent'`:
    three terms, answering with `remaining` 14, then 1. The waits are `[5000, 60000]`.
  - `'a 429 waits as long as Retry-After asks, then retries the same term'`: a 429 with
    `retryAfter: 42`, then a 200. One wait is 42 000 ms, and the term was searched twice.
  - `'a refused term is recorded and the run goes on'`: a 422 for `'abc'`. `refused` is
    `['abc']`, and the next term is still searched.
  - `'three failures at one term stop the run, and what was answered is kept'`: `a` answers 200,
    then `b` answers 500 three times. The call rejects with a message containing `b`, and the
    progress file holds exactly one line, `a`'s.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement it. Add the npm script and the `.gitignore` line.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit "Harvest the FDA register: slow, resumable, all or nothing".
- [ ] **Step 6: Start the harvest in the background.**
  - Run `cd medguard-api; npm run db:phfda-harvest` with `run_in_background`, sending its output
    to `phfda-harvest.log` in your scratchpad.
  - It takes about 3½ hours. Do Tasks 4–6 meanwhile.
  - If it stops, read the log and run the same command again: it resumes.
  - If it stops twice for the same reason, stop and tell the owner. The portal may be refusing.

### Task 4: Compare opens on the Philippines, and speaks of registration

**Files:**
- Modify: `medguard/src/config/site.js`, `medguard/src/composables/usePublicDrugProfile.js`,
  `medguard/src/views/CompareView.vue`
- Test: `medguard/src/composables/usePublicDrugProfile.test.js`,
  `medguard/src/views/CompareView.test.js`

**Interfaces:**
- **Markets:** `MARKETS = [{ code: 'PH', label: 'Philippines' }, { code: 'SG', label: 'Singapore'
  }, { code: 'US', label: 'United States' }]`, and `DEFAULT_MARKET = 'PH'`.
  - Rewrite the comments around them: the Philippines is now imported, and only the UK is
    researched but not built.
- **`supplyLabel(country, statuses) -> string|null`** replaces `supplyLabel(statuses)`.
  - Labels come from the Global Constraints table.
  - A code that is not that country's own gives `null`.
- **`brandHeading(country) -> string`** builds the heading from `{ PH: 'Registered in', SG:
  'Registered in', US: 'Sold in' }`, the country name and "as". An unknown country reads
  "Registered in".
- **`BRAND_PREVIEW = 24`**, in `CompareView.vue`.
  - The first 24 chips show.
  - The rest sit in a native `<details class="brand-more">` with a `<summary>`.
  - Style it with existing tokens only.
- **Exact copy:**

  | Where | Text |
  |---|---|
  | Market select's label | Show brands from |
  | A country's heading | `brandHeading(m.country)` |
  | Heading when "All countries" finds nothing | Brands in any country we cover |
  | Empty, for one country | No brands recorded in {countryName} for this medicine. |
  | Empty, for all countries | No brands recorded for this medicine. |
  | Fold summary | All {n} brands |

  The empty line changes because today's wording would read "No the Philippines brands".

- [ ] **Step 1: Write the failing tests.**
  - In `usePublicDrugProfile.test.js`:
    - `"names a single recorded status in its own country's words"`: the six country, code and
      label rows of the Global Constraints table.
    - `"never reads one country's class in another's words"`: `('PH', ['general'])`,
      `('SG', ['otc'])` and `('US', ['rx'])` all give `null`.
    - Update `'says it varies…'`: `('PH', ['otc', 'rx'])` and `('SG', ['general', 'rx'])` both
      give "Varies by preparation".
    - Update `'returns null when nothing was recorded…'` to pass a country.
    - `"heads a register's brands as registered, and the US list as sold"`: the three headings.
    - Rename `'reads as prose in "Sold in X as"'` to `'reads as prose inside a heading'`.
  - In `CompareView.test.js`, with `beforeEach(() => localStorage.clear())`:
    - `'opens on the Philippines for a first-time reader'`: the value of `#market-select` is
      `'PH'`.
    - `'keeps the country a reader chose before'`: with `medguard.market` set to `'SG'` before
      mounting, the value is `'SG'`.
    - `"heads Philippine brands as registered, with the FDA's class"`: with markets
      `[{ country: 'PH', brands: ['Biogesic'], legalStatuses: ['otc'] }]`, the text contains
      "Registered in the Philippines as" and "Over-the-counter", and not "Sold in".
    - `'says registered for Singapore too, and sold for the US'`: set the select to SG, then to
      US.
    - `'names the country in plain English when it has no brands'`: with SG-only markets and PH
      selected, the page says "No brands recorded in the Philippines for this medicine."
    - `'a long brand list shows the first 24 and folds the rest'`: with 30 PH brands:
      - 24 chips sit outside `details.brand-more`;
      - its `summary` reads "All 30 brands";
      - 6 chips sit inside.
- [ ] **Step 2:** Run `cd medguard; npx vitest run`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement it.
- [ ] **Step 4:** Run `npx vitest run`, `npm run lint` and `npm run build`. Expected: all pass.
- [ ] **Step 5:** Commit "Compare opens on the Philippines, and says registered where the source is
  a register".

### Task 5: One ingredient matcher for every register

**Files:**
- Modify: `medguard-api/db/products.js`, `medguard-api/db/import-hsa.js`
- Test: `medguard-api/test/products.test.js`

**Interfaces.** Produces:
- `ingredientMatches(db, names: string[]) -> Promise<Map<string, {id: number, name: string}[]>>`:
  - the names come in lowercased;
  - the SQL is `import-hsa.js`'s three-column query, moved unchanged, with `d.drug_name` added to
    the select;
  - each list is in its order: the drug of exactly that name, then an alias match, then the lowest
    id;
  - a name with no match is absent from the map.
- `pickDrug(candidates) -> number|null`. This is `chooseDrug`'s rule over the HSA order:
  - the first candidate whose name has no `(`;
  - failing that, a lone variant;
  - otherwise `null`.

- [ ] **Step 1: Write the failing tests.**
  - `'pickDrug takes a plain drug before a variant, whatever their order'`:
    `[{ id: 5, name: 'Phenylephrine (nasal)' }, { id: 9, name: 'Phenylephrine' }]` gives 9.
  - `'pickDrug keeps the order it is given among plain drugs'`:
    `[{ id: 9, name: 'Chlorpheniramine' }, { id: 3, name: 'Dexchlorpheniramine' }]` gives 9.
  - `'pickDrug takes a lone variant, and never guesses between several'`:
    - `[{ id: 4, name: 'Oxymetazoline (nasal)' }]` gives 4;
    - "Salicylic acid (sodium)" (1) and "Salicylic acid (topical)" (2) give `null`;
    - `[]` gives `null`.
- [ ] **Step 2:** Run `node --test test/products.test.js`. Expected: FAIL.
- [ ] **Step 3:** Before touching `import-hsa.js`, save `npm run db:hsa -- --dry-run` as
  `hsa-before.txt` in your scratchpad.
- [ ] **Step 4: Implement it.**
  - Add `pickDrug`.
  - Move the query into `ingredientMatches`.
  - `import-hsa.js` builds `drugFor` from each list's first id. That is its own rule, unchanged.
- [ ] **Step 5: Verify that Singapore did not move.**
  - A new `--dry-run` output is identical to `hsa-before.txt`.
  - `npm run db:hsa` prints `SG products: inserted 0, unchanged 2500, removed 0, kept for shelves
    0`.
  - `npm test` passes.
- [ ] **Step 6:** Commit "One ingredient matcher for every register".

Singapore still takes the lowest id among several variants: nine SG products sit on "Salicylic
acid (sodium)". Changing that would change Singapore's products, so it is a follow-up, not part
of this plan.

### Task 6: A drug's brand list stays short for the tools

**Files:**
- Modify: `medguard-api/src/services/drugs.js` (`getDrug`), `medguard-api/src/routes/drugs.js`
  (schema), `medguard-mcp/src/server.js` (`getDrugInfo`)
- Regenerate: `medguard-api/openapi.json`
- Test: `medguard-api/test/integration.test.js`, `medguard-mcp/test/server.test.js`

**Interfaces:**
- **`GET /api/drugs/:name`, for a drug:**
  - `brand_names` holds the first `BRAND_LIMIT = 20`, in today's order;
  - `brand_count` holds the total.
- **The public profile is unchanged**, since Compare needs every brand.
- **Before changing anything**, confirm the website reads `brand_names` nowhere:
  `grep -rn brand_names medguard/src`.
- **Comment at the cap:** every consumer of this endpoint is a tool whose output a model pays
  for, in both `content` and `structuredContent`. Philippine paracetamol alone has 417 brands.
- **`getDrugInfo` text:**
  - when `brand_count` is more than the names shown: `brands: A, B (2 of 503; searchDrugs finds
    any one)`;
  - otherwise, or when `brand_count` is absent (an older API): as today.

- [ ] **Step 1: Write the failing tests.**
  - API: `'a drug profile names at most 20 brands, and says how many there are'`.
    `drugs.getDrug(pg, 'Acetaminophen')` gives `brand_names.length === 20` and
    `brand_count > 20` (Singapore alone has 52).
  - MCP: `'getDrugInfo says when it shows only some of the brands'`. The fake API returns
    `{ kind: 'drug', drug_name: 'Acetaminophen', generic_name: 'acetaminophen', brand_names:
    ['Biogesic', 'Tylenol'], brand_count: 503, classes: [] }`.
    - The text contains `brands: Biogesic, Tylenol (2 of 503; searchDrugs finds any one)`.
    - With `brand_count: 2`, it contains `brands: Biogesic, Tylenol;` and no "of".
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3: Implement it.**
  - In `getDrug`, slice the list after `drugProfile` returns.
  - In the route schema, add `brand_count: { type: 'integer' }`, and describe `brand_names`.
  - Run `npm run openapi`.
- [ ] **Step 4:** Run `npm test` in `medguard-api` and in `medguard-mcp`. Expected: PASS.
- [ ] **Step 5:** Commit "Cap a drug's pooled brands at 20, and say how many there are".

### Task 7: The Philippine import

**Files:**
- Create: `medguard-api/db/import-phfda.js`
- Modify: `medguard-api/db/rebuild.js`, and `medguard-api/package.json`
  (`"db:phfda": "node db/import-phfda.js"`)
- Data: `medguard-api/db/data/phfda-products.json` (from Task 3), and the `phfda` section of
  `ingredients-not-in-ddinter.json`
- Test: `medguard-api/test/integration.test.js`

**Interfaces:**
- Consumes:
  - everything Task 2 produces;
  - `ingredientMatches` and `pickDrug` (Task 5);
  - `partitionProducts`, `syncProducts` and `writeMissingIngredients`.
- Produces:
  - products `(PH, phfda)`;
  - `drug_legal_status` rows `(PH, rx|otc|hr, 'phfda')`;
  - the `phfda` section of the held-back list;
  - the command `node db/import-phfda.js [--dry-run]`.

- [ ] **Step 1: When the harvest has finished, review it.** Read its summary, and check:
  - the refused terms are few, and each is explainable;
  - no term's row count is a suspiciously round number;
  - almost no rows lack a readable expiry;
  - every classification spelling maps through `supplyStatus`. If one does not, give it a
    pattern and a test in Task 2's files first.
  - spot-check that Neozep's 11 registrations and Solmux's 14 are there.

  Then commit the data file on its own: "The FDA register, harvested <date>: <rows> registrations
  from <terms> searches".
- [ ] **Step 2: Write the failing integration tests**, in a Philippine section after the
  Singapore tests. `phProducts(brand)` is `usProducts` with `country_code = 'PH'`.
  - `'Philippine products come from the FDA register, combinations included'`:
    - live `(PH, phfda)` products number more than 0, and so do combinations;
    - each product's ingredient count equals its key's length, as the Singapore test checks.
  - `"the owner's test brands are Philippine products with their DDInter ingredients"`:
    - `phProducts('Biogesic')` includes `'Acetaminophen'`;
    - for each row below, `drugs.searchDrugs(pg, query)` returns a product row with `'PH'` in
      `country_codes`, and `ingredients.join(' + ')` equal to its set:

      | Query | Set |
      |---|---|
      | Bioflu | Acetaminophen + Chlorpheniramine + Phenylephrine |
      | Alaxan | Acetaminophen + Ibuprofen |
      | Medicol | Ibuprofen |

  - `'Neozep is two products, and its name is ambiguous between them'`:
    - `phProducts('Neozep')` includes `'Acetaminophen + Chlorpheniramine + Phenylephrine'` (the
      syrup) and `'Chlorpheniramine + Phenylephrine'` (the oral drops);
    - `resolveEntries(pg, { names: ['Neozep'] })` gives no entries, and one ambiguity whose
      candidates include both sets.
  - `"Solmux's carbocisteine is held back and listed"`:
    - the list's `phfda.carbocisteine.brands` includes `'Solmux'`;
    - `phProducts('Solmux')` is `[]`.
  - `"Philippine supply classes are the FDA's three"`:
    - the distinct PH statuses are a subset of {rx, otc, hr};
    - Acetaminophen's PH statuses include `otc` (the Biogesic 500 mg tablet);
    - the distinct SG statuses are a subset of {rx, pharmacy, general}.
  - `'no placeholder is stored as a Philippine brand'`: no PH product has `lower(brand)` in
    `('', 'none', 'unbranded')`.
- [ ] **Step 3:** Run the integration file. Expected: FAIL, since no PH products exist yet.
- [ ] **Step 4: Implement `db/import-phfda.js`**, modelled on `db/import-hsa.js`.
  - **Header:**
    - the source and the portal;
    - the legal basis: RA 8293 §176.1, non-commercial, attributed on About;
    - that it is offline: it reads only the committed file;
    - its usage.
  - **Flow:**
    1. Read the file.
    2. Build `isSaltStem` with `saltStems`, over `SELECT lower(drug_name) FROM medguard.drugs`.
    3. Run `productCandidates` and `supplyStatuses`.
    4. Drop any candidate whose lowercased brand `ingredientMatches` finds, counted as `'brand
       is a drug name'`.
       - An INN is not a trade name.
       - `'every product brand resolves to its product'` must keep passing.
    5. Match every key, with `pickDrug` over `ingredientMatches`.
       - A key that has candidates but no pick is reported in `import-rxnorm-products.js`'s
         words: `"<key>, held back: DDInter holds it only as route or form variants (<names>), and
         the ingredient does not say which"`.
    6. Run `partitionProducts`.
  - **Always report:**
    - the funnel: every count from `productCandidates`, plus brand-is-a-drug-name;
    - products complete, combinations, and held back;
    - every unmatched key with its product count, most first;
    - unknown classification spellings;
    - stale corrections.
  - **`--dry-run`** stops there.
  - **Otherwise, write in one transaction:**
    1. `syncProducts(client, { countryCode: 'PH', source: 'phfda', products: complete })`;
    2. `DELETE FROM medguard.drug_legal_status WHERE country_code = 'PH' AND source = 'phfda'`;
    3. insert the status rows;
    4. `COMMIT`.

    Then call `writeMissingIngredients('phfda', missing)`, and print a tally like HSA's.
  - **`rebuild.js`:** put `'import-phfda.js'` straight after `'import-hsa.js'`, commented
    "Philippine products and supply classes, from the committed FDA harvest". The PNDF import
    reads no products, so this placement groups the product importers; it is not a dependency.
- [ ] **Step 5: Run it.**
  1. `npm run db:phfda -- --dry-run`, then read the report.
  2. `npm run db:phfda`.
  3. `npm test`.

  Expected: everything passes, including the standing invariants:
  - every product brand resolves to its product;
  - the ingredient key agrees;
  - each country matches its source.

  Biogesic's, Neozep's and Solmux's expectations come from the probe. Bioflu's, Alaxan's and
  Medicol's come from the products' known formulations, and were not probed. If one fails, read
  that brand's rows in the harvest before touching the test, and report a real difference to the
  owner.
- [ ] **Step 6:** Commit "Import Philippine products and supply classes from the FDA register".

### Task 8: Corrections, each checked

**Files:**
- Modify: `medguard-api/db/phfda-normalise.js` (`CORRECTIONS`), `medguard-api/db/import-phfda.js`
  (`--suggest`)
- Test: `medguard-api/test/phfda-normalise.test.js`, `medguard-api/test/integration.test.js`

**Interfaces:** `node db/import-phfda.js --dry-run --suggest`. For each unmatched key it prints,
through `db/rxnav.js` (`get`, `each`):
- RxNorm's exact concept: `/rxcui.json?name=<key>&search=0`, then `/rxcui/<id>/properties.json`
  for its name;
- up to three spelling suggestions from `/spellingsuggestions.json?name=<key>`, read as
  `db/pndf-aliases.js` reads them;
- the DDInter drug each would land on, through `ingredientMatches` and `pickDrug`.

It writes nothing, and never runs in `db:rebuild`.

- [ ] **Step 1:** Implement `--suggest`. Run it into `phfda-suggest.txt` in your scratchpad.
- [ ] **Step 2: Decide each candidate.** The candidates are:
  - every suggestion or exact concept that lands on a DDInter drug;
  - the 50 unmatched keys with the most products.

  **A correction goes in only when all of these hold:**
  - RxNorm's exact match for the corrected name is an ingredient, or its precise ingredient;
  - WHO's ATC/DDD index (`https://atcddd.fhi.no/atc_ddd_index/`) lists the substance under
    that name, or as its INN;
  - the dry run maps the corrected key to the drug intended, and to no other.

  **Never correct:**
  - **to a different moiety.** Hyoscine butylbromide is butylscopolamine, not Scopolamine
    (hyoscine hydrobromide). DDInter holds no butylscopolamine, so it stays held back.
  - **to a salt the register does not state.** "Zinc" is not "Zinc sulfate".
  - **a class or a mixture,** such as "Vitamin B-Complex" or "Multivitamins".

  **How each entry is written:**
  - A missing "+" is corrected with `' + '` in the value.
  - Each key is the reported key, exactly. Each value is lowercase.
  - Each entry has a one-line comment: a misspelling, a synonym, or a missing "+".
  - Keep the evidence for Task 9's table: the register's spelling, the correction, RxNorm's rxcui
    and name, the WHO ATC code, the DDInter drug, and the products affected.
- [ ] **Step 3: Write the tests.**
  - Unit: `'every correction is a final name, and differs from its key'`. For each entry, the key
    differs from the value. Each part of the value, split on `' + '`, is non-empty and passes
    `normaliseIngredient(part) === part`.
  - Integration: `'every Philippine correction lands on exactly one drug'`. For each value part,
    `pickDrug((await ingredientMatches(pool, [part])).get(part) ?? [])` is not null.
- [ ] **Step 4:** Run `npm run db:phfda`, then `npm test`. Expected: PASS, with no stale
  corrections reported.
- [ ] **Step 5:** Commit "Correct the register's misspellings, each checked against RxNorm and
  WHO".

### Task 9: Reproducible, measured, recorded

**Files:**
- Modify: `medguard-api/db/pipeline-stats.js`
- Create: `docs/audit/<YYYY-MM-DD>-ph-fda-import.md`, named for the day of the import. Model it
  on `docs/audit/2026-10-21-pndf-import.md`.

- [ ] **Step 1: Count classes in `pipeline-stats.js`.** Add the section `--- supply status
  (drug_legal_status) by country ---`: `SELECT country_code, source, status, count(*) AS drugs …
  GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`.
- [ ] **Step 2: Check that the rebuild reproduces.**
  - Copy `snapshot-products.sql` and `run-sql.mjs` from the planning scratchpad.
  - Run `npm run db:rebuild` twice, taking a fingerprint before and after the second run.
  - Expected:
    - the PH import line reads `inserted 0, unchanged N, removed 0`;
    - the `ref products` and `ref drug_legal_status` lines are identical.
  - It is offline: `import-phfda.js` makes requests only behind `--suggest`. Grep it for
    `rxnav` and `fetch`.
- [ ] **Step 3: Measure.** Every number in the record comes from these runs.
  - **The harvest:** terms, refused, rows, distinct registrations, and duration.
  - **The import:**
    - the funnel, with skips by reason, and the candidates;
    - products, combinations and brands;
    - drugs covered by PH products;
    - held back, by reason: missing, variants only, or salt kept;
    - unmatched keys: the count, and the top 20 with product counts;
    - the corrections table (Task 8);
    - supply rows by class.
  - **The test brands,** before (spec §1) and after: `test-brands-today.mjs` from the planning
    scratchpad, plus `searchDrugs` for the four brands.
  - **Coverage:** before, 1,361 of 1,939 drugs (70.2%); after, pipeline-stats' brand coverage.
  - **Brand strings newly ambiguous across countries:**

    ```sql
    SELECT lower(brand) FROM medguard.products WHERE retired_at IS NULL
     GROUP BY lower(brand)
    HAVING bool_or(source = 'phfda') AND bool_or(source <> 'phfda')
       AND count(DISTINCT ingredient_key) FILTER (WHERE source <> 'phfda') = 1
       AND count(DISTINCT ingredient_key) > 1;
    ```

  - **`getDrugInfo('Acetaminophen')`:** its text length capped, against all pooled brands.
- [ ] **Step 4: Write the record.** It covers:
  - what was harvested, and how;
  - the funnel;
  - the corrections, with their evidence;
  - what was held back;
  - the test brands;
  - coverage;
  - the departures from the spec (this plan's "Measured since the spec");
  - follow-ups:
    - Singapore's variant guess;
    - other sources for carbocisteine, guaifenesin, zinc and the rest of the held-back list;
    - the FDA email, if a reason comes up.
- [ ] **Step 5:** Commit "Record the Philippine import: funnel, corrections, coverage".

### Task 10: Credit the FDA, and the documents

**Files:**
- `medguard/src/views/AboutView.vue`, and `medguard/src/views/AboutView.test.js` (new)
- `medguard-api/db/data/README.md`, `medguard-api/db/README.md`
- `CLAUDE.md`
- `docs/audit/README.md`, and an "As built" note on the spec
- In the report repo: `docs/report/appendices/data-provenance.md`

- [ ] **Step 1: Write the failing test** `'About credits every data source'`.
  - The text names DDInter, the National Library of Medicine, the Health Sciences Authority, the
    Philippine National Drug Formulary, and the Food and Drug Administration.
  - A link's `href` is `https://verification.fda.gov.ph`.
- [ ] **Step 2: Update About**, with this exact copy. Take the month and year from the file's
  `harvested`.
  - **Formulary paragraph.** Its last sentence becomes: "The formulary names medicines, not
    brands; Philippine brands come from the FDA, below."
  - **New paragraph:**

    > Philippine brands come from the **Food and Drug Administration**’s register of drug
    > products, as published on its Verification Portal. A registration means the FDA has
    > authorised the product; it does not mean the product is on a pharmacy shelf today, so
    > MedGuard says “registered in the Philippines”, never “sold”. To confirm a registration,
    > search the [FDA Verification Portal](https://verification.fda.gov.ph).

    The link opens in a new tab, with `rel="noopener noreferrer"`.
  - **New `prose-note`:**

    > Contains information from the FDA Verification Portal, Food and Drug Administration,
    > Republic of the Philippines, retrieved {Month YYYY}. The FDA has not reviewed or endorsed
    > MedGuard.

  - **Coverage note:**

    > Coverage is reported, not assumed. RxNorm resolves a generic name for {g}% of drugs, and
    > {b}% have a brand in at least one country MedGuard covers; the rest carry their DDInter name
    > and work normally, they simply cannot be found by brand. Where a name isn’t found at all,
    > MedGuard says so rather than guessing.

    - {g} is `SELECT round(100.0 * count(generic_name) / count(*), 1) FROM medguard.drugs`.
    - {b} is pipeline-stats' brand coverage.
- [ ] **Step 3: `db/data/README.md`.** Add a row for `phfda-products.json`:
  - **What:** one row per registration, found by searching every name MedGuard knows. Each row
    holds the registration number, brand, generic name, strength and form, classification,
    issuance and expiry dates, and application type.
  - **Source:** the Food and Drug Administration, Philippines, Verification Portal search feed.
    Harvested by `db/phfda-harvest.js` (`npm run db:phfda-harvest`), outside `db:rebuild`.
  - **Terms:** "No copyright subsists in a work of the Government of the Philippines (RA 8293
    §176.1); prior approval is needed only to exploit one for profit, and MedGuard is
    non-commercial. Attributed on the About page, which links the portal."

  Update the held-back list's row with the PH count.
- [ ] **Step 4: `db/README.md`.**
  - Add the new rebuild step.
  - List the harvest among the scripts that run outside the rebuild.
  - Add the PH figures to "What gets loaded".
- [ ] **Step 5: `CLAUDE.md`.** Numbers come from Task 9 only.
  - **Stack:** PH products and supply rows. Remove "PH brands … researched but not built".
  - **Commands:** `db:phfda`, `db:phfda-harvest`, and the `db:rebuild` order.
  - **Architecture:**
    - §1: `drug_legal_status`'s per-country codes;
    - §5: `getDrugInfo`'s "N of M";
    - §7: Compare's PH default, `brandHeading`, `supplyLabel(country, statuses)`, and the fold.
  - **Conventions:** one paragraph on the register's gotchas:
    - the separators, the "HCI" typing, and the placeholders;
    - VR prefixes and export-only rows;
    - expiry judged against the harvest date;
    - the salt guard, and why Scopolamine is not hyoscine butylbromide;
    - the limit of 15 requests a minute.
- [ ] **Step 6: Data provenance**, in British English. Commit it from inside `docs/report`.
  - **§1:** a "The Philippine FDA register" section: what it is, the legal basis, how it is
    harvested, and why registered is not sold.
  - **§7a:** products by country, and supply classes per country.
  - **§9:** the harvest runs outside the rebuild; the import reproduces from the committed file
    and its harvest date.
  - **§10:** lineage.
  - **§11:** limitations:
    - a registration is found only through a name MedGuard knows;
    - a misspelled single-ingredient registration is never found;
    - registered is not available;
    - no strengths or forms are stored;
    - classes come from single-ingredient registrations only.
- [ ] **Step 7: Check.**
  - In `medguard`: `npx vitest run`, `npm run lint` and `npm run build`.
  - In `medguard-api`: `npm test`.
- [ ] **Step 8: Commit each repo separately.**
  - Main: "Credit the FDA, and document the Philippine import".
  - Report: "Data provenance: the Philippine FDA register".

### Task 11: Verify the whole branch

- [ ] **Step 1: Run every suite, and record the counts.**
  - `medguard-api`: `npm test` with the database, and once with `DB_NAME` unset, as CI runs it.
  - `medguard-mcp`: `npm test`.
  - `medguard-agent`: `.venv\Scripts\python -m pytest -q`. It calls no model.
  - `medguard`: `npx vitest run`, `npm run lint` and `npm run build`.
- [ ] **Step 2: Check in a browser**, locally, with the API and `npm run dev` running:
  - Compare opens on Philippines;
  - Biogesic shows "Registered in the Philippines as", with the chip "Varies by preparation";
  - Paracetamol shows 24 chips and "All N brands";
  - typing Neozep shows which products it could mean;
  - Singapore reads "Registered in Singapore as";
  - at 390 px wide, nothing scrolls horizontally.
- [ ] **Step 3: Review the whole branch.**
  - One fresh reviewer, on the most capable model, reviews `git diff main...HEAD` against the
    spec and this plan.
  - Fix what it finds, test first, then repeat Step 1.
- [ ] **Step 4:** Update memory `ph-fda-brands-next.md`: built and verified, not deployed. Commit
  any fixes.

### Task 12: Roll out (only on the owner's word)

**Order: the MCP and the website, then the API, then the database** (corrected after the final
review, 2026-10-23; the plan first had the API, then the database, then the MCP, then the
website).
- The new clients work with the old API: the MCP falls back to today's text when `brand_count`
  is absent, and the website reads the same profile shape. Until the database lands, Compare
  says "No brands recorded in the Philippines" for a Philippine reader.
- The new API works with the old database.
- In the old order, the old MCP met the capped list with no count (silent truncation, which
  CLAUDE.md forbids), and the old website labelled Philippine classes in Singapore's words.

- [ ] **Step 1: Back up.**
  - Run `gcloud sql export sql medguard-db
    gs://medguard-501507-db-backups/medguard-<date>-pre-phfda.sql.gz --database=medguard
    --project=medguard-501507`.
  - Check that the dump holds all 12 tables.
- [ ] **Step 2: The MCP.** From `medguard-mcp`: `gcloud run deploy medguard-mcp --source .
  --region asia-southeast1 --project medguard-501507 --quiet`.
- [ ] **Step 3: The website.**
  - From `medguard`: `npm run build`. The bundle must name the deployed API, not
    `localhost:3000`.
  - Then: `firebase deploy --only hosting --project medguard-501507 --non-interactive`.
- [ ] **Step 4: The API.**
  - From `medguard-api`: `gcloud run deploy medguard-api --source . --region asia-southeast1
    --project medguard-501507 --quiet`.
  - Check `/health`, that `/openapi.json` lists `otc` and `hr`, and that
    `/api/public/drugs/Acetaminophen` answers.
- [ ] **Step 5: The database.**
  - Copy the guarded scripts from the planning scratchpad into yours: `rollout-db.ps1`,
    `cloudsql-env.ps1`, `run-sql.mjs`, `is-cloudsql.sql` and `snapshot-products.sql`.
  - Run `rollout-db.ps1`. It:
    - refuses unless the target reports `cloudsql.*` settings;
    - fingerprints the database;
    - runs `db:rebuild` through the proxy on 5433;
    - fingerprints it again.
  - Compare the result with local, using `COLLATE "C"`:
    - every `ref` line equals local's;
    - every `acct` line is unchanged from before.
- [ ] **Step 6: Check live, in Chrome:**
  - Compare opens on Philippines;
  - Biogesic and Neozep behave as in Task 11;
  - Singapore's heading reads "Registered in Singapore as";
  - Solmux is not found, and it is on the held-back list.
- [ ] **Step 7: Record the rollout** in the import record, in CLAUDE.md's deployed state and in
  memory: revisions, backup name, fingerprints. Then commit.

**Rollback:**
- API: `medguard-api-00007-k88`.
- MCP: `medguard-mcp-00004-r44`.
- Website: the previous release in Hosting.
- Database: the backup from Step 1.
