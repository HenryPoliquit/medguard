# Notes for the report

Running notes for the December report, one entry per change as it lands: what, why, the
figures, and the record that holds them. Plain facts only; the chapters are written from these.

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
- **Not recovered yet.** Neozep Cold Tablet still holds salicylamide, which DDInter's files
  lack; it is re-checked after the website import.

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
