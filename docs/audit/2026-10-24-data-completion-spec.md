# Data completion before the demo

**Date:** 2026-10-24 · **Type:** design · **Status:** approved in conversation by the owner on
2026-10-24; this document records it.

## 1. Why

The product demo is in November. The audience is a professor from the owner's school, not a
pharmacist. The report is written in December. The owner's words: by November "we won't be
making data changes anymore and just focus on refining what exists like UI". So **every data
change, and every API change the November interface will need, lands before November**.

The owner named what would hurt most in the demo:
1. Something going wrong live that they cannot explain: an error, or a wrong answer from the
   agent.
2. Questions they cannot answer about the architecture, and about how the data was obtained,
   processed and used.

The coverage gaps matter less to a professor than to a pharmacist. The owner still wants them
fixed, both for their own sake and as material for the report.

The presentation project, a better Compare page on richer data, follows in November and is
designed separately. This project delivers the data and API that project will need.

## 2. Goals

1. **DDInter's full interaction data.** The eight download files omit ATC categories C, G, J, M,
   N and S, so MedGuard calls pairs such as digoxin + amiodarone "not checkable".
   - DDInter's own website lists them: digoxin has 733 interactions there and 303 in MedGuard.
     Digoxin + amiodarone is Major on the site.
   - Harvest them from the website and import them, so "not checkable" shrinks to what DDInter
     genuinely lacks.
2. **Recover registered products whose ingredients DDInter holds**, through checked naming fixes
   and general text rules, time-boxed to the week (§6.2).
3. **Make held-back products visible**: registered, with their ingredients, and the plain reason
   MedGuard cannot check them.
4. **Each product's strength and dosage form, and a route**, stored and served by the API, for
   all three countries.
5. **A demo that does not embarrass:** warm services, and plain messages when something fails.
6. **Notes for the report** kept as each change lands.

## 3. Non-goals

- **A second interaction source.** Neither the Philippine FDA nor the DOH publishes interaction
  data. US product labels and the PNF monographs are free text with no severity grade, so using
  them would mean MedGuard grading severities itself. That is recorded as future work (§9), to
  be designed with a pharmacist.
- **Any interface redesign.** The November project does that. This project changes the website
  only where an existing page would otherwise break or mislead.
- **Dosing.** A strength is shown as the register states it, as identity information. Nothing
  computes with it.
- **The report chapters.** Only `docs/audit/report-notes.md` is written now.

## 4. Anti-goals: failures even if it technically works

- A severity MedGuard produced itself. Every level must be DDInter's own, whether from the files
  or from the site, relayed through `severityFromLevel()` exactly as now.
- A site level mapped on assumption. The number-to-word mapping must be proven on the pairs both
  sources hold, and any disagreement stops the import.
- "Not checkable" silently retired for a pair the site does not actually cover.
- A held-back product that reads as checked, or as compatible, anywhere: website, API, MCP or
  agent.
- A guessed route. An unclear form stays unknown.
- A harvest that hammers DDInter, writes a partial file, or runs inside `db:rebuild`.
- The deployed services kept warm all month, over the US$25 budget.

## 5. Decisions (owner, 2026-10-24)

1. **Schedule:** data before November; interface in November; report in December, from running
   notes.
2. **Harvest DDInter's website** under its stated licence. The terms page says the content is
   under CC BY-NC-SA 4.0, and allows downloading "for your own personal, non-commercial,
   informational or scholarly use". MedGuard already complies with that licence for the files.
   No email is needed; one is optional courtesy.
3. **Coverage beyond DDInter:** held-back products are shown as registered but not checkable; a
   second source is future work.
4. **The demo is online**: the owner shares their screen on the live website.

## 6. My calls (the owner can override)

### 6.1 The DDInter harvest

- **The endpoint.** Each drug page loads its interactions from
  `POST https://ddinter2.scbdd.com/server/interact-with/<DDInterID>/`.
  - It returns JSON (DataTables style): `recordsTotal`, then rows of `drug_id`, `drug_name`,
    `interaction_id` and a numeric `level`, plus mechanism flags (`absorption`, `distribution`,
    `metabolism`, `excretion`, `synergistic_effect`, `antagonistic_effect`, `others`).
  - It needs the page's CSRF token and session cookie. A GET of the drug page supplies both.
  - Paging is by `start` and `length`. Ask for a length that covers `recordsTotal`, or page
    through it.
- **Which drugs.** Every drug the site lists. Our table holds 1,939 DDInter ids, and the paper
  reports 2,310 drugs. The extra drugs are found as partners in other drugs' answers, and are
  added to `drugs` with their DDInter id and name. Enrichment then treats them like any drug,
  from the cache first.
- **Manners.** The same harvester pattern as `db/phfda-harvest.js`:
  - one request at a time, a pause between requests, back off on errors;
  - resumable from a progress file;
  - the committed file is written only when every drug has answered;
  - requests identify MedGuard by its website, never a person.

  It runs outside `db:rebuild`. The committed output is the input.
- **Levels** (owner, 2026-10-24). The site's numbers map to DDInter's words: Major, Moderate,
  Minor, Unknown.
  - The mapping is not assumed. It is derived from, and checked against, every pair present in
    both the files and the site.
  - **The import stops only if the mapping itself is inconsistent**: one site number matching
    different words across many pairs, so no one-to-one mapping holds.
  - Individual disagreements do not stop it. A pair in both sources keeps the file's row anyway,
    so they never change stored data. They are listed in the harvest report for the owner to
    read, counted, and noted in the import record.
  - The new pairs go in under the proven mapping. That keeps digoxin + amiodarone off the
    critical path.
- **Merging.**
  - A pair in both sources keeps the file's row; the site adds only pairs the files lack.
  - Pair direction and de-duplication follow the existing import rules.
  - `interactions.severity` stays derived from `level` by the generated SQL.
- **"Not checkable."** `unpublishedPairs()` stays, but its set must shrink to what is genuinely
  uncovered. A drug the site answered for counts as published, whatever its ATC categories. The
  six-letter category rule then applies only to drugs the harvest could not cover.
  - The integration test that pins the six letters changes to pin the new rule.
  - Digoxin + amiodarone must come back as a DDInter level, not as not-checkable.
- **Mechanism flags:** stored with each site row if cheap. Not surfaced in this project.
- **Provenance.**
  - Each interaction row records where it came from (the files or the site), so the report and
    the funnel can count both.
  - `pipeline-stats.js` reports the counts.
  - About and `db/data/README.md` credit the site under the same licence.

### 6.2 Recoveries (corrections and normaliser rules)

- **Scope (my call, agreed by the owner).** The held-back lists hold about 2,560 unmatched keys
  covering about 7,900 products across HSA, the PH FDA, RxNorm and the PNDF.
  - Many are failures to parse the register's text, not gaps in DDInter: "amlodipine as
    besilate", "amiodarone hydrochloride bp", "45 8mg losartan equivalent to losartan potassium
    50mg".
  - This week covers the named candidates below, a `--suggest` pass, and **general text rules**
    applied to every importer that needs them: pharmacopoeia suffixes (BP, USP, Ph Eur), leading
    strengths, "as <salt>" and "equivalent to" phrasing.
  - Each rule is proven by the importer's before-and-after report: what it recovers, and that it
    moves no product to a different drug. Reviewing every key by hand is out of scope.
- Corrections follow the same rules as `CORRECTIONS` today: each checked against RxNorm (an exact
  IN or PIN) and WHO's ATC index, never a different moiety, never an unstated salt.
- Known candidates:
  - "N-Acetyl-P-Aminophenol", which is paracetamol (Neozep Cold Tablet);
  - "Iron (as Iron Sucrose)" and "Iron (as Ferric Hydroxide Sucrose Complex)". These are better
    handled by a normaliser rule reading "X (as Y)" as Y when Y is the named compound, under the
    existing `drugsNamed` guard;
  - "0.9% Sodium Chloride": strip a leading strength before the salt rule.
- Re-run `--suggest` after the DDInter import. The new drugs may themselves recover products.

### 6.3 Held-back products, visible

- The importers already compute the held-back products. This project stores them as rows that
  never resolve as a checkable entry: brand, country, source, the ingredients DDInter holds, and
  the ones it lacks.
- **Three reasons, all truthful** (my call, agreed). An unreviewed key must never claim a drug
  is missing from DDInter when it is a parse failure. Saying losartan is not in DDInter would be
  false.
  1. An ingredient that is reviewed and genuinely absent from DDInter, such as carbocisteine.
  2. Held only as several route or form variants, and the register does not say which.
  3. **"MedGuard could not match the register's ingredient text"**, the default for any key
     nobody has reviewed.

  A key reaches reason 1 only once it has been checked: absent from DDInter under every name,
  and RxNorm's exact concept landing on no DDInter drug.
- **API only, in this project** (my call, agreed). Held-back products are served through their
  own field or endpoint, and kept out of today's search results and profiles. No current page
  should show a row it was not designed for. November's interface decides how they appear.
- **They cannot be saved to a patient's shelf** in this project. That keeps them out of
  `products` and leaves `patient_medications` unchanged. A separate table is fine.
- **In any check** (`POST /api/interactions/check`, the shelf, the MCP tools), a held-back name
  stays a non-lookup, like "not in the reference data". It is never an all-clear and never
  compatible. The message gains the reason.
- MCP and agent wording follows the existing rule: phrased once, in `server.js`. The meaning of
  "not checkable" changes (§6.1), so every place that explains it changes with it:
  - the MCP's NOT CHECKABLE text and tool descriptions;
  - `InteractionReadout.vue`;
  - the agent's `severity-and-negatives` skill and `ddinter-coverage.md`.
- **The agent is re-checked before it is deployed** (owner approved, 2026-10-24): one grounding
  evaluation run of the 18 questions plus about three new ones (digoxin + amiodarone, Solmux as
  held back, a quota-style failure). That is about 21 billed turns plus tool round trips. Any
  retry beyond one failed question needs the owner's word.

### 6.4 Strength, dosage form and route

- **One row per registration-level presentation**, attached to the product: the register's own
  strength-and-form text, a normalised dosage form where a word list recognises it, and a route.
  - A product can have several: Biogesic has a 500 mg tablet and a 250 mg/5 mL suspension.
  - This revisits the 2026-10-22 spec's "no new columns on `products`". A new table, not new
    columns, keeps `products` as it is.
- **Sources:**
  - **PH:** the harvest's `form` field.
  - **SG:** the HSA CSV's `Dosageform`, `RouteofAdministration` and `Strength` columns. The route
    is stated there, so no rule is needed.
  - **US:** RxNorm's branded drug names, e.g. "Acetaminophen 500 MG Oral Tablet [Tylenol]".
    `rxnorm-products.json` holds only the codes, so a one-off RxNav lookup outside the rebuild
    adds the names to a committed file.
- **Route** comes from a word list over the dosage form: tablet, capsule and syrup mean oral;
  cream and ointment mean topical; eye drops mean ophthalmic; injection and infusion mean
  parenteral; and so on. An unrecognised form leaves the route unknown.
- **API.** The product profile and search rows carry their presentations. The drug profile
  carries each country's products with their forms, enough for the November interface to show
  "Biogesic 325 — 325 mg tablet" and to filter by form and route.

### 6.5 Demo reliability

- **A warm-up command** (a script in the repo) hits the API, MCP and agent health endpoints, plus
  one public query, a few minutes before the demo. The agent is private, so its health check
  uses an identity token.
- **Demo day only:** a documented pair of commands sets `--min-instances=1` on the three Cloud
  Run services that morning, and back to 0 afterwards. Kept warm all month, they would exceed
  the US$25 budget alongside Cloud SQL.
- **Plain failures.**
  - The agent catches Vertex's 429 RESOURCE_EXHAUSTED and answers with a clear "the model is busy
    (Google quota), try again in a minute", flagged as not a lookup. The API relays it.
  - The website shows it as a failure (`.error-strip`), never as a finding.
  - Check how the website words every failure on the demo path: API down, agent down, a quota
    error, an unresolved or ambiguous name.

### 6.6 Should, if time allows

- **Route-aware matching:** a product whose every presentation is topical maps an ingredient to
  its "(topical)" DDInter variant where one exists. It must be pinned by tests both ways.
- **US Enhertu** is stored as Trastuzumab; it should be Trastuzumab deruxtecan.
- "Omeprazole (as sodium)" should no longer be stored as a brand. Compare the brand with
  `normaliseIngredient` of the ingredients, as HSA's `brandFrom` does.
- The noise keys ("0 4", "v", "w") from "/" inside strengths should leave the held-back list.

### 6.7 Report notes

- Create `docs/audit/report-notes.md`. Add an entry whenever a change lands: what, why, the
  figures, and the record that holds them.
- Seed it with what the report already lacks: the PH FDA import, its review fixes, the agent's
  countries update, the time-zone default, and the repository migration.

## 7. Constraints (CLAUDE.md is the authority)

- Severity has one source, `severityFromLevel()`. The three negatives, plus ambiguous and now
  held-back, stay distinct at every layer.
- Services own all SQL. `medguard-mcp` holds no database handle. Reference data is never written
  at runtime.
- `db:rebuild` stays offline and reproducible from committed inputs. Harvests run outside it.
- Every importer writes products through `syncProducts`. A denormalisation gets a consistency
  test.
- Rollout follows the established pattern:
  - a Cloud SQL export first;
  - `db:rebuild` through the proxy by the guarded script;
  - fingerprints against local with `COLLATE "C"`;
  - clients before the API whenever a client reads a new field;
  - all on the owner's word.
- Branch flow: this work is `feature/data-completion` from `develop`, a PR into `develop`, then a
  release PR into `main`, then the deploy.
- Nothing calls Gemini without the owner's approval and a turn estimate.
- The report is assessed under UK standards, in British English.

## 8. Acceptance

1. **Digoxin + amiodarone** comes back as a DDInter level (Major on the site), from the API and
   from the MCP. "Not checkable" remains only for drugs the harvest could not cover, and its
   count is reported.
2. **The level mapping is proven** one-to-one on the pairs both sources hold. Individual
   disagreements are listed and counted.
3. **Neozep Cold Tablet** resolves. The iron sucrose products resolve. Every recovery is counted,
   per rule.
4. **Solmux is served by the API** as registered, with carbocisteine named as the reason it
   cannot be checked. An unreviewed held-back product carries reason 3, never a false "not in
   DDInter". Checking either never gives an all-clear.
4a. **The agent passes the re-run grounding evaluation**, including the new questions, before it
    is deployed.
5. **Biogesic's products** carry their strengths and forms, e.g. a 325 mg tablet, an IV
   solution. A form's route is set or unknown, never guessed.
6. **The warm-up command and the demo-day commands exist and work.** A quota error reads as a
   failure on the website.
7. **Two rebuilds store the same data**, offline. Every suite passes, plus lint and build. Cloud
   SQL matches local after the rollout.
8. **`report-notes.md`** has an entry per change.

## 9. Future work, recorded here

- **A second interaction source** for what DDInter lacks (carbocisteine, zinc, guaifenesin,
  tazobactam and others): US FDA labels (public domain) or the DOH's PNF monographs (a Philippine
  government work). Both are free text without severity grades, so they would appear as a
  separate, ungraded kind of finding ("listed in the product label"), curated with a pharmacist.
- The remaining review minors, and Singapore's guess between variants.

## 10. Left to the builder

- File, table and script names, and the harvest's file format.
- The pause between DDInter requests; the site publishes no rate limit.
- The dosage-form word list and route rules, provided unknown stays unknown.
- Whether presentations live in one table or two.
- Task order, as long as the "must" items land before the "should" items.
