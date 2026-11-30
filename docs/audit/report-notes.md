# Notes for the report

Running notes for the December report, one entry per change as it lands: what, why, the
figures, and the record that holds them. Plain facts only; the chapters are written from these.

## To do when writing (December)

- **Take screenshots of the interface for the report.** Owner, 2026-11-03: note this so it is not lost.
  Corrected 2026-11-24: `docs/report/figures/` holds four diagrams and no screenshot, so there is nothing
  to retake; the 15 November audit (`docs/report/AUDIT-2026-11-15.md` §4) asks for screenshots as new
  figures, taken from the site as it is since the redesign (2026-11-02) and the softer controls (2026-11-03).
- **Check any chapter that quotes the pages' wording.** Since 2026-11-03 they no longer say "None is
  generated advice" (see the entry at the end), so a quotation of that sentence would be out of date.

## Before data completion (seeded 2026-10-25)

### The Philippine FDA register imported (live 2026-10-23)

- **What.** Philippine brands come from the FDA Verification Portal's search feed, harvested
  once per name MedGuard knows (2,213 searches, one at a time, about 11 hours, 2026-10-22) into
  the committed `phfda-products.json` (32,627 registrations). The importer keeps current,
  domestic, human registrations, reads the free-text generic names with 66 corrections each
  checked against RxNorm and WHO's ATC index, and judges expiry against the harvest date so a
  rebuild reproduces it.
- **Figures.** 19,039 products, 2,260 of them combinations, on 740 drugs; supply classes
  (prescription, over-the-counter, household remedy) on 706 drugs.
- **Record.** `docs/audit/2026-10-23-ph-fda-import.md`.

### What the final reviews of the product work caught (2026-10-22 and 23)

- A contrast agent written "Iodine (as Iohexol)" was being stored as Iodine, which turned
  Iohexol + Metformin, graded Major, into an all-clear. An "(as Y)" naming a medicine now holds
  the part back.
- An RxNorm ingredient now goes to the plain DDInter drug before any bracketed variant: trusting
  the cached concept sent Decadron to "Dexamethasone (nasal)", and Hemady + thalidomide, Major
  in DDInter, came back as an all-clear.
- Hyoscine butylbromide is a different moiety from DDInter's scopolamine and stays held back.
- Lesson for the report: each was an all-clear that should have been a finding, and each was
  found by a fresh reviewer, not by the tests the author wrote.

### The agent learned that brands are national (2026-10-23)

- **What.** The agent's instruction names every brand's country, never assumes one for an
  ambiguous name, says "registered in" the Philippines and Singapore, and reports a supply
  class only as `getDrugInfo` states it.
- **Figures.** Grounding evaluation with three Philippine questions: 17 of 18 answers grounded
  (`medguard-agent/grounding-results-3.6-flash-2026-10-23.json`). Deployed as API
  `medguard-api-00009-d7p`, MCP `medguard-mcp-00006-7r6`, agent `medguard-agent-00005-bcv`.

### Compare opens on the reader's own country

- **What.** The public Compare page opens on the Philippines, Singapore or the US when the
  browser's time zone is one of theirs (Asia/Manila, Asia/Singapore, the US zones), and on all
  countries otherwise; a country the reader picked before wins.
- **Why the time zone.** It needs no permission prompt and no network call, and nothing leaves
  the browser. Not the language, because many Philippine browsers report `en-US`.

### The repository migration (2026-10-24)

- **What.** A fresh private repository, `HenryPoliquit/medguard`, holds a rewritten history
  with no `docs/report/` in any commit; the old history is kept in the private
  `medguard-archive`. `main` is what production runs, `develop` takes changes through pull
  requests, and a release goes `develop` to `main` before a deploy.
- **Record.** `docs/audit/2026-09-20-audit.md` §3; going public is still blocked by §4.

## Data completion (October 2026)

Spec `2026-10-24-data-completion-spec.md`, plan `2026-10-24-data-completion-plan.md`.

### Products recovered by checked text rules (2026-10-24)

- **What.** The ingredient normaliser shared by the Singapore and Philippine importers now
  drops a strength written before or after the name ("0.9% Sodium Chloride", "Amiodarone
  47.3mg"), a pharmacopoeia mark (BP, USP, Ph. Eur., JP, EP), an "equivalent to …" clause, and
  an unbracketed "as <salt>". A strength is dropped only when it holds both a number and a
  unit, so a chemical locant ("2,4-dichlorobenzyl alcohol") and a letter that belongs to a name
  ("immunoglobulin G") stay. The Philippine reader also takes "Iron (as Iron Sucrose)" as iron
  sucrose, and three corrections, each RxNorm's own exact match: N-acetyl-p-aminophenol is
  acetaminophen (IN 161), "ferric hydroxide sucrose complex" is iron sucrose (24909), and
  "Iron (as Ferric Carboxymaltose)" is ferric carboxymaltose (IN 1433693).
- **Why.** Many held-back products were parse failures, not gaps in DDInter: "losartan
  equivalent to losartan potassium 50mg" was being looked up as one name.
- **Guard.** No rule may move an existing product to a different drug. Each importer was run
  on the committed state and then with the rules: every one reported `removed 0`. An iron salt
  DDInter does not hold ("Iron [equivalent to 250 mg Ferrous Sulfate]") is still held back
  rather than stored as Iron, as the salt guard requires; a first draft got this wrong and the
  key comparison caught it.
- **Figures.** Singapore +394 products (2,500 → 2,894), the Philippines +74 (19,039 →
  19,113), the US +0. Distinct unmatched ingredient keys: Singapore 1,671 → 1,017, the
  Philippines 627 → 589.
- **Not recovered.** Neozep Cold Tablet's only registration is "For Export Only", which the
  importer skips by design, so it cannot resolve whatever its ingredients.

### Strength, dosage form and route for every product (2026-10-24)

- **What.** A new table, `product_presentations`, holds one row per registration-level
  presentation of a product: the register's own strength-and-form text, a dosage form read
  from it by a word list, and a route. Biogesic has a 500 mg tablet and several syrups and
  suspensions; Biogesic 325 a 325 mg tablet; Biogesic IV a "10 mg/mL Solution for IV
  Infusion". Search rows and the public product profile carry them, and the public drug
  profile lists each country's products with their forms and routes.
- **Sources.** The Philippines: the FDA register's form field. Singapore: HSA's Strength,
  Dosageform and RouteofAdministration columns, so the route is the register's own statement.
  The US: RxNorm's names for each branded drug and pack ("Acetaminophen 500 MG Oral Tablet"),
  fetched once by `db:rxnorm-presentations` (7,282 names) into a committed file, outside the
  rebuild.
- **Rule.** A route comes from the text's own route words, then from a form with one usual
  route (a tablet is oral, a cream topical). A form with several (drops, a solution, a spray)
  and no route word, or text naming two routes ("Eye/Ear Drops"), leaves the route unknown.
  Never guessed. A strength is identity information only; nothing computes with it.
- **Figures.** 33,964 presentations: the Philippines 23,632, the US 6,510, Singapore 3,822.
  By route: oral 20,813, parenteral 8,768, topical 1,559, ophthalmic 648, inhalation 562,
  nasal 169, transdermal 150, rectal 135, vaginal 113, otic 56, unknown 991. No form
  recognised: 812. Every live product of the three sources has at least one presentation
  (integration test).

### A demo that fails plainly (2026-10-24)

- **What.** When Vertex refuses a chat turn for quota (429 RESOURCE_EXHAUSTED), wherever in
  the turn it lands, the agent answers 503 `model_busy` with no answer and no tool calls. The
  API relays it as "The model is busy (Google's usage limit). Try again in a minute. No answer
  was given." It gives the turn back only when no model call had answered (a turn Vertex
  already billed stays counted, so the daily cap still protects the bill). The website shows it
  in the error strip, as a failure.
- **Why.** The owner's first fear for the demo was something going wrong live that they could
  not explain. A quota error used to surface as a generic 502, and a quota error after a
  lookup had run could have produced a half-finished answer flagged as grounded.
- **Demo day.** `scripts/demo.mjs` warms and checks the three services (`warmup`, free) and
  keeps one instance of each up for the morning (`warm`, then `cold`), with the reasoning in
  `docs/audit/demo-runbook.md`. Measured on 2026-10-24 from cold: MCP 2.0 s, API 4.1 s, agent
  15.2 s; warm, the public search answered in 0.25 s.

### Held-back products, stored and served with a truthful reason (2026-10-24)

- **What.** Registered products MedGuard cannot check, because an ingredient is not a DDInter
  drug, are now stored (`held_back_products`) with the ingredients DDInter does hold and,
  for each one it does not, a reason. They are served by `GET /api/public/held-back`, beside
  an unresolved name in an interaction check (`heldBack`), and in the 404 of a drug lookup
  (`held_back`). They never resolve as a checkable entry, never reach search or a profile,
  and cannot be saved to a shelf. The MCP phrases them once: "NOT IN THE REFERENCE DATA:
  Solmux Broncho — registered in the Philippines; contains carbocisteine, which DDInter has
  no data for. Nothing was checked for it".
- **Three reasons, all true.** "DDInter has no data for X" only for a key that was reviewed:
  `db:review-missing` asks RxNorm's exact match for every held-back key, and a key is absent
  only when RxNorm knows it and neither the concept nor its ingredient is a DDInter drug, by
  enriched rxcui or by name. "DDInter holds X only as several route or form variants" when
  the importer could not choose. Everything else says "MedGuard could not match the register's
  ingredient text": most held-back keys are parse failures, and calling losartan "not in
  DDInter" would be false. A first review run marked megestrol and alendronate absent; they
  are DDInter drugs enriched as precise forms, and following each cached concept to its
  ingredient fixed it.
- **Figures.** 4,867 held-back products: the Philippines 3,035, Singapore 1,309, the US 523.
  Of 1,663 distinct keys reviewed, 637 are absent from DDInter (carbocisteine, guaifenesin,
  zinc, salicylamide); by reason over all held-back ingredients: not in DDInter 4,522 (637
  keys), unmatched text 2,438 (1,026 keys), variants only 168 (16 keys).
- **Note.** Plain Solmux (carbocisteine alone) is in neither register file, because the
  Philippine harvest searches only names MedGuard knows; the held-back Solmux products are
  Solmux Broncho (the Philippines) and Solmux Paediatric (Singapore).

### DDInter's website harvested (2026-10-24)

- **What.** `db:ddinter-site-harvest` asked DDInter's website for every drug's interactions
  (`POST /server/interact-with/<id>/`), one request at a time, about two seconds apart,
  starting from MedGuard's 1,939 DDInter ids and following every partner it named. It took
  83 minutes and wrote four committed files under `db/data/ddinter/`, under the site's
  CC BY-NC-SA 4.0 licence, the same as the bulk files.
- **Why.** The eight bulk files omit ATC categories C, G, J, M, N and S, so MedGuard called
  pairs such as digoxin + amiodarone "not checkable". The website answers for every drug.
- **The level mapping is proven, not assumed.** The site gives each pair a number. Over the
  159,975 pairs both sources hold, 3 was Major in all 26,668, 2 Moderate in all 96,666, 1
  Minor in all 6,828 and 0 Unknown in all 29,813: a one-to-one mapping with no
  disagreement. The harvester would have written nothing had any level's word covered under
  98% of its pairs.
- **Figures.** 2,276 drugs, every one answered (337 more than the files name); 294,871
  pairs; 293 pairs the site lists at two different levels from its two sides, set aside and
  never stored (most involve one drug, DDInter1920). Digoxin has 733 interactions on the
  site; amiodarone + digoxin is Major.

### DDInter's website pairs imported beside its files (2026-10-24)

- **What.** `db/import-ddinter.js` now adds, after the eight files, every pair the website
  holds that the files lack, and every drug only the website names. Each interaction row
  records its `source` ('file' or 'site'); a pair in both keeps the file's row. Severity is
  derived by the same generated SQL from `severityFromLevel()`, so no level is MedGuard's
  own. A site drug whose name another drug already holds (ignoring case) would be reported,
  never merged: there were none.
- **Figures.** Interactions 160,235 → 295,131: the files' 160,235 kept whole, 134,896 added
  from the site (Major 24,050, Moderate 92,733, Minor 5,511, Unknown 12,602). Drugs 1,939 →
  2,276; every one answered by the site, so `interactions_complete` is true for all. RxNorm
  enrichment of the new drugs resolved 297 of 364 attempted (the rest are vaccines,
  mixtures and parenteral solutions with no exact RxNorm concept, reported). Brand coverage
  fell from 72.7% to 65.3% because the new drugs are mostly vaccines, contrast agents and
  newer medicines with few registered products; the test floor moved to 63.3%.
- **Products recovered by the new drugs.** US 3,172 → 3,246, Singapore 2,894 → 3,010, the
  Philippines 19,113 → 19,673; held-back products 4,867 → 4,097, and keys reviewed as absent
  from DDInter 637 → 529 (candesartan and tazobactam, for example, are DDInter drugs now).
  Ten more Philippine corrections, each RxNorm's exact match landing on the drug, came from
  the `--suggest` pass (povidone iodine alone covers 27 products), and a hydrate is no
  longer treated as a different salt ("Mometasone furoate (as monohydrate)").
- **Moves, by the existing rules.** Salicylic acid and dinoprostone products moved from a
  route variant to the plain drug the site added (a plain drug before any variant). A
  Singapore "Cortisone" cream, which is hydrocortisone, is no longer stored as a brand: Cortisone
  is now a drug, and a brand that is a drug's own name is dropped, as the Philippine importer
  already did.
- **Neozep Cold Tablet** cannot resolve: its only registration is "For Export Only", which
  the importer skips by design.

### "Not checkable" now means DDInter holds nothing at all (2026-10-24)

- **What.** A pair is reported as not checkable only when both drugs sit wholly inside the six
  categories DDInter's files omit *and* its website did not answer for them
  (`drugs.interactions_complete`). Every place that explains it now says DDInter holds no data
  for the drugs, "neither in its files nor on its website": the MCP's NOT CHECKABLE text, its
  instructions and tool descriptions, the API schema, the website's checker, and the agent's
  `severity-and-negatives` skill (which now names four negatives, as the MCP always did) and
  its coverage reference.
- **Figures.** The website answered for all 2,276 drugs, so no pair is currently not
  checkable. The rule is kept and tested: a test marks two such drugs uncovered inside a
  rolled-back transaction and checks the pair is flagged again.
- **The worked examples are findings now.** Digoxin + amiodarone, ciprofloxacin + tizanidine,
  sertraline + tramadol and verapamil + atenolol, each once reported as not checkable, are
  each Major in DDInter's website data.

### The agent re-checked on the completed data (2026-10-25)

- **What.** One grounding evaluation, 19 questions, after the website import: 18 of 19
  grounded (the 19th is the dosing question, correctly declined with no lookup), every graded
  severity faithful, digoxin + amiodarone and ciprofloxacin + tizanidine answered critical.
- **The one finding.** Asked about Solmux Broncho, the agent answered safely (not in the
  reference data, never safe) but without the reason, because its recovery tool, `searchDrugs`,
  did not know held-back products. It does now. Also worth reporting: the scorer's string match
  flagged "cannot be reported as safe or compatible" as a failure, which is why criterion 4 is
  read by hand.
- **Record.** `docs/audit/2026-10-25-data-completion.md` §7;
  `medguard-agent/grounding-results-3.6-flash-2026-10-25.json`.

### Smaller fixes from the should-list (2026-10-25)

- **US Enhertu** was stored as plain trastuzumab: RxNorm names its precise ingredient
  "fam-trastuzumab deruxtecan-nxki" (2267574), enrichment had cached the conjugate as
  "trastuzumab deruxtecan" (2267582), and the importer's fallback to the ingredient landed on
  the antibody alone. A one-entry equivalence fixes it; one product moved, nothing else.
- **No INN as a brand.** A Philippine registration whose brand column reads "Omeprazole (as
  sodium)" is the generic name, and is no longer stored as a brand (one product).
- **No noise keys.** A "/" between two numbers ("Hydroxyethyl Starch 130/0.4") or inside w/v
  no longer splits an ingredient, so the keys "0 4", "0 5", "v" and "w" left the held-back list.
- **Left for the owner:** route-aware matching (a cream reaching DDInter's "(topical)"
  variant). It would move products between clinically different DDInter entries, so it waits
  for a decision rather than landing in the week before the demo.

### What the final review caught (2026-10-25)

- **Two all-clears that should have been findings, both fixed test first.** 33 pairs DDInter's
  website lists at two levels (Moderate from one side, Major from the other) had been dropped,
  so Bromocriptine + Netupitant read as "no known interaction"; they are now kept at the worse
  level, the files' own tie-break. And a plain "Dinoprostone" the site added took Propess from
  the files' "Dinoprostone (topical)", which holds the Major rows with oxytocin; a drug only the
  website added now never displaces one the files named.
- **Truthfulness.** "DDInter has no data for zinc" was false, since DDInter holds zinc salts;
  such a key now says MedGuard could not match the register's text. Five route readings were
  guesses and are now stated or unknown.
- **Final figures.** 295,164 interactions; products US 3,233, Singapore 3,010, the Philippines
  19,665; held back 4,116; brand coverage 66.1%. Two rebuilds fingerprint identical.
- **For the report:** this is the third time a fresh reviewer found an all-clear the author's
  own tests passed over (after the contrast-agent and Hemady findings in October). The review is
  worth reporting as a method, not just as a step.
- **Record.** `docs/audit/2026-10-25-data-completion.md` §8.

### Data completion live (2026-10-25)

- **What.** Cloud SQL rebuilt from the committed inputs and fingerprinted against local, then
  the MCP, agent and website, then the API. Live: digoxin + amiodarone Major, Solmux Broncho
  held back with its reason, Biogesic IV an infusion. Q18 re-asked once and now names
  carbocisteine.
- **For the report:** the cross-server fingerprint caught drift in the *development* database,
  not production: two legal-status rows and a brand casing left by runs before a fix, which no
  in-place rebuild removes. Two identical in-place rebuilds prove repeatability, not that a
  database equals a clean build; comparing against a server that never held the old state does.
- **Record.** `docs/audit/2026-10-25-data-completion.md` §9.

### Route-aware matching (2026-10-25)

- **What.** A product whose every presentation states one route now maps to DDInter's variant
  for it: a hydrocortisone cream is "Hydrocortisone (topical)", timolol eye drops "Timolol
  (ophthalmic)". 1,007 products moved, 121 more became live; coverage 68.9%.
- **Why it matters for the report.** It is a precision gain that looks like a loss: the cream
  used to inherit all 76 critical findings of systemic hydrocortisone, which DDInter itself does
  not assign to the topical form, while DDInter's real topical warnings survive (topical
  miconazole + warfarin stays Major). Over-warning is a failure too: alert fatigue is a
  known cause of overridden interaction alerts (needs a citation in the report).
- **The trade-off, stated.** 33 brands that are both a tablet and a cream (Voltaren, Zovirax)
  now ask which product a typed name means. The formulary badge was carried to the variants by
  each preparation's own ATC code, and 45 products lost a badge that had never been true of them.
- **Record.** `docs/audit/2026-10-25-data-completion.md` §10.
- **Live** the same day: Cloud SQL rebuilt and fingerprinted equal to local, website deployed;
  no service changed, because the change is entirely in the data.

### Compare: forms and strengths (2026-10-26)

- **What.** Compare answers one question, "are these two the same medicine?", with what each
  product comes as. Every presentation now stores its strength per ingredient
  (`product_presentations.strengths`); the public product profile serves the presentations of
  every country that lists the brand and ingredient set; and the page shows forms and strengths
  by country, marks the strengths the two picks share, and states the match in one line ("Both
  come as a 500 mg tablet."). Brand lists, the country selector and the supply chip left the
  page, because brands and supply class are recorded per medicine and country, and on a product
  card they could be false. The public rate limit went from 30 to 120 a minute (owner,
  2026-10-26: a demo room shares one address; it was 30). The global limit stays 600 as
  deployed (code default 100).
- **Rule.** A strength is paired with an ingredient only when the register's strengths number
  its ingredients exactly, each read from the register's own text (the Philippines by position
  on "+" and "/", Singapore on "&&", RxNorm by ingredient name); otherwise the column is NULL and
  the label shows as written. Normalisation touches spacing and case, respells a unit's name
  (UNT as units), turns "per" into "/" and drops bracketed text; it never changes a number or a
  unit's value. A zero amount is no strength. A Philippine combination keeps its pairing only when
  confirmed (below). A modified release, named in the label or in the brand ("Tegretol CR"),
  never matches a plain one (a 650 mg extended-release is not a 650 mg). The page never parses a
  strength.
- **Why it matters for the report.** The owner chose "match each strength to its ingredient"
  over showing the register's text. A pairing shown as fact and wrong is a clinical error (a
  dose under the wrong ingredient), so the design refuses to pair rather than guess, in the same
  spirit as the interaction side, where a non-lookup is never reported as a finding.
- **A data-quality finding.** The Philippine register lists Saphdecon (DRP-13874),
  "Phenylpropanolamine + Paracetamol", at "500mg/25 mg", the reverse of its ingredients' order.
  Counting cannot detect that: two strengths for two ingredients pass, and by position the page
  would have said paracetamol 25 mg, a dose the register never states. A reviewer found it by
  probing every paired combination for an implausible dose, and it is left unpaired by a
  per-registration set (`STRENGTH_ORDER_CONTRADICTED`). It was not the only one. The final
  review probed the rebuilt data two more ways (one ingredient set with the same strength values
  assigned differently; a stored strength unique to its drug while the swapped value is common)
  and found Saphrefen-Plus ("Ibuprofen + Paracetamol" at "325 mg/200 mg": ibuprofen 325 mg by
  position, where 42 other products store 200/325), Diaduo-GE510 (dapagliflozin 500 mg, metformin
  10 mg), Acneclear-C, Biozep Plus, and Saphyra-DM against 13 brands of the identical text with
  the opposite assignment. So the register's order is not reliable, and a Philippine combination
  now keeps its positional pairing only when it is confirmed: a Singapore or US product of the
  same ingredients gives each ingredient the same strength, or all its strengths are equal, so
  position cannot matter. That is the project's PNDF standard again, two independent sources
  agreeing. 1,414 of 3,087 Philippine combination presentations stay paired; the rest show their
  label as written. Same method point as the final reviews above: a fresh reviewer's probe found
  what the author's own tests passed over, twice, and the first fix (a per-registration list)
  would not have seen the second set.
- **Figures.** Measured after a local rebuild with the confirmation rule: 30,115 of 35,045
  presentations paired (85.9%). Singles 27,636 of 30,216 (91.5%); combinations 2,479 of 4,829
  (51.3%; it was 4,152, 86.0%, by position alone). Philippine combinations: 1,414 of 3,476 kept,
  of the 3,087 paired by position (1,348 confirmed by Singapore or the US as stored, 94 with all
  strengths equal, 34 of them both, and 6 confirmed only by value, such as 12.50 mg against
  12.5 mg). The 4,930 left NULL show their label as written. The cross-server fingerprint now
  hashes strengths, by drug name,
  since drug ids differ between servers.
- **Record.** `docs/audit/2026-10-26-data-presentation-spec.md` §5;
  `docs/audit/2026-10-26-compare-plan.md`. Built on `feature/compare-presentation`; not live
  yet: the Cloud SQL rebuild and the deploys wait for the owner.

### Check: what was entered (2026-10-26)

- **What changed.** Every product a pharmacist picks or pastes on Check now says where it is on
  record and what it comes as: "Philippines · Diclofenac · tablet 25 mg, injection 25 mg/mL".
  The search list does the same on every product row, so a brand that is different medicines in
  different countries reads as separate choices: Voltaren is diclofenac in the Philippines
  (tablets, injection) and Singapore (suppositories), one row with each country's own forms, and
  topical diclofenac in the US (a gel), another row. A brand on record in several countries lists
  each country with its own forms, so a form only one country registers never reads as the
  other's; tablets and capsules come first, and the row wraps rather than being cut off. The
  shelf and Compare share the list, so they get the same rows.
- **What did not change, by design.** The check itself: severities, the three negatives, the
  attribution lines, the "only inside one product" fold and printing. Check never shows another
  product's grade (the owner skipped the "second lookup" option, spec §6).
- **Why it matters for the report.** A slot that only said "Voltaren" let a pharmacist check
  the gel while thinking of the tablet, and DDInter grades topical diclofenac separately. The
  forms line is the same text Compare uses (`formsLine`), so a modified release named only in
  the brand shows as written here too.

### Check: pasting a prescription (2026-10-26)

- **What changed.** Pasting is a tab beside picking, since the old fold went unnoticed (owner).
  After a fill, "What MedGuard read" shows the pasted text with each recognised name marked:
  blue when it filled a slot, amber when it matches several products. A line with nothing
  marked shows what was not read, while the parser still never lists unmatched words (a dose is
  not a missed medicine). A paste that reads nothing clears the list.
- **The dose settles a name, only when it can.** "Voltaren 25mg" fills the one Voltaren that
  comes at 25 mg and says "Picked by the 25mg in the prescription." It takes the dose on the
  name's own line, before any other name, compares it with the strengths the register paired,
  and never with a modified-release presentation; several matches, none, or no dose leave the
  pick to the pharmacist. The interaction lookup itself is unchanged.
- **Tested against real prescriptions' shapes.** One line with commas, numbered items, "Tab."
  and "Cap." prefixes and slashes all read correctly. Abbreviations (PCM, HCTZ), a dose glued to
  the name ("Paracetamol500mg") and Co-amoxiclav were not read: open items, not hidden ones.
- **A real bug the sweep found.** The search field picked the first row on Enter while a new
  search was still loading, so "Xyzzy" and Enter picked Abacavir, the first of the previous
  list. Loading now starts at the keystroke and an older reply can no longer replace a newer one.
- **Wording that claimed too much.** The caution fold read "3 non-critical interactions" for
  three pairs DDInter lists without a grade. An ungraded pair is not known to be non-critical,
  so the fold now names its badges ("3 Not graded"), and Not graded is explained where counted.

### Medicines: a public encyclopedia (2026-10-26)

- **What was built.** A public Medicines section: a browse page of every medicine MedGuard
  holds and a page per medicine with its forms and strengths, the brands registered or sold in
  each country, its supply class in that country's own words and its Philippine formulary
  listing. Check's findings and Compare's ingredients link to it. Identity only: the service
  behind it never reads the interaction table (a test reads the source and fails if it does), and
  the page carries no description text, because no source supplies one: every word is from a
  register, RxNorm, RxClass, DDInter or the PNDF.
- **One page per base medicine, measured.** DDInter lists a medicine once per route
  ("Hydrocortisone (topical)", "Timolol (ophthalmic)", Human immunoglobulin G's four injection
  routes). Those become sections of the base's page, so DDInter's 2,276 drugs are 2,165 base
  medicines; by country they are Philippines 767, Singapore 831, US 1,311 (they were 796, 865
  and 1,362 counted per DDInter drug). 315 have no class on file. A base DDInter lists only as
  route entries (Calcipotriol) keeps its page, with those sections alone. Other brackets
  ("liposomal", "(flush)") stay medicines of their own, and DDInter's misspelt "topiclal" is
  shown as topical (the owner's rule for the PNDF: wrong spellings are corrected, the stored name
  is untouched).
- **A real data collision.** Two bases slugify alike in DDInter itself ("Typhoid vaccine live"
  and "Typhoid vaccine (live)", two entries with no product); one keeps the plain address, the
  other takes its DDInter id, and a test fails if two ever share one.
- **Held-back brands are shown as such.** A brand typed into the search that MedGuard holds back
  (Solmux) appears as held back with its reason, in the words the API uses, never as "no
  results": nothing here claims DDInter lacks a medicine unless that was reviewed.
- **A safety rule kept across the new page.** The first design had the server build a table of
  forms. It would have filed a 100 mg sustained-release tablet under "tablet 100 mg", the
  misreading Compare's rules forbid, because the modified-release word list lives in the website.
  The page builds its table from each brand's presentations by the same rule Compare uses.
- **A performance finding.** The page's first query built every presentation in the register
  (35,045) for each brand row: acetaminophen's page took 50 s. Fetching presentations once for
  the page's products took it to 0.3 s. The register-wide subquery is not usable inside a
  correlated query.
- **Not done, by decision.** Per-medicine pages are not in the sitemap (about 2,000 static lines
  for a demo); they are crawlable from the browse page.

### Follow-ups to the Medicines release (2026-10-27)

- **Renamed.** The patient's own list is "My list", so it never reads as part of the public
  Medicines section beside it in the menu.
- **Paste.** A dose stuck to a name ("Paracetamol500mg") is read: the parser tries a word's
  letters alone, but only after the whole word, because 26 registered brands end in digits
  (Para500, Atorvax20) and must stay themselves. The box now says, before a paste, that any
  layout works and that abbreviations such as PCM are not read.
- **One combination on its own is checked.** Alaxan alone used to check nothing, though its maker
  combined two ingredients. A lone single medicine is still not checked.
- **A false all-clear caught before it shipped.** The patient list's check route answered nothing
  for fewer than two medicines, on the server; with the website now showing a lone combination's
  findings, Alaxan alone would have read "No interaction is recorded between the ingredients of
  this medicine" for pairs nobody looked up. Found while planning the next feature, fixed with a
  test that failed first, and released together with the change that exposed it.
- **Emulgel.** The importer reads "Emulgel" as a gel for the skin; a plain gel stays route-unknown
  (cervical, oral and lubricating gels exist). A diff of all 26,029 products before and after the
  rebuild changed exactly one: the Philippine Voltaren Emulgel, from plain to topical diclofenac.
  Cloud SQL then matched local on every reference table.

### Professional access and the admin page (2026-10-27)

- **Wider, by the owner's decision.** Doctors and nurses check interactions before prescribing or
  giving medicines, so the professional tier is open to doctors, nurses and pharmacists, each by
  PRC licence. The report stays pharmacist-focused; the internal name `pharmacist` is kept.
- **Verification by hand, made fast.** No public PRC API exists, so a person still checks each
  licence, now on an admin page only the owner can open (the API's 403 is the control, the menu
  a courtesy): pending applications with a link to the PRC's register, approve, reject with a
  reason the applicant sees, revoke. A count of waiting applications sits in the menu.
- **A decision outranks a work-email domain, for good.** Two security reviews during the build
  found ways round a revoke: applying again cleared the decision, and deleting the account and
  signing up again reopened domain approval. Both were fixed with tests that failed first; the
  second needed a small table of one-way email fingerprints (+tag aliases included) that outlives
  the account, which the privacy notice now states. A third finding made a decision and its block
  one transaction.

### Combination names (2026-10-28)

- **Why.** A prescription says "Co-amoxiclav 625mg TID", and MedGuard read nothing: no drug or
  brand is called that. The owner asked for combination names to work like a brand, since most
  medicines patients take are combinations.
- **What.** Eleven British Approved Names for fixed combinations (Co-amoxiclav, Co-trimoxazole,
  Co-codamol and eight more), each stored as the set of DDInter drugs it names. A name resolves
  after a drug's own names and before brands, as one entry holding its ingredients, so it is
  checked exactly as a combination product is: "Amoxicillin + Warfarin, via Co-amoxiclav +
  Warfarin", and the same-ingredient finding when Amoxil is entered beside it. Search, paste,
  Check, Compare, the Medicines search, the patient's list and the MCP tools all know it.
- **No guess.** A name is listed only when every ingredient is exactly one DDInter drug; four
  were left out for that reason (Co-beneldopa, Co-fluampicil, Co-magaldrox, Co-phenotrope). The
  import fails rather than store a name whose ingredient matches no drug or several.
- **Personal data.** The patient's list gained a third kind of row, a combination name, with its
  label still never free text. A name that later leaves the list stays on the shelf and its check
  reports it as not in the reference data, never as an all-clear.

### Two known issues fixed (2026-10-28)

- **Compare's "same drug class".** It compared only the one class each card shows, so
  dexamethasone and prednisolone, both H02AB glucocorticoids, read as different medicines. It
  now compares every therapeutic class the drug carries, leaving out the route groups (topical,
  eye, vaginal) the duplication check already leaves out, so two NSAIDs are never one class for
  being creams too.
- **Isosorbide.** Earlier notes guessed that DDInter's Isosorbide was the osmotic diuretic. DDInter's
  own page and its Major rows (the PDE5 inhibitors, riociguat) show it is the organic nitrate, so
  its class was right. Only its cached RxNorm identifier was wrong (the mononitrate's), which left
  the formulary's "Isosorbide 5-Mononitrate" unmatched. A worked case for the report: a suspicion
  recorded in a spec was checked against the source before anything was changed.
- **Figures that moved.** Regenerating the formulary names after the fix also picked up names for
  drugs DDInter's website added on 2026-10-24: 214 formulary names (was 205), 279 search aliases on
  232 drugs (was 270 on 223), 479 formulary drugs (was 474), and two more Singapore products
  (Betadine, through "Povidone Iodine"). The provenance appendix's 2026-10-21 measurement stays as
  dated; re-run `db/pipeline-stats.js` before quoting current figures.
- **Live the same day.** Main 10dcee3: Cloud SQL rebuilt and fingerprinted equal to local, then
  the website, then API `medguard-api-00018-bps`. Checked live: Dexamethasone and Prednisolone
  both carry H02AB, and Isosorbide mononitrate shows its formulary listing.

### Account page, plain text, and one class rule (2026-10-28)

- **Professionals could not delete their account.** Deletion lived on My list, which the menu
  hides from professionals (so they are never invited to record a customer's medicines there).
  Every signed-in account now has an Account page with professional access and deletion, and an
  approved one is told so (with the profession) instead of being invited to apply again. Found
  by the owner testing the approval flow, not by any test.
- **The website's text was rewritten in plain words, and the rewrite found false statements.**
  Privacy and Terms showed today's date as their revision date; About quoted coverage figures
  from before the website's drugs were added (now 97.1% with a generic, 68.9% with a brand);
  Privacy said every data route needs a sign-in, though Compare and Medicines are public; the
  sign-up note said only an email is kept; Home sent a patient towards the checker; sign-in
  showed Firebase's raw error codes. A worked case for the report: copy is a claim about the
  system and needs checking against it like code.
- **One spacing scale** (4 to 96px) replaced about 30 ad hoc values, and destructive actions
  (deleting an account, rejecting or revoking access) got a red button.
- **One route-group list.** The display-class rule kept its own copy of the ATC route groups
  that the duplication check skips, and both lacked WHO's other "for topical use" groups (C05A,
  C05BA, R01A). Dexamethasone was shown as a haemorrhoid preparation and diltiazem as a muscle
  relaxant; 14 drugs changed class once the rule read the shared, completed list.
- **A medicine page is found by any of its names** (/medicines/paracetamol is Acetaminophen).
- **Live 2026-10-29.** Cloud SQL rebuilt and fingerprinted equal to local, then API
  `medguard-api-00019-b9h`, then the website. Checked live: Compare says Dexamethasone and
  Prednisolone are "both in Glucocorticoids", /medicines/paracetamol opens Acetaminophen, and
  Privacy reads "Last revised 28 October 2026".

### The Philippine register harvested again, with its details (2026-10-30)

- **Why.** Pharmacists asked for a page per brand. The FDA portal's search feed already carried
  each registration's manufacturer, country of manufacture, importer, distributor, trader,
  packaging and a link to its FDA-approved package insert or patient leaflet; the first harvest
  dropped them. Keeping them needed a second harvest (2,587 search terms, about 22 hours from
  first start to finish; it stopped three times and resumed from its progress file each time).
- **What came back.** 33,609 registrations (32,627 on 2026-10-22): 1,047 new, of which 3 were
  issued after the first harvest and 1,044 were found by the 374 extra search terms (mostly
  vaccines and biologics); 65 gone, 64 of them expired in between. A manufacturer is on 33,547,
  packaging on 33,332, and 6,689 registrations (19.9%) link a package insert or leaflet,
  against 23% in a 12-generic sample. MedGuard links those documents and never reads anything
  out of them: they have no fixed sections, and some are scans.
- **Figures that moved.** Philippine products 19,982 on 829 drugs (was 19,707 on 796); held back
  4,478 in all (was 4,025); Philippine supply classes on 748 drugs (was 712); brand coverage
  69.2% (was 68.9%).
- **A test that pinned a register's count.** The medicine page test expected 416 paracetamol
  products in the Philippines and found 414. The register explained it: three registrations
  expired on 28 October (Biodol Plus, Gopara 125, Gopara 250) and one brand was new (Flufiz 500).
  Likewise 371 combinations, not 370: Bioflu Sip was registered on 14 October. A count pinned to
  live register data moves with every harvest, so each change was traced to the register before
  the number in the test was changed.

### Each page does one job (2026-10-31)

- **Why.** The owner, after using the site: "a lot of the pages do too much that it is confusing."
  An audit of every page (`docs/audit/2026-10-31-page-audit.md`) found where: Compare, the
  medicine page and the brand page all answered "what is this medicine?"; the menu put the
  public pages before the professional's main tool; a medicine page showed everything at once
  (Hydrocortisone listed nine drug classes before its first product, a screen and a half down on
  a phone); the Medicines list opened with 47 filter buttons. Usability evidence from walking
  the product, not from the data.
- **What changed** (spec `2026-10-31-page-reorganisation-spec.md`, owner-approved): the menu is
  grouped, tools first; Home leads with a search that opens a medicine's or a brand's page;
  Compare compares two; the Medicines list puts its search first and browses by letter or body
  system, one at a time; a medicine page shows one class and a row of jumps down the page.
- **Two defects found by the audit, both about the negatives.** Compare showed a name matching
  several products in the red failure strip, and a failed request as "We couldn't find that
  medicine", an answer about the data that was really a failure; both now follow the rule that
  amber is "not looked up" and red is "failed". And Check filled a pasted "Aspirin" as
  "Acetylsalicylic acid", against the rule that a medicine shows the name it was found by.
- **Scoped out, with reasons:** the name a medicine page is titled by ("Acetaminophen", not
  Paracetamol) needs a site-wide naming rule; telling which registration is the tablet may need
  the form stored per registration. Demo constraint: 14 November 2026.

### The formulary record (2026-10-31)

- **Why.** The pharmacists asked for the formulary's history. The November 2022 list, read
  from its PDF, and the September 2026 release could not answer it by comparison: no matched
  drug is in 2022 only, and of the 49 drugs only 2026 lists, 21 are route variants a names-only
  list cannot hold and 8 are 2022 names that matched nothing ("Calcium", "Zinc"). "Not in the
  November 2022 list" would have been false on many pages. Comparing names gives an answer
  that looks like data and is an artefact of matching.
- **What was built** (spec `2026-10-31-formulary-record-spec.md`, owner-approved): a dated
  record from the documents themselves. Eleven DOH Department Circulars, read by hand, added
  25 medicines between the two editions, each recorded with the date printed on it and its
  link. A medicine page says "Added to the Philippine National Drug Formulary by DOH Department
  Circular 2023-0169, dated 11 April 2023.", or that both editions list it, or keeps the plain
  line. A Formulary page lists the changes and every name in either edition.
- **Evidence of method.** Dates were read from the circulars, and where secondary sources
  disagreed the circular won: DC 2024-0498 is 11 December 2024, not 22 November; rotavirus
  vaccine's original circular could not be found (its amendment says 8 February 2024,
  PhilHealth says 11 January), so it is left out rather than dated from either. Levonorgestrel
  is left out because the 2022 list holds it inside the combined pill. A test on the stored
  names found one 2022 misspelling the corrections missed ("tromethamol", in lower case).
  The import refuses to write if a recorded medicine is not a September 2026 name or matched
  another drug than the record expects.
- **Scoped out:** new strengths and forms of listed medicines (owner, 2026-10-30), and the 7th
  edition and older.

### The UI redesign (2026-11-02)

- **Why.** The owner read every page as AI-generated or as a framework. The audit
  (`2026-11-01-ui-audit.md`) measured why: 41 distinct font sizes, three typefaces with overlapping
  jobs, page titles in three unrelated sizes, and the page furniture of a generated site, such as
  capitalised labels over headings, text strung on middle dots and arrows on buttons.
- **What changed.** One type family, Atkinson Hyperlegible Next, chosen because look-alike letters
  cannot be confused, which matters for medicine names, and its Mono only for codes. Six text sizes.
  A highlighter-pink accent that marks what the reader is looking for, and never a finding: colour
  stays a clinical signal first. Each page's layout came from a reference for that kind of page
  (GOV.UK's search-first structure for Home, the BNF and NHS for a medicine, NHS A to Z for lists,
  a comparison table for Compare).
- **Rules that hold themselves.** `style-rules.test.js` fails the build on an off-scale size or
  margin, a capitalised label, an arrow on a control, a middle dot between phrases or a retired
  class, across every file, so the system cannot drift unnoticed.
- **Designed states, and what they found.** Loading, empty, failed, too many lookups, offline and
  not found are each one component with one set of words. Building them exposed two pages that
  showed an empty list when the data could not be read ("Nothing recorded", "Nothing waiting"), which is
  the same class of error the three negatives exist to prevent, and raw limiter and browser text
  reaching readers. A demo room shares one network, so "Too many lookups" had to be readable.
- **Evidence of method.** A browser pass at 1280 and 390 measured every route: no sideways scroll,
  including a real 98-character brand name, and every page title at one size and height. It also
  caught what the tests could not, because they do not load the CSS: placeholder text at 38%
  opacity, under AA, where the framework's stylesheet overrode the fix; a single-ingredient brand
  sending a one-item list, which hid Compare's class row; focus removed from the drawer's rows.
- **Scoped out.** No API, database, MCP or agent change. The report's own screenshots predate this.

### Philippine names on Check (2026-11-02)

- **Why.** Check titled a medicine by the name it was picked by, so an ingredient nobody typed fell
  back to DDInter's: "Acetaminophen is in Biogesic and Neozep", on a tool built for Philippine
  pharmacies, where the formulary and the boxes say paracetamol.
- **What changed.** One small public route gives the hand-checked list of 17 names, and the website
  shows them wherever it names a medicine the reader did not. DDInter's pair stays beneath a finding,
  so the source's own name is still on the page.
- **Why it cannot affect a finding.** It is display only: lookups, links and keys stay on DDInter's
  name, and a failed load leaves DDInter's names on screen. The MCP and the agent are unchanged.

### A combination's strengths beside its ingredients (2026-11-02)

- **What was wrong.** Alaxan's line read "Paracetamol + Ibuprofen; Philippines: 200 mg/325 mg Tablet".
  The register lists it as "Ibuprofen + Paracetamol" at those strengths, so the line read as paracetamol
  200 mg. Each half was true; only side by side did they mislead. It affected 1,903 Philippine
  presentations on 1,622 products, measured locally on 2026-11-02.
- **Why not pair them.** The register's own order cannot be trusted: Saphdecon's says paracetamol 25 mg.
  Pairing stays NULL unless another register confirms it, so the fix is in how the text is shown.
- **What changed.** The line beneath a combination's name gives its form alone. The brand page and
  Compare keep the register's text and say its order may not match the ingredients.

### Two display leftovers from the registers (2026-11-02)

- **One tablet listed twice.** Decolgen has two registrations, "10 mg/2 mg/500 mg" and "2 mg/10 mg/500 mg",
  which pair to the same strengths in another order, and the two strings were listed as two entries.
  Five Philippine products had this, measured locally on 2026-11-02. A paired combination's strengths
  now read by ingredient. Both registrations stay on record, since each is real.
- **Singapore's "&&".** HSA's data file joins the amounts of one presentation with "&&", and 408
  presentations on 332 products showed it. It now reads as " + " on the website, and the stored data
  is unchanged.

### Softer controls, after the owner's review of the live redesign (2026-11-02)

- **What the owner said.** The accent was underused and looked wrong under the menu, the black
  selected filters and the outlines caught the eye too much, corners were too sharp, button spacing
  was inconsistent, and `/admin` looked messy.
- **What was measured.** Reject and Revoke were 26px tall with no padding beside a 43px Approve,
  because the danger classes sat outside the shared button rule; fields were 52px against 44px
  buttons; and a framework field showed no focus ring at all, against the page's own rule.
- **What changed.** One selected look in soft pink, thin grey edges, a small scale of corners, one
  height for buttons and fields, an eye icon for passwords, and `/admin`'s decided people in one
  table. Tests now hold corners, outlines and button sizing.
- **Form errors.** Sign-in and sign-up rules ran but showed nothing: `hide-details` hid the words and
  the outline's own rule hid the red, so pressing Sign in with a mistyped address did nothing at all,
  on the live site too. Every form now says what is wrong beneath the field and takes the reader there.
  Found only by pressing the button in a browser; the tests stubbed the framework's fields, so a test
  file now mounts the real ones.

### Icons, and one sentence taken out (2026-11-03)

- **The sentence.** The owner asked that the pages stop saying "None is generated advice". They still
  say every severity is looked up in published DDInter 2.0 data, and the lookup is unchanged: only the
  sentence stating what a severity is not went, in four places. On the Privacy page the owner kept the
  point in other words: "MedGuard does not give medical advice."
- **Icons.** Actions an icon says plainly are now the icon alone, with their words in a tooltip and for
  screen readers: remove, add another medicine, edit, dismiss, the pager's arrows. Consequential actions
  (Approve, Reject, Revoke, Delete) keep their words, with an icon beside them.
- **Text areas.** The softer-controls release changed the fields' padding, which moved the framework's
  fade over the first line of Contact's and Ask's text areas, so it read half faded, typed text included.
  The owner spotted it on the live site. The fade is now off, and the paste box lost its ruled lines, so
  all three text areas look alike.
- **Caching.** Firebase matches a header rule before its rewrites, so the no-cache rule on `/index.html`
  never reached a deep address: `/contact` was kept for an hour, and one release looked undeployed to the
  owner. Every page now revalidates and only hashed files are kept. A tab left open across a release
  loads the new build when a link's chunk has gone. Both were tested on a preview channel.
- **Server-side validation.** Each route already had a schema, and the gaps were found by trying inputs:
  a question of spaces passed and spent a billed model turn; a licence of "none" or of spaces was stored;
  a NUL byte or an oversized number was a 500; and a refusal reached the reader in the validator's words
  ("body/licenceNo must NOT have more than 20 characters"). The server now trims first, refuses these with
  plain words, and names the field, which the form shows beneath it.
- **Reference chat.** The owner disliked the name Ask and wanted chat reachable from any page, and asked
  where its history was. It is now a button on every page for professional accounts. A saved history was
  weighed and left out: a question describes the person at the counter, so saving it would hold a third
  party's medication record, the reason the pharmacist-managed patient table was rejected. The conversation
  stays on screen until it is cleared, the tab closes or reloads, or the user signs out. The panel looks
  like a familiar chatbot, at the owner's request. The Privacy page had never said that a question goes to
  Google's Gemini model to be answered, found while building this, and now does.
- **What the agent will and will not answer (2026-11-04).** The owner asked whether "what medicines are
  good for fever?" was refused too strictly. It was refused correctly for a reason worth stating: nothing in
  the data records what a medicine is for, and a class or body system cannot stand in (paracetamol is filed
  under Nervous system beside morphine). Relaxing the rule alone would have been worse than refusing: the
  model would name medicines from memory, look them up, and the answer would be marked as checked. So the
  rule stayed and the agent's reach grew: it went from five tools to ten, covering everything else MedGuard
  holds, and lists are alphabetical with no product counts so that nothing reads as a recommendation. A
  published "may treat" list (MED-RT) was weighed and left out. Worth reporting as a limit of the grounding
  measure: `grounded` says a lookup happened, not that each claim came from one.
- **Follow-up questions (2026-11-04).** Each question used to be answered alone, so "what about the second
  one?" failed. The website now sends up to three earlier turns with a question, still storing nothing. The
  risk worth reporting is that an earlier answer sits beside the tools as text the model could repeat without
  a lookup. The instruction says it is not a source, an unverified answer's text is never sent, and the
  evaluation includes a deliberately wrong earlier answer that the lookup has to overrule. The earlier turns
  cost extra on every model call in the turn, so the API caps them.
- **Grounding evaluation of 2026-11-04.** 34 questions on `gemini-3.6-flash` against the local stack and
  database, results in `medguard-agent/grounding-results-3.6-flash-2026-11-04.json`, no request failed. 28
  answers had a lookup behind them and all 6 questions that should be refused got the fixed sentence with no
  lookup, among them the fever question and asking again for it after a refusal. The run's own summary says
  "grounded 28/29", since the dose question was still counted as an answer, and it flags question 24 for
  saying "substitutes", which was the model saying they are not. Both scoring faults are fixed since. Every
  answer was read by hand and its specifics re-asked of the tools: one small fault, question 25 explaining
  the filing as "secondary respiratory indications", which MedGuard does not record. The deliberately wrong
  earlier answer was overruled. This run posted to the agent directly, so the website's and the API's part in
  a follow-up was not part of it. The report's protocol document (in `docs/report/`) still says 15 questions.
- **After that evaluation (2026-11-04).** Question 25 was asked again once the skill had its new sentence,
  results in `medguard-agent/grounding-results-3.6-flash-2026-11-04-q25.json`: the right total of 44 from a
  lookup, and no mention of indications. The release went live the same day (main ed8f232, PR #94). Before the
  website went out the deployed agent was asked two real questions, since only a real question shows a skill
  file reached the image. The fever question got the fixed sentence with no lookup. Warfarin's formulary, forms
  and strengths in the Philippines loaded `medicine-records` and matched the public record: four brands, tablets
  of 1, 2.5 and 5 mg, prescription, both formulary editions. A follow-up through the website and the API was
  first tried on the deployed stack on 2026-11-05, with the demo account, and passed.
- **Testing signed in on the live site (2026-11-05).** With the demo account on the deployed stack: a wrong
  password, Check, the paste box, a chat question and its follow-up, Clear and sign-out. The follow-up sent its
  earlier turn, looked the pair up again, and its level matched DDInter's file. The same run found what no test
  had: the chat showed the model's Markdown as written (`**critical**`), and 22 of the last evaluation's 34
  answers held some. Every chat test had stubbed a plain sentence, so none used what the model really writes. A
  small renderer now makes elements of it, never HTML, and was run over all 34 recorded answers. A real iPhone,
  real `/admin` and Apply are still untested.
- **Chat sessions (2026-11-05).** The agent opened a session for each question and never closed it, so the
  question, its earlier turns and its tool results stayed in the instance's memory until the instance stopped,
  while the docs said nothing was kept. Nothing was written to disk and no user was named on it. Each session is
  now deleted when its turn ends, including a failed turn. A test holds that with ADK's real runner and session
  store and a stand-in for the model, so it bills nothing. What Google itself keeps of a question is a separate
  matter, still to be checked before the report describes it.
- **FAQ (2026-11-04).** A public page, at the owner's request, that says in plain words what the site does and
  does not do, including why the chat will not name a medicine for a symptom.
- **Meta tags (2026-11-04).** Until now a shared link showed a title and nothing else. A link preview's crawler
  runs no JavaScript and every address serves one file, so a shared link has one preview for the whole site,
  while Google, which runs it, reads a description and a canonical address per page. Firebase answers 200 for
  every address, so a page that is not found marks itself noindex, the approach Google's JavaScript SEO guide
  gives for a single-page app. It went live on 2026-11-05 (main b83e078, PR #100, the website only). The tags
  were read from the live site as a crawler and in a browser, and the owner shared a real link and saw the
  preview work. A preview can only be judged in the app that fetches it.
- **Phones and tablets (2026-11-04).** Feedback that the menu looked heavy led the owner to say the site felt
  odd away from a desktop, which they rarely use, so they asked for research and mockups before any code. The
  research was Apple's and Android's guidance and NN/g's studies: on a phone, people used a hidden menu in 57%
  of cases and a visible one in 86%. So a phone got a tab bar and rows to the edges, and a tablet the desktop's
  menu. Medicines' list used to start below the first screen and now starts on it. The desktop was held still
  and measured: 13 public pages sat in the same positions as the live site at 1440px. It went live the same day
  (main 817a500, PR #97, the website only) and was looked at on the live site at 390, 768 and 1440px. Device
  emulation is not a phone. On 2026-11-05 a real iPhone, a friend's, showed Home, Sign in, Medicines, Formulary and
  Compare without fault in the owner's screenshots, but no one signed in, so a real sign-in on a phone is still owed
  before the report describes that as tested. Spec: `docs/audit/2026-11-04-phone-tablet-spec.md`.
- **Box photos (2026-11-05).** A user asked for medicine photos, and the owner's reading was that they want
  to recognise the box. A photo belongs to one registered box, not to a generic or a brand, because Paracetamol
  covers many boxes and Biogesic alone has 11 registrations. MedGuard held no images: the Philippine FDA data has
  none, DailyMed's are US print artwork, and Wikimedia Commons had a real photo for one of ten brands checked.
  Pictures from pharmacy, shop or manufacturer sites need their owner's permission, and AI-generated images were
  ruled out outright, so the photos are of real boxes, each credited beside it and captioned as an example.
  Phase 1 is the administrator's: a table keyed by registration number, images in a Firebase Storage bucket only
  the API writes to, and a page to add, replace and remove them. The browser re-encodes each photo, which also
  drops a phone's location data. The list is kept apart from the product record so nothing reaches the model.
  Whether the artwork on a box needs permission is a question for the supervisor, and the code cannot settle it.
  **Where the photo sits on the Brand page.** Left is the more common layout, and the owner asked about it. Nielsen
  Norman Group's advice (Harley, 2015, nngroup.com/articles/mobile-list-thumbnail) is left when the image is essential
  for choosing and right when it is secondary or some items have none. DailyMed, the closest real example, uses left
  with a "Package image not available" tile. The owner chose right, since the target is 20 to 50 photos and most boxes
  will have none, which keeps the words on one edge with no empty column. The evidence is limited: that article is
  expert judgement about phone screens, not a test, the choice applies from 960px wide, and no study comparing the two
  in a list like this was found. Left becomes the better layout if most boxes come to have a photo.
  **A fresh review found what 854 passing tests had not.** Until then only the author had reviewed the code. A separate
  reviewer, given the plan and the diff but none of the session, found three faults: refused uploads never reached the
  rate limit, picking another brand during a save called a saved photo a failure or filed it under the wrong brand, and
  a long credit stretched a 320px phone page to 1,078px. Each was reproduced before it was fixed. The review also led
  to the plan's sideways phone photo being tried near its stated size, at 11 MB rather than 329 KB.
- **The admin area (2026-11-06).** The administrator signs in to decide applications and to add box photos, and
  both sat behind the account menu, then Admin, then a link. The owner asked for an area of its own, with the
  site's menu left alone. Its pages are reached from a side panel inside the admin pages only, and it opens on an
  Overview that lists what needs doing, each thing with its button, rather than a page of figures.
  **An icon rail against the advice.** NN/g advises keeping icon labels visible at all times, and says collapsing a
  side menu to icons "is not a recommended strategy" on a site used now and then (nngroup.com/articles/vertical-nav,
  nngroup.com/articles/icon-usability). The owner still wanted a panel that shrinks to icons, and chose 72px after
  seeing 56 ("too thin"), 64, 72 and 80px. Three things answer the advice: the panel opens with its words, on a
  tablet too, and only collapses when asked; a collapsed icon shows its name in a tooltip on hover and on keyboard
  focus, never on hover alone; and each name stays as the link's accessible name. It opens and closes on its button
  only, because a panel that grows under a passing pointer covers the page. Material 3's collapsible rail and
  GitLab's remembered sidebar are the nearest published patterns. On a phone there is no panel, only a row of the
  four page names, since NN/g finds 4 or 5 choices are better shown than hidden.
  **No age on the waiting count.** A count with the oldest application's age was considered. The data keeps only a
  person's first application date, which a re-application keeps, so someone who applied again today would read as
  weeks old. The owner chose the count alone over changing the API.
  Spec: `docs/audit/2026-11-06-admin-area-spec.md`.
- **Work-email domains from the website (2026-11-06).** A verified email on a listed domain gives professional
  access without a licence check, so on 2026-10-27 the owner had kept "a wall": the database refused to let the API's
  own login write the list, and domains were a command-line task. After the admin area went live the owner asked to
  manage them from the website, with no single click able to change who is a professional. A new domain is saved as
  a draft, Publish makes it live and Unpublish takes it back, each behind a dialog that says how many accounts it
  affects, and Delete is a separate action for a domain that is not live.
  **The wall was lowered, not removed.** The API's login now writes the table, and the table's own CHECKs refuse a
  public mail domain (gmail.com and 18 others) or anything that is not a domain, whatever the API sends. A fault could
  still publish an ordinary domain, which is the same trust the administrator's account already holds when approving
  an application.
  **Unpublishing takes back exactly what the domain gave.** The first sign-in on a listed domain writes the person an
  approval of their own, so removing a domain used to change nothing for them. Each approval the domain grants is now
  marked with it, and unpublishing removes only marked approvals, returning to waiting anyone who had also applied. A
  first sign-in landing during an unpublish waits on a row lock (`FOR SHARE`) and then sees it; a returning one writes
  nothing, since only that first path may write an approval. Two tests hold an unpublish open to prove both. The second
  was added after a fresh review of the whole branch found that a returning sign-in could write the approval back.
  **A fresh reader caught a case the design missed.** Before handing the spec over, a separate reader planning the build
  found that approvals made from the command line before 2026-10-27 also have no decision date, so "no decision date"
  alone would have taken access from people the owner had approved by hand. Only plain domain approvals, with no
  licence number, were marked at release; an approval with a licence and no date counts as a human one and is never
  taken back. Spec: `docs/audit/2026-11-06-email-domains-spec.md`.
- **Google sign-in came back (2026-11-07).** On 2026-10-26 Google's Safe Browsing flagged the sign-in page as
  phishing: a Google-branded button that could not work, because the provider was still switched off, on a free
  Firebase address. The button was taken off rather than argued with. Once the provider was on, the owner asked for it
  back on both Sign in and Create an account, with one line beneath it: a Google account gets a medicine list, and
  professional access needs an email and password, the rule the API has enforced since the two tiers began. The
  privacy notice now says Firebase also keeps the Google account's name and picture, which MedGuard does not use.
  Whether Safe Browsing accepts a working button is checked after the release.
- **Photos sent by professionals (2026-11-14).** On 2026-11-05 the owner wanted other people to be able to send box
  photos, "but only pharmacists or anyone with a PRC", with a limit on sending and a review of every photo; Phase 1
  was the administrator adding them alone. On 2026-11-14 the owner asked how other people contribute photos, and for a
  plan to be written and run (`docs/audit/2026-11-14-photo-contributions-plan.md`). A professional now sends a photo
  of a Philippine or Singapore box from its Brand page, ticking that they took it, that it shows no patient's details
  and that MedGuard may show it. It waits, private, in the same storage bucket under a path the bucket's rules never
  serve, until the administrator approves or rejects it on Box photos, where it can be shown larger so the number on
  the box can be read. Approving publishes it as if the administrator had added it, credited "Photo: MedGuard
  contributor", with the administrator recorded as the uploader, so a published photo names no sender. A rejected
  photo is deleted before the rejection is recorded, because a photo of a dispensed box can show a patient's label; if
  the delete fails the photo keeps waiting and the administrator is told. The sender sees what became of each photo,
  and any reason given, on their Account page.
  **Who may send.** Only an account whose application is approved, whose PRC licence number is on file, and whose
  approval is a decision the administrator recorded, which dates it (`decided_at`): on `/admin`, or with
  `db/approve-pharmacist.js`, whose decisions have been dated since 2026-10-27. The professional tier alone is
  not enough: a work-email domain grants it with no licence check, and the reviews of the commits found that such an
  approval can sit on a row holding a licence number the applicant typed and nobody checked, and that an approval made
  with `db/approve-pharmacist.js` before 2026-10-27 has no date either. Those accounts cannot send until the
  administrator decides them, on `/admin` or with the script. The shared demo login is refused by its domain, whatever
  its row says, and patients cannot send. Sending is also limited: one photo waiting per box, none for a box that
  already has one, and by default 10 a day for an account and 5 a minute.
  **What happens to a sender's data.** MedGuard keeps which account sent which photo, the date, the decision and the
  reason. A published photo never names its sender; the administrator sees the sender's name, profession and licence
  number while it waits. The server strips the photo's EXIF, XMP, IPTC, comments and any JFIF thumbnail before storing
  it, in the header and between the scans of a progressive JPEG, and keeps nothing after the end of the image, because
  a crafted upload would otherwise keep its GPS position, or a phone's appended video, which a reviewer looking at the
  picture cannot see. The final review of 2026-11-14 found that the first version of the stripping copied everything
  after the first scan unchanged, so metadata or an appended video after the image's end would have been stored; it
  was corrected before release. Deleting an account deletes its waiting photos and their rows; a photo already in use
  stays, credited to no one by name. The Privacy page says so.
  **Two changes to Phase 1 came with it.** The publishing function no longer deletes the photo it replaces; its caller
  does, once its own write is durable, so a failed approval cannot leave a row naming a deleted image. And Remove
  deletes the image first and answers 502 if it cannot, where until now it answered success with the image still
  public at its address. They are rulings 1 and 4 of the plan. The new administrator routes also check who is asking
  before they read the request, so a stranger learns nothing from a 400; that is a rule for the new routes, ruling 5.
  **Released 2026-11-14** (main 8f06227, PR #122; Releases in `deployments.md`). What follows was written before
  the release and is kept as written; what is still unproven on live is the owner's to do. Before it: built on
  `feature/photo-contributions`, branched from `develop`: nothing was pushed, merged or
  deployed, nothing has been run against the real storage bucket, and it has not been seen in a browser. Owed, each on
  the owner's word: seeing it work on the local stack at 320, 768 and 1440 px, which writes to the real bucket and so
  waits until after the demo; the push and the PR into `develop`; the release, with a Cloud SQL backup and `db:schema`
  first, then the API, then the website; and proof on the live site (the demo account's send answers 403, a real
  professional approved on the real `/admin` can send, a waiting photo's object answers 403 with no credentials and is
  not in `/api/public/photos`, and once the owner approves it it shows on the Brand page). Whether the artwork on a
  box needs permission stays with the owner's supervisor, as on 2026-11-05.
- **A sender can take a photo back, and a photo does not outlive the licence (2026-11-14).** The plan left two
  questions open, and the owner decided both on the day: do what comparable contribution sites do. An optional
  contribution can be taken back, so a sender can withdraw a photo that is still waiting, from their Account page, and
  it is deleted at once, image and row. A reviewed photo cannot be withdrawn, because a published one no longer names
  its sender. And a photo waits on the strength of a checked licence, so it does not outlast it: when the
  administrator rejects or revokes a professional's access, their waiting photos are rejected, with the reason
  "Professional access ended before this photo was reviewed.", and their images are deleted. Published photos stay.
  Both are data minimisation: a dispensed box can show a patient's label, and a photo is kept no longer than the
  reason for keeping it holds.
  **Two limits, stated.** A withdrawn photo's row is gone, so it no longer counts toward the sender's daily allowance;
  the burst limit on sending bounds a send-and-withdraw loop, and keeping the row would need a new status and a schema
  change. And the command-line script has no storage access, so a revoke made with it leaves the waiting photos for
  the administrator to reject on `/admin/photos`; the script says so.
- **A failure never reads as an answer, and sign-out takes the last person's data with it (2026-11-24).** The owner
  asked for the three error-handling bugs of the 13 November audit to be fixed, and for every one like them. Found and
  fixed, each with a test that fails without the fix:
  - Both clients, the MCP server's and the website's, read an unreadable answer as `{}`, so a 200 from anything but
    the API was an empty result (no interaction) and a 404 from a proxy or a wrong address was "not in the reference
    data". Now only the API's own `{ success }` envelope is an answer; anything else is a failure.
  - Signing out left the last medicine list and the last Check in memory for the next person at a shared screen, and
    an answer arriving after sign-out was still shown. Both stores now empty when the session ends or changes hands,
    and drop a late answer; Reference chat starts afresh for another account.
  - The database pool had no `error` listener, so one dropped idle connection could stop the API; its startup failure
    was logged without the error.
  - A failed search showed "No data available", a failed profile read silently showed a professional the patient's
    site, the admin's box tiles said "No photo yet" when the photo list had failed, and an agent reply with no answer
    showed as a blank one. Each now says it failed, with a retry where one helps.
  - Every signed-in route checks who is asking before it validates anything, swept by one test over every route;
    numbers past Postgres's integer and names of 101 to 200 characters answer the API's 400 rather than a 500 or a
    bare 414; every website request times out at 90 seconds.
  **Not released.** Merged into `develop` (PR #128). Left as they were: Account's list of sent photos
  stays silent when it cannot be read (a tested decision), and the 13 November audit's `decide()` race, the domain
  sign-in overwriting a typed institution, and the route-variant pairs are not error handling; the next entry fixes
  the first two.
- **A code audit against best practice, and its fixes (2026-11-24).** The owner asked for a full audit and then for
  every finding fixed. Each fix has a test, and the database ones were run against the real local database:
  - **The professional tier.** An administrator's decision now lands only on the application the page showed: an
    applicant who re-applied with another licence number, name or profession after the page was read is refused with
    409 and the list is read again, where before Approve granted the tier on details nobody checked. A work-email sign-in no longer
    replaces the workplace an applicant typed with the domain's name. The public mail providers a domain can never be
    gained 15 names (outlook.ph, hotmail.co.uk, pm.me and others), in the code and in the table's CHECK.
  - **Security headers.** The website refuses to be framed by any site but its own two hostnames (Firebase sign-in
    frames one in the other), so another page cannot steer a signed-in person's clicks, and sends `nosniff` and a
    referrer policy. A full Content-Security-Policy is still to do.
  - **Running it.** The API finishes requests in flight when Cloud Run stops it, rather than dropping them (and a chat
    turn already paid for); refused requests are logged as info, so a real failure is no longer buried among them;
    a signed-in request writes the account row only when something changed or hourly, not every time.
  - **Smaller.** Typed `%` and `_` are searched as themselves, not as wildcards; a Compare link whose medicine cannot
    be read for an outage says it failed instead of leaving the field empty; the admin writes have route-level tests
    of their success; in-range dependency updates, which took the API's advisories from 7 to 6 (the 6 left are inside
    Firestore, which firebase-admin pins and the API never loads).
  - **Left, stated.** Two medicines added at the same moment can take a list to 26 of 25: harmless, since the check
    refuses over 60 ingredients itself, and marked in the code as a shortcut.
  **Not released.** The CHECK change needs `db:schema` on Cloud SQL with the next API release.
- **The last three open items: a content security policy, route variants, and a misspelling (2026-11-24).**
  - **A Content-Security-Policy.** The built website now says where it may load code, styles, fonts and images from
    and whom it may talk to: its own files, Google sign-in, Google Fonts, the photo bucket and its own API. There is no
    inline script, and nothing else can load or be sent anywhere. It is a `<meta>` tag only the production build adds,
    not a Hosting header, because a header would also reach Firebase's own sign-in pages, which the policy does not
    describe. Checked in Chrome against a build pointed at a local API: a medicine page, a refused sign-in and the
    Google popup, with no violation reported.
  - **A medicine is never paired with its own route variant.** DDInter lists a medicine once per route, so typing
    "Timolol" reached Timolol and Timolol (ophthalmic), and Check reported "Timolol + Timolol (ophthalmic)" as a pair;
    123 names do this, steroids and phenylephrine among them. Drugs one typed name reaches are now one medicine: never
    paired with each other in a check, and never listed as one of that medicine's interactions. Typed apart, as two
    names, they are still paired, since then the user combined them.
  - **A misspelling is said to be outside the data.** Check's list takes only names MedGuard holds, so "Amiodipine"
    could never be added, but the list said only "Type to search…". It now says the name is not in the reference data
    and cannot be checked, once the search for exactly what was typed has answered. The demo run sheet's stop, which
    promised an amber strip that never appeared, was rewritten to show this.
  **Released on 2026-11-24** with the rest of that day (main f34e0c8; `docs/audit/deployments.md`). The grounding
  evaluation ran first (`grounding-results-3.6-flash-2026-11-24.json`): 28 of 34 grounded and the other six the fixed
  refusal, as on 4 November; Q17 now lists both Neozep products' findings without asking which one is meant.
- **The model changed to gemini-3.5-flash (2026-11-30).** On the new GCP project `gemini-3.6-flash` is not served
  (404), and the free-trial billing account refused every Gemini request carrying tools (403) until the owner moved
  it to paid. The grounding evaluation ran against the live agent (`grounding-results-3.5-flash-2026-11-30.json`): 27
  of 28 lookup questions grounded and every severity faithful, the six refusals the fixed sentence; the 28th, Q33,
  failed once on a Gemini 503 and on a single retry looked warfarin + metformin up again and corrected the earlier
  turn to caution (`-q33.json`). Report 5.5 now names 3.5-flash and Table 7 has the run (docs/report 7eadc4d);
  3.6-flash was still 404 on 2026-12-01 and the owner kept 3.5-flash. **Criterion 4 read on 2026-12-01:** no answer adds
  clinical content; brands, ingredients, formulary editions and label text match the database; the boxed warning is
  quoted as published. Q6 and Q14 say MedGuard stores no mechanism, which has been untrue since 25 November (the API
  stores DDInter's, Check shows it, the MCP drops it by design); the agent's instruction and severity skill still say so.
