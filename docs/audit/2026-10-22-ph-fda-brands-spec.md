# Philippine brands from the FDA register

**Date:** 2026-10-22 · **Type:** design, project 2 of 2 · **Status:** approved by the owner on
2026-10-22; built on 2026-10-23 (§10).

Project 1 ([`2026-10-21-combination-products-spec.md`](./2026-10-21-combination-products-spec.md))
built the product model and is live. This project fills it with the Philippines. The decisions
marked **owner** are theirs, made in conversation on 2026-10-21 and 2026-10-22. Those marked
**my call** are mine, and the owner can override them.

## 1. Why

MedGuard is built for Philippine community pharmacies, but its brands come from the US (RxNorm) and
Singapore (HSA). Of the owner's six test brands, measured on the local database on 2026-10-22:

| Brand | Today |
|---|---|
| Biogesic | found, through its Singapore registration |
| Neozep, Bioflu, Alaxan, Solmux, Medicol | **not found** |

A pharmacist at a Manila counter types Neozep and is told it is not in the reference data.

The Philippine FDA publishes every product holding a valid Certificate of Product Registration on
its Verification Portal (`verification.fda.gov.ph`). There is no bulk file. The portal's own
front end reads an unauthenticated JSON search feed, `GET /api/search?q=<term>`, whose `cdrr`
bucket lists the drug registrations. It was probed with six requests on 2026-10-22, with the
owner's go-ahead:
- It answers as it did in the August research (`2026-08-30-feature-research.md`, Source 1), with
  more fields: registration number, generic name, brand, strength and form, classification,
  packaging, manufacturer, trader, importer, distributor, application type, issuance and expiry
  dates, pharmacologic category.
- **It cannot list the whole register.** An empty query answers 400, and any term under three
  characters answers 422.
- Your test brands are all there. Neozep alone is 11 registrations across 8 brand strings:
  Neozep Forte, Neozep Non-Drowsy, Neozep Z+ Forte and others. Two products are called plain
  "Neozep": the syrup (phenylephrine + chlorphenamine + paracetamol) and the oral drops
  (phenylephrine + chlorphenamine).

## 2. Goals

1. **Every Philippine drug registration whose brand and ingredients can be matched becomes a
   product**: a brand, country `PH`, source `phfda`, and its DDInter drugs, through the same
   writer the US and Singapore imports use. Combinations are included. The owner's rule is all
   that can be matched, not only famous brands.
2. **A registration with an ingredient DDInter lacks is held back and listed**, as in project 1.
   Solmux's carbocisteine is the worked example.
3. **Supply status in each country's own words.** The Philippines' three classes are recorded
   and shown as the FDA names them.
4. **Compare speaks of registration, not sales**, for the two sources that are registers, and
   offers the Philippines, as its default market.
5. **The source is credited and its legal basis recorded**, as a licence obligation.

## 3. Non-goals

- **Strengths, dosage forms and doses.** MedGuard checks drugs, not doses, as before.
- **Any call to the portal at runtime.** The data is harvested once into a committed file, and
  the rebuild reads only that file.
- **New columns on `products`.** Registration numbers, manufacturers and importers stay in the
  committed harvest file for provenance and are not stored in the database.
- **A claim about availability.** A registered brand may be off the market. The interface says
  "registered", never "sold" or "available", for the Philippines.
- **Combinations' supply classes as an ingredient's class.** Neozep being over the counter says
  nothing about phenylephrine alone.

## 4. Anti-goals: failures even if it technically works

- A request path that waits on, or breaks with, the portal.
- An ingredient matched from a near-miss spelling. Unknown beats wrong, and a correction is made
  only when checked against RxNorm and WHO's ATC index, as the PNDF's were.
- "Unbranded", "None" or a blank stored as a brand.
- An export-only or an expired registration shown as registered.
- A Philippine class shown in Singapore's words, or Singapore's in the Philippines'.
- A harvest that hammers the portal, or that writes a half-finished file after a failure.

## 5. Decisions

1. **The source, and its legal basis (owner, 2026-10-21).**
   - No copyright subsists in a Philippine government work (RA 8293 §176.1). Approval is needed
     only to exploit one for profit, and MedGuard is non-commercial, as DDInter's licence
     requires anyway.
   - The FDA is credited on About, with a link to the Verification Portal for official
     verification.
   - No email for now. The owner: "It's public information anyway. Let's just cite them and ask
     later if needed."
2. **Scope (owner).** Every brand that can be matched. Test brands: Biogesic, Neozep, Bioflu,
   Alaxan, Solmux, Medicol.
3. **Missing ingredients (owner).** Products like Solmux go on the held-back list: "keep them in
   a list first and check if there are other sources for it".
4. **Wrong spellings are corrected (owner's PNDF rule, 2026-10-21: "Wrong spellings we
   correct").**
   - The register's generic names are free text: "Phenylephrine HCl", "Chlorphenamine Maleate+
     Paracetamol", "N-Acetyl-P-Aminophenol".
   - A misspelling or synonym is corrected as the file is read, only after it has been checked
     against RxNorm and WHO's ATC index, and every correction is reported when a new harvest no
     longer needs it.
5. **Supply status per country, in each regulator's words (owner, 2026-10-22: "separate the
   labels for each country").**
   - The Philippines: "Prescription drug", "Over-the-counter", "Household remedy".
   - Singapore keeps "Prescription only", "Pharmacy only", "General sale".
   - Nothing is translated between countries.
6. **"Registered in [country] as" (owner, 2026-10-22).** Compare's brand heading reads
   "Registered in the Philippines as" and "Registered in Singapore as", since both sources are
   registers; the US keeps "Sold in the US as".
7. **Execution (owner, 2026-10-22).** The plan is executed at high effort.

## 6. My calls

1. **The harvest searches every name MedGuard knows for its drugs.**
   - The names are DDInter's drug names, their generics, and the curated and PNDF aliases: 2,403
     distinct names of three characters or more.
   - Every product that could appear on screen has at least one known ingredient, so it is found.
   - A product with no known ingredient at all (plain Solmux) is not fetched. Its ingredient
     still reaches the list through a sibling that is fetched: Solmux Broncho is found through
     salbutamol and lists carbocisteine.
2. **The harvest is polite, resumable and all-or-nothing.**
   - One request every three seconds, about two hours and half a gigabyte, once.
   - Requests identify MedGuard by its website, and carry no personal email.
   - Progress is kept, so an interrupted run resumes.
   - The committed file is written only when every search has answered, as
     `db/rxnorm-products.js` does.
   - It runs outside `db:rebuild`, by hand, when fresher data is wanted, like `db:pndf-aliases`.
   - **Approving this design approves the first harvest**, run once from the owner's machine
     during the build. Later harvests are the owner's call.
   - Repeated errors or throttling stop the run, keep its progress and write nothing.
3. **The committed file keeps the drug rows only, de-duplicated by registration number**, as a
   compact projection:
   - registration number, brand, generic name, strength and form, classification, issuance and
     expiry dates, application type;
   - the harvest date.
4. **Skipped at import, each counted and reported:**
   - a registration whose expiry date is before the **harvest date**. Comparing against the
     harvest date, not today, means every rebuild of one file gives the same products;
   - "(For Export Only)" anywhere in the row;
   - veterinary rows ("(vet.)");
   - brand "Unbranded", "None" or blank.
5. **Brand normalisation.**
   - A bracketed flavour is stripped: "Biogesic (Strawberry Flavor)" is Biogesic. Other brackets
     stay.
   - `db/brand-case.js` cases the brand as it does Singapore's. Most Philippine brands are
     already mixed case, which it leaves alone.
   - "Biogesic 325" and "Biogesic IV" stay brands of their own.
6. **Ingredients.**
   - `generic_name` is split on "+", tolerant of spacing.
   - Salt and hydrate qualifiers are stripped by the Singapore rules, extended for "HCl" and
     "(as …)".
   - The parts are matched on a drug's own three names (drug name, generic, aliases), never a
     brand, with the HSA tie-break: the exact name, then an alias, then the lowest id.
   - A part that matches nothing is reported with its product count. Corrections then follow
     decision 4.
   - Two salt forms in one product that map to one drug count once (project 1's rule).
7. **Supply status data.**
   - `drug_legal_status` gains Philippine rows with the codes `rx`, `otc` and `hr`. Its CHECK
     constraint widens, and each country's codes are its own.
   - Only single-ingredient registrations give an ingredient a class (non-goal above).
   - All distinct classes are kept, so "Varies by preparation" reads as it does for Singapore.
8. **Compare.**
   - The market picker lists the Philippines first, and `DEFAULT_MARKET` becomes `PH`. A reader
     who already chose a country keeps it.
   - The supply chip's labels come from the country.
9. **Order in `db:rebuild`.** The Philippine import runs after the Singapore one and before the
   PNDF import, so the formulary's combinations can be matched against Philippine products too.
10. **Measured and reported as the PNDF's were:**
    - rows harvested;
    - rows skipped, by reason;
    - products stored, and combinations;
    - drugs covered;
    - unmatched ingredient spellings;
    - the six test brands;
    - coverage before and after.
11. **Rollout as project 1's:**
    - a Cloud SQL backup to GCS;
    - `db:rebuild` through the proxy, fingerprinted against local;
    - then the API and the website;
    - all on the owner's word.

## 7. Constraints (CLAUDE.md is the authority)

- **Layers.** Services own all SQL, and everything else reaches them through REST. `medguard-mcp`
  holds no database handle. Reference data is never written at runtime.
- **Products.**
  - Every importer writes products through `db/products.js` `syncProducts`, which touches only
    its own source's rows.
  - A product a shelf holds is retired, not deleted, when its source stops listing it.
  - An ingredient goes to the plain DDInter drug before any variant (`chooseDrug`'s rule, from
    project 1's final review).
- **Country scoping.** Products carry their country, and "registered in X" reads only X's
  products. Resolution pools every country, so a box from abroad still resolves.
- **The negatives stay distinct:**
  - "no known interaction";
  - "not in the reference data";
  - "not checkable";
  - an unreachable API;
  - an ambiguous name.
- **`db:rebuild`** builds the whole database from committed inputs, offline. It is idempotent,
  keeps accounts and drug ids, and reaches Cloud SQL through the proxy.
- **Attribution is a licence obligation.**
  - The FDA joins DDInter, the NLM, HSA and the DOH on the About page.
  - `db/data/README.md` lists the new file with its terms and legal basis.
  - So does the report's data-provenance appendix, which is assessed under UK standards in
    British spelling.

## 8. Acceptance

1. **The test brands:**
   - Biogesic, Bioflu, Alaxan and Medicol resolve as Philippine products with their DDInter
     ingredients.
   - Neozep is ambiguous, and its candidates include the syrup and the drops.
   - Solmux's carbocisteine is on the held-back list.
2. **Compare:**
   - It opens on the Philippines and lists Philippine brands under "Registered in the
     Philippines as".
   - Supply chips use the FDA's words.
   - Singapore's heading reads "Registered in Singapore as".
3. **Reproducible.** Two rebuilds from the committed file store the same products, offline.
4. **Spellings.** Every unmatched ingredient spelling is reported, and every correction was
   checked.
5. **Verified.**
   - Every suite passes: API, MCP, agent and SPA, plus lint and build.
   - Cloud SQL matches local after the rollout.

## 9. Left to the builder

- File and script names, and the compact file's exact format.
- How the harvest stores progress and resumes.
- The normaliser's details, and the correction list itself (each entry checked).
- The supply-chip labels' exact casing.

## 10. As built (2026-10-23)

Built to [the plan](./2026-10-22-ph-fda-brands-plan.md) on `feature/ph-fda-brands`, imported on
the local database, then on Cloud SQL and deployed on 2026-10-23 (record §11). The measured
figures and every correction's
evidence are in [`2026-10-23-ph-fda-import.md`](./2026-10-23-ph-fda-import.md).

- **The harvest** searched 2,213 names, none refused, and gave 32,627 registrations. It took
  about eleven hours, not two: the portal allows 15 requests a minute, so the pace is one every
  5 s, and the portal takes about 13 s to answer each.
- **The import** stores 19,039 Philippine products, 2,260 of them combinations, on 740 drugs, and
  773 supply-class rows on 706 drugs. 3,564 registrations are held back, under 627 ingredients.
  Brand coverage rose from 70.2% to 72.7% of drugs.
- **Acceptance (§8).**
  - Biogesic, Bioflu, Alaxan and Medicol resolve as Philippine products.
  - Neozep is ambiguous between the syrup and the drops.
  - Solmux's carbocisteine is held back. Plain Solmux is not fetched, as §6.1 says; its
    ingredient reaches the list through Solmux Broncho.
  - Two rebuilds stored the same products.
  - Every unmatched spelling is reported, and all 66 corrections were checked.
- **The final review** found contrast agents written as "Iodine (as Iohexol)" stored as Iodine,
  which turned Iohexol + Metformin (Major) into an all-clear. Such a part is now held back
  (record §8).
- **Beyond the spec:**
  - the drug profile's pooled brands are capped at 20 for the tools, with a count;
  - Compare folds a country's brands after 24.
