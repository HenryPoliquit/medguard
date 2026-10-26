# Data presentation: Compare, Check and a Medicines encyclopedia

**Date:** 2026-10-26 · **Type:** design · **Status:** draft for the owner's approval. Mockups
(throwaway, not committed): `.superpowers/brainstorm/6209-1792950809/content/`
(`compare-page.html`, `check-page.html`, `medicine-page.html`, `browse-page.html`).

## 1. Why

The product demo is in November, and the data work is done and live (2026-10-25: DDInter's
website pairs, presentations, held-back products, route-aware matching). The owner's next phase
is "better data presentation". In their words, the product "is a bit confusing" because "it
currently limits itself": Compare "does so much that it even manages the brand names", and it
"doesn't show strengths or forms and some details as well". Check "could be improved as well".

The data the website needs mostly exists already and is not shown:
- each product's forms and strengths (`product_presentations`, 35,045 rows) are in the API's
  search rows and product profiles, and no page renders them;
- Compare's card for Biogesic lists all 479 acetaminophen brands, because a brand looked up by
  name returns the drug's profile;
- after route-aware matching, 33 brands (Voltaren, Zovirax) are several different products, and
  the "which one?" list does not show what tells them apart: the country and the form.

**Priority, the owner's:** Compare first, then Check, then Medicines. All three before November.
Each part ships on its own (§8).

## 2. Goals

1. **Compare does one job**: are these two the same medicine? It shows each product's forms and
   strengths and says where they match. No brand lists.
2. **Check says what was entered**: each picked product shows its country, ingredients and
   forms; the "which one?" list shows country and forms; findings link to medicine pages.
3. **A public Medicines encyclopedia**: a browse page of every medicine MedGuard holds and a page
   per medicine with its forms, brands by country, supply class and formulary listing.

## 3. Non-goals

- **No description text on any page.** MedGuard has no published source for one, and writing our
  own would be our words beside published data (owner, 2026-10-26).
- **Check does no second lookup.** It never shows what another form of the same brand would have
  scored (the owner skipped this).
- No change to severities, to the three negatives, or to what Check and the shelf look up.
- No interaction data on Medicines or Compare, ever: both stay public and identity-only.
- No new data source.

## 4. Anti-goals (would make this a failure even if it works)

- **A misstated dose.** A strength attached to the wrong ingredient is worse than no strength.
- **Words that are ours, presented as data.** Every word on a medicine page comes from a
  register, RxNorm, RxClass, DDInter or the PNDF.
- **A medicine page that reads as clinical advice.** It is identity: names, forms, brands,
  registration.
- **Breaking the brand-as-national rule.** Every brand on screen carries its country; the
  Philippines and Singapore are "registered", the US "sold" (`brandHeading`).

## 5. Compare (first)

### 5.1 What it shows (owner-approved mockup `compare-page.html`)

- Two picks, as now (`/api/public/drugs` search, a product by id). A name that is several
  products asks which one, as now.
- **The verdict first**, unchanged in its three words and its logic (`verdictFor`): *Same
  medicine*, *Shares an ingredient* (with "Together, they are two sources of X"), *Different
  medicines*; *Same drug class* stays for two single medicines.
- **Then the strength match**, a plain sentence under the verdict, from the two products'
  presentations: "Both come as a 500 mg tablet." When none match, each side's forms in one line
  ("Biogesic is a 500 mg tablet; Panadol Extra is acetaminophen 500 mg + caffeine 65 mg").
  **A match** (builder's call, recorded, from the review): the same `dosage_form`, the same
  `route`, the same strength for every ingredient, **and neither presentation is modified
  release**. The stored form is coarse ("tablet" covers extended-release and enteric-coated), so
  a label naming a release modifier (extended, sustained, prolonged, controlled, modified or
  delayed release; ER, SR, XR, CR, MR; enteric-coated) never matches and is stated in its own
  words instead. An IV solution never matches an oral one, since the routes differ. Film-coated,
  chewable and effervescent do not change the dose and do not block a match. Unknown route or
  form on either side means no match is claimed.
- **Two cards**, one per pick: the brand; where it is registered or sold; its active ingredients,
  each with its class and a link to its medicine page; the formulary listing (as now); its forms
  and strengths grouped by form, with an "in both" mark on the shared ones.
- **Removed from Compare:** the brand lists by country (`markets`, the 24-chip preview, "All N
  brands"), the country selector that drives them, and the supply chip. The brands move to the
  medicine page. Supply class is recorded per medicine and country (`drug_legal_status`), not per
  product, so on a product card it could be false; it stays on the medicine page (§7.3).
- A drug picked by name (warfarin, not a brand) has no product, so its card shows the medicine's
  identity and links to its page; it has no forms of its own to compare, and the strength line is
  omitted.

### 5.2 One product across countries (builder's call, recorded)

Search returns one row per brand and ingredient set, so the Singapore and US Panadol are one pick
(`country_codes: [SG, US]`). The card therefore lists forms **by country** ("Singapore: tablet
500 mg · US: tablet 500 mg, oral solution 32 mg/mL") and the heading names every country. This
avoids a new search shape and is truthful. The strength match compares across all of a pick's
countries. Today the product profile returns the presentations of `entry.productId` only (one
country); it must return them for every product of that brand and ingredient set, with each
presentation's country.

### 5.3 A combination's strength, matched to its ingredients (owner, 2026-10-26)

The owner chose "match each strength to its ingredient" over showing the register's text. The
three sources state the pairing:
- **PH FDA:** `generic` "Phenylephrine Hydrochloride + Chlorphenamine Maleate + Paracetamol",
  `form` "10 mg/ 2 mg/ 500 mg Tablet": the same order, `+` against `/`.
- **HSA:** `Activeingredients` "CAFFEINE&&PARACETAMOL", `Strength` "65.0 mg&&500 mg": paired by
  `&&`.
- **RxNorm:** the branded-drug name states each ingredient with its strength.

**Rule (the anti-goal in §4):** pair only when the number of strengths equals the number of
ingredient parts, and each part maps to one product ingredient. Otherwise show the strength
exactly as the register wrote it. Never guess. "500 mcg" stays mcg: a unit is never converted.

This is a **data change**: the importers must record each presentation's per-ingredient strengths
(for example a JSON column on `product_presentations`, `[{ drug_id, strength }]`, NULL when
unpaired), since the ingredient order lives only in the register's text. It changes the schema
and needs `db:rebuild` locally and on Cloud SQL, owner-gated as before. It is the first thing
built, because the owner wants data changes finished before November.

### 5.4 Strength text

The registers write one strength several ways ("120 mg/5 mL", "120mg/5mL", "120 mg/ 5 mL"). For
grouping and matching, a display form normalises **spacing and case only**: never a number, never
a unit. Flavours and packaging words in brackets ("(Orange Flavor)") leave the strength. Whether
this happens at import (a stored column) or in the API is the builder's call; it must be one
function with tests on the real spellings.

## 6. Check (second)

Owner-approved from `check-page.html` (items 1, 2, 3; item 4 skipped).

1. **Each picked product shows its forms.** The slot's line beneath the name (`detail`) says the
   product's country, ingredients and forms ("Philippines · Diclofenac · tablet 25 mg, injection
   25 mg/mL"). A medicine picked by name shows what it shows now.
2. **The "which one?" list shows country and forms on every product row**: the dropdown of the
   shared search field (`useDrugSearch`), which is also where an ambiguous typed or pasted name is
   resolved. Voltaren reads as three plain choices. Search rows already carry `presentations`;
   they need `country_codes` and forms rendered in the row's subtitle. Because the field is
   shared, the patient shelf (`/dashboard`) and Compare get the same rows.
3. **Findings link to medicine pages.** Each drug named in a severity row, the same-ingredient
   strip and the "only inside one product" fold links to its page; a route entry links to its
   base medicine's route section (§7.4).

Unchanged: the severity rows, counts, attribution lines ("via Biogesic + Neozep"), the fold, the
negatives, printing.

## 7. Medicines (third)

Owner-approved mockups `browse-page.html` and `medicine-page.html`, route option A.

### 7.1 Navigation and addresses

- A new public page **Medicines** in the main navigation, between Compare and About.
- `/medicines` is the browse page; `/medicines/<slug>` is a medicine page; a route section has
  an anchor (`/medicines/hydrocortisone#topical`). The slug is the base medicine's name,
  lower-case, hyphenated. Pages carry their own `<title>` and join `public/sitemap.xml`.
- Public, unauthenticated, rate-limited like the other public routes, and identity-only: the
  new endpoints never touch the interactions table.

### 7.2 Browse page

- A search box: a medicine by any of its names, or a brand, which opens the brand's medicine
  page. **A held-back brand (Solmux) shows as held back, with its reason**, from
  `/api/public/held-back` (owner, 2026-10-26), worded as today ("not in the reference data",
  "MedGuard could not match the register's ingredient text").
- **One row per base medicine** (route option A): a route entry is not a row, it is a section
  of its base's page (§7.3). A base row's product counts include its route entries' products, and
  a base appears under a country when it or any of its route entries is in a product there.
  (Builder's call, recorded, from the review.)
- A country filter that opens on the reader's country (`defaultMarket()`), with counts. The
  figures counted per DDInter drug, route entries separately, were Philippines 796, Singapore
  865, US 1,362, All 2,276 (2026-10-26); per base medicine they are smaller, and the page shows
  whatever the API counts. A medicine with no product in the chosen country appears only under
  All.
- A–Z letters, and a "By body system" list: the ATC first-level groups in plain words, plus
  "No class on file" (319 medicines).
- One row per medicine: its name, other names, class, formulary listing, and its product count in
  the chosen country (single-ingredient, plus combinations containing it).
- 2,276 rows do not render at once; paging or loading by letter is the builder's call.

### 7.3 Medicine page

- Name; "Also known as" (its aliases, e.g. Paracetamol); class (all its classes, the display
  class first); "Listed in the Philippine National Drug Formulary" when listed. **No
  description.**
- Country tabs, opening on the reader's country, then for that country:
  - counts: products with this medicine alone, and combinations containing it;
  - **supply class** in that regulator's words; when several are recorded (Philippine
    acetaminophen: OTC, Rx and household remedy), "varies by product" with the list;
  - **forms and strengths**, grouped by dosage form and route, each with its product count;
  - **brands**: a filterable list, each brand with its own forms and a "Compare" link (opens
    Compare with that product as the first pick); a long list shows its first 24 with "Show all";
  - **combinations that contain it**, each with its other ingredients, linking to them.
- **Route sections (option A):** DDInter's route entries "(topical)", "(ophthalmic)", "(nasal)",
  "(otic)" are sections of the base medicine's page, not pages of their own: Hydrocortisone's page
  has a section per route with that route's forms, brands and formulary listing. A route entry
  whose base DDInter does not list (Calcipotriol (topical)) still lives under the base name, with
  only that section. Other brackets ("Liposomal", "(aspart)", "Heparin (flush)") are medicines
  of their own. **The route words** (builder's call, recorded, from the review): topical,
  ophthalmic, nasal, otic, and the injection routes DDInter uses for Human immunoglobulin G
  (intramuscular, intravenous, subcutaneous, "intravenous and subcutaneous"), whose four entries
  become one page with four sections. DDInter's misspelt "Prilocaine (topiclal)" is shown as
  Prilocaine's topical section, following the owner's rule for the PNDF ("wrong spellings we
  correct"); DDInter's stored name is untouched, the correction is in the display mapping only.
  One list of route words, in one module, used by the API for slugs and anchors.
- A footer: Compare's `PUBLIC_DISCLAIMER` (what a medicine is and the forms it comes in, not
  whether two are safe together: ask a pharmacist or doctor), since the page is for everyone
  (owner, 2026-10-26); a signed-in patient also gets a link to My medicines, which checks their
  own list; the sources.

### 7.4 Links in

- Compare's ingredient links and Check's finding links open the medicine page; a route entry
  opens its section's anchor.
- Search on Compare and Check is unchanged; Medicines has its own.

## 8. Order and delivery

1. **Compare**, starting with the data change in §5.3, since it needs a rebuild locally and on
   Cloud SQL. Then the API's per-country presentations (§5.2), then the page.
2. **Check**: SPA-only except search rows' countries, if not already served.
3. **Medicines**: new public endpoints and two new pages.

Each part is its own feature branch from `develop`, PR, CI, merged into `develop`, and is
released to `main` and deployed when the owner says. Each lands with its report-notes entry and
its CLAUDE.md update (new routes, endpoints, columns).

## 9. Constraints (CLAUDE.md is the authority)

- Severity logic stays in `severityFromLevel()`; nothing here touches it.
- The public routes stay interaction-free; new ones get the public rate limit and a route-level
  test that they never read `interactions`.
- **The public rate limit rises from 30 to 120 requests a minute** per route per client (owner,
  2026-10-26), for every public route, old and new: a demo room shares one address, and browsing
  Medicines plus typing into search would exceed 30. The global limit (600) is unchanged. Lands
  with Compare, the first part shipped, so the demo never meets the old ceiling; the OpenAPI text
  and the 429 description that say "30" change with it.
- Brands are national: country on every brand, "registered" (PH, SG) / "sold" (US).
- Design system: the existing tokens and shared classes (`.paper-card`, `.sev-badge`,
  `.field-label`, `EditorialHeader`, `ReferenceNote`). Medicines is a reading page (Fraunces);
  its lists and tables read as an instrument (Atkinson Hyperlegible Next). Severity colours
  appear only on findings, so nothing on Compare or Medicines uses them. Icons are `@mdi/js`
  path constants.
- Every data change goes through `db:rebuild`, is fingerprinted, and reaches Cloud SQL only with
  the owner's word.
- A new table or column gets a line in `db/grants.sql` and, if denormalised, an integration test.

## 10. Left to the builder

- Endpoint shapes and names for Medicines (browse list, medicine page), and whether Compare's
  product profile grows or a new endpoint serves it.
- Where strength normalisation runs (§5.4), and the per-ingredient strength column's exact shape.
- Paging on the browse page; how many brands a medicine page shows before "Show all".
- The plain-words names of the ATC groups (from the WHO's own group titles, shortened).
- Component structure, provided shared pieces are reused rather than copied.

## 11. Rollout: Compare (2026-10-26)

- Released in main 59cb03b (PR #12; the work is PR #11).
- Cloud SQL: exported to `gs://medguard-501507-db-backups/medguard-2026-10-26-pre-compare.sql.gz`, then `db:rebuild` by the guarded script (22 minutes over the proxy). `db/fingerprint.sql` then matched local on all nine reference tables, `product_presentations` (35,045, strengths hashed by drug name) included; accounts kept.
- API `medguard-api-00011-qgk`, then the website. The API only added fields (a product profile's `brand`, `countryCodes`, `presentations` with `strengths`), so it went first; the MCP and the agent read none of them and were not redeployed.
- Checked live: Biogesic against Panadol reads "Same medicine. Both are acetaminophen. Both come as a 500 mg tablet.", each 500 mg tablet marked "in both"; Tegretol CR 200 against Tegretol gives no shared strength.

## 12. Rollout: Check (2026-10-26)

- Released in main 3f77fad (PR #22): Check's forms and strengths (#15) with the owner's follow-ups, brand-headed search rows and no Google button (#16), the pasted ambiguous slot (#17), the paste tab with "What MedGuard read" (#18), the sweep (#19: a quick Enter no longer picks a stale search row, Not graded explained and never called non-critical, an empty paste clears, contact links off medguard.app), LinkedIn (#20), and the dose beside an ambiguous name picking its product with readable class lines (#21).
- No database change. API `medguard-api-00012-rkg` first, since it only adds fields (`country_codes` and `presentations` on parse rows, `presentations` on each ambiguous candidate); then the website. The MCP and the agent read none of them and were not redeployed.
- Checked live: the deployed parse of "Warfarin 5mg OD / Voltaren 25mg BD / Alaxan 1 tab TID" returns Voltaren's two candidates with presentations, only one at 25 mg; the website serves the new contact address, both profile links and the web.app sitemap.

## 13. Rollout: Medicines (2026-10-27)

- Released in main 7c4f198 (PR #25): the Medicines section (#24) and numbered pages on its browse list (#26). Built from `2026-10-26-medicines-plan.md`, inline; one fresh whole-branch review, whose six Important findings were fixed with tests that failed first (supply class per country, not per route section; new-tab links out of Check, never inside a row's `<summary>`; Compare re-reading its address while kept alive; stale page answers dropped; toggle buttons, not half a tab pattern; "registered" never said of the US).
- No database change. API `medguard-api-00013-lxj` first (new public routes `GET /api/public/medicines[/:key]`; profile ingredients gain `drugName`), then the website, which calls them. The MCP and the agent read none of it and were not redeployed.
- Checked live against Cloud SQL: All 2,165 bases, Philippines 767, Singapore 831, US 1,311, as local; "Hydrocortisone (topical)" opens `/medicines/hydrocortisone#topical` at "On the skin", titled "Hydrocortisone — MedGuard"; acetaminophen in the Philippines 416 products and 370 combinations; an unknown key 404s; Solmux shows as held back with its reason; the browse list reads "Showing 1–100 of 767" over eight pages.
