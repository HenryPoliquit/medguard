# PNDF import: what the September 2026 release changed

**Date:** 2026-10-21 · **Type:** build record and measurement · **Status:** built and committed
on branch `feature/pndf-import`, imported locally, then on Cloud SQL and deployed the same day
(§8). Plan C of
[`2026-10-02-pharmacist-feedback-plan.md`](./2026-10-02-pharmacist-feedback-plan.md), revised by
what the file actually contains.

**Refined the same day.** The owner's direction was "Wrong spellings we correct". The release's
misspellings are now corrected as it is read. Its names reach search through a generated alias
file, matched through RxNorm where the spelling differs. Design and plan:
[`2026-10-21-pndf-names-spec.md`](./2026-10-21-pndf-names-spec.md) and
[`2026-10-21-pndf-names-plan.md`](./2026-10-21-pndf-names-plan.md). This record shows the result.

## 1. What DOH sent

`PNDF Data Release (September 2026).xlsx`, the Pharmaceutical Division's coded dataset, now
committed as `medguard-api/db/data/pndf-2026-09.xlsx`. It is not the flat list plan C assumed:

- `Masterlist`: 1,960 preparations. Every row has an ATC code (1,842 at level 5, 101 at level 4,
  17 at level 3), plus primary-care (PCF), controlled-drug (SpRx A1/A2) and AWaRe columns.
- `genlvl1`: 638 single ingredients, with an `s_othname` "other names" column.
- `genlvl2`: 758 generics, each coded as its ingredients and their salts (`RefGen_ID`). 87 are
  combinations, readable by machine: CM0658 is amoxicillin + clavulanic acid.
- A Foreword, a variable dictionary, an issuance log and a change log. **No licence is stated.**
  DOH says superseding releases will be published at pnf.doh.gov.ph. As we read the Philippine
  Intellectual Property Code (RA 8293 §176), government works carry no copyright and only use for
  profit needs the issuing agency's approval; MedGuard is non-commercial under DDInter's licence
  anyway. Attribution is on the About page.
- It was written by a tool rather than saved by Excel: every string is inline, there is no
  `sharedStrings.xml`, and cells hold CRLF line breaks. `db/xlsx.js` reads exactly that, and
  throws on any other cell type rather than misreading it.

## 2. What was built

| Piece | What it does |
|---|---|
| `db/xlsx.js` | Reads worksheet rows with `node:zlib` and no dependency (zip directory, inline strings, XML line-ending normalisation). Tested against the real file, with expected values read by openpyxl |
| `db/pndf-normalise.js` | Pure decisions: the tables, the generic codes, which generics are listed on their own, which MedGuard drug each one is, which classes to add. 13 tests |
| `db/import-pndf.js`, `npm run db:pndf` | Writes `drug_formulary` (PH, `pndf`) wholesale on each run, and an ATC class only for a drug with none. `--dry-run`. Runs in `db:rebuild` after the HSA import |
| `drug_formulary` table + grant | Shaped like `drug_legal_status`. No row is not "unlisted" |
| `GET /api/public/drugs/:name` | Returns `formularies: ['pndf']` |
| Compare | "Listed in the Philippine National Drug Formulary" under the active ingredient, only when a listing was matched. About page credits DOH |
| `db/class-columns.js` | The display-class rule moved out of `enrich-rxnorm.js` unchanged, so both scripts use one copy |
| `db/enrich-rxnorm.js` | Selects drugs with no generic, not "no generic and no class": otherwise a drug the PNDF classified (Gadoteric acid) silently left enrichment's unmatched report |
| `CORRECTIONS` in `db/pndf-normalise.js` | Ten misspellings, corrected as the workbook is read; a correction a new release no longer needs is reported |
| `db/pndf-names.js` | Pure rules for the names: RxNorm identity with the PNDF's ATC class as a second key, and which names become search names. 16 tests |
| `db/pndf-aliases.js`, `npm run db:pndf-aliases` | Once per release (it calls RxNav): writes `db/data/pndf-aliases.json`, prints every name RxNorm does not know, and refuses to write if a new name would move any generic |
| `db/seed-aliases.js` | Loads `inn-aliases.json` and `pndf-aliases.json`, clearing `alt_names` first in one transaction |

**Matching rules.** Only generics with a preparation in the Masterlist, and only single
ingredients. The formulary lists co-amoxiclav, not clavulanic acid. Exact matching on
`drug_name`, `alt_names` and `generic_name`, never brands. The candidates are tried in order:

1. The salt form ("Lithium Carbonate").
2. The bare moiety, **unless another salt form of it is its own drug**. "Isosorbide (as
   5-Mononitrate)" would otherwise land on Isosorbide, the osmotic diuretic.
3. The vaccine suffix ("Hepatitis A Vaccine").
4. The PNDF's other names.

A second pass ignores spacing and hyphens ("Interferon Alfa 2B"). Ten misspellings are corrected
as the workbook is read, so only the right spelling is ever matched, stored or searched (names
spec §3).

Where the PNDF's name differs from every MedGuard name, RxNorm decides. The name must land on a
drug's own concept, or on its moiety when MedGuard holds one drug of it. The PNDF's own ATC class
must also agree with the drug's (names spec §4.2). Those names reach `db:pndf` as aliases.

A name several drugs share goes to one drug: the drug of exactly that name, then an alias, then
the lowest id. So Dexamethasone is flagged, and "Dexamethasone (nasal)" is not.

**Not done, on purpose:**
- No names written by the importer itself. They come through `pndf-aliases.json`, which is
  generated, committed and read as a diff.
- No brands: the PNDF names none.
- No combination expansion: that is a separate decision.
- No ATC override: see §4.
- PCF, SpRx and AWaRe are not stored, because nothing displays them.

## 3. Measured (local database, 2026-10-21)

| Measure | Value |
|---|---|
| Preparations / generics | 1,960 / 758 |
| Single-ingredient generics / combinations (not flagged) | 671 / 87 |
| Single-ingredient generics matched | **507 of 671**, to **443 drugs**: 490 by name, 17 through RxNorm (by name alone: 432 drugs) |
| Distinct unmatched names (the list the import prints) | 142 (by name alone: 159) |
| Search names from the PNDF | 205 on 185 drugs; all aliases now 270 names on 223 drugs (before: 65 on 53) |
| Singapore (HSA) ingredients resolved, as a side effect | 682 of 1,794 (before: 664). The 18 new ones are salt forms and INNs, such as cetirizine dihydrochloride and thiamazole; SG brands 2,250 on 655 drugs (before: 2,210 on 649) |
| Classes added for drugs with none | 4: Erythropoietin B03XA, Gadoteric acid V08CA, Mycophenolate mofetil L04AA, Vasopressin H01BA |
| Codes skipped for having no class name on file | J07BC, N05AN (lithium), J07BH, J07BL |
| PNDF code disagrees with every class on file (reported, nothing changed) | Iron sucrose (PNDF B03AC, on file B03AB); Sirolimus (PNDF L04AA, on file L01EG/L04AH/S01XA) |
| `db:rebuild` | 14 s, every step green; a second import replaces 443 rows with the same 443 |

**The §2 numbers of the 2026-10-10 audit, re-measured from the import.** This is the figure
proposed for report §5.4 and the critique's Finding A. §5.4 does not quote either figure yet.

| Measure | From the 2022 PDF (heuristic parse) | From this release (import) |
|---|---|---|
| MedGuard drugs the formulary names | 415 | **443** |
| With an ATC class / wholly inside C G J M N S | 407 / 206 | 439 / **206** |
| Possible pairs among them | 85,905 | 97,903 |
| Recorded interactions (critical / caution) | 20,615 (1,247 / 19,368) | 22,496 (1,662 / 20,834) |
| **Pairs MedGuard reports as not checkable** | 20,360 (23.7%) | **20,363 (20.8%)** |

Matching by name alone, before the RxNorm rules, gave 432 drugs and 19,157 pairs (20.6%).

The two columns differ for three reasons:
- a newer edition;
- stricter matching: single ingredients only, no combination components, no route variants;
- the enrichment identity fix of 2026-10-11, which changed some drugs' classes.

**Roughly one Philippine formulary pair in five that MedGuard can name is a pair it cannot
check**, and MedGuard says so instead of clearing it.

## 4. Why the PNDF's ATC column fills gaps and never overrides

RxClass already classes almost every PNDF drug, so the PNDF had only 4 gaps to fill, and its codes
are not clean enough to win a disagreement:
- **Heparin sodium injection vials (SM0306) are coded C05BA03**, topical heparin for varicose
  veins; the injection is B01AB01.
- Sirolimus is at the pre-2024 L04AA10 while everolimus is at the current L04AH.
- 17 rows are at ATC level 3.

Two disagreements are printed for review (§3). Neither is applied.

## 5. For the pharmacist: what the rules decided, and what is still open

**Decided by rule.** Most of the name bridges this section used to list are now matched by rule:
RxNorm says the PNDF's name is the drug, and the PNDF's ATC class agrees (names spec §4.2). These
17 generics matched that way on 2026-10-21:
- Aciclovir;
- Calcium Folinate;
- Sodium Valproate and Divalproex Sodium, both → Valproic acid;
- Thiopental Sodium;
- Sodium Nitroprusside;
- Conjugated Estrogen;
- Para-amino Salicylic Acid;
- Leuprorelin (as Acetate);
- Alendronate (as Sodium);
- Sodium Hyaluronate;
- Hydrocortisone (as Sodium Succinate);
- Anti-D Immunoglobulin;
- Factor VIII Inhibitor Bypassing Activity;
- Penicillin G Benzathine → Benzylpenicillin;
- both zinc salts.

Four of these were questions for a pharmacist until today: Divalproex, Penicillin G Benzathine,
the zinc hydrates and Anti-D. The rule now answers them. Each name the rules added is in
`db/data/pndf-aliases.json` for a pharmacist to read. Overruling one means changing the rules, not
editing the file.

**Still open:**

| PNDF name | Why the rules stop | Candidate |
|---|---|---|
| Sodium Calcium Edetate | MedGuard's drug has no class to confirm it | `Edetate calcium disodium anhydrous` |
| Hepatitis B | as above | `Hepatitis B Vaccine (Recombinant)` |
| Iothalamate (as Meglumine) | MedGuard holds a different RxNorm concept for it | `Iothalamic acid` |
| Isosorbide (as 5-Mononitrate) | MedGuard's Isosorbide shares the mononitrate's RxNorm id (§7) | `Isosorbide mononitrate` |
| Tetanus Toxoid | Listed as a vaccine; RxNorm does not know "Tetanus Toxoid Vaccine" | `Clostridium tetani toxoid antigen (formaldehyde inactivated)` |
| Asparaginase | Names a family: the PNDF does not say E. coli or Erwinia | either |
| Pancreatin | No RxNorm route | `Pancrelipase`: related, not identical |
| Dimeglumine Gadopentetate, Iodized Oil Fluid | No RxNorm route | `Gadopentetic acid`, `Ethiodized oil` |
| Regular, Isophane and Biphasic Isophane Human Insulin | No RxNorm route | `Insulin human (regular)`, `(isophane)`; premixed 70/30 is two drugs |
| Measles, Immunoglobulin Normal, Antithymocyte and Antilymphocyte Immunoglobulin | No RxNorm route | which product, and which route |

A pharmacist's yes on any of these goes into `inn-aliases.json`, then run `db:aliases` and
`db:pndf`.

**Must never match**, pinned by tests in `test/pndf-names.test.js` and
`test/integration.test.js`:
- Hyoscine (as N-Butyl Bromide), which is butylscopolamine, not scopolamine;
- Prothionamide, not ethionamide;
- N-acetyl Penicillamine;
- Dimercaptopropane-Sulfonate, not dimercaprol;
- Epoetin Beta, not epoetin alfa;
- Medroxyprogesterone (as Enanthate), not the acetate;
- Somatostatin, not somatotropin.

**Absent from DDInter, so there is nothing to alias.** For example: gliclazide, domperidone,
betahistine, cinnarizine, flunarizine, butamirate, dydrogesterone, lynestrenol, trimetazidine,
mebeverine, eperisone, tenofovir, dabigatran, thiamine, permethrin, mesna, ranibizumab,
tafluprost. Five were checked in the raw CSVs: none appears on any line.

## 6. Worth reporting to DOH

The Foreword asks for corrections at the Pharmaceutical Division. Every name in the release was
checked against RxNorm, and each misspelling against WHO's ATC index (names spec §3).
- **Misspelled names:** Propylthiouracyl, Mycophenolate Acid, Lumefantrin, and Leuproreline (the
  French form; WHO's English name is leuprorelin).
- **Misspelled other names:**
  - Ceftaxidime, 5-fluoroyctosine and 4-methylprazole;
  - "Petroleum" given as another name for Petrolatum, where "petroleum jelly" is meant;
  - Boraglinaceae, for Boraginaceae, in Tsaang Gubat's botanical name.
- **Misspelled salt:** Tromethamol, ketorolac's salt; WHO's name is trometamol.
- **ATC errors:**
  - heparin sodium injection is coded C05BA03, the topical vasoprotective;
  - Isosorbide (as 5-Mononitrate) is coded C01DA08, which is isosorbide dinitrate (the
    mononitrate is C01DA14);
  - Hyoscine (as N-Butyl Bromide) is coded A03BA03, which is hyoscyamine (butylscopolamine is
    A03BB01).

## 7. Found on the way, not fixed here

- **Display classes still wrong after L2.** On base drugs, the PNDF's code points at a better
  class than the one shown:
  - Dexamethasone shows C05AA, the haemorrhoid corticosteroids;
  - Diltiazem shows C05AE;
  - Fluocinonide shows C05AA;
  - Epinephrine shows B02BC, the local haemostatics;
  - Amphotericin B shows A07AA;
  - Budesonide shows A07EA.

  These are local-acting groups the rule does not yet treat as route-specific (C05, A07, B02BC).
  It is a change to the rule in `db/class-columns.js`, to be reviewed drug by drug as L2 was, not
  something to take from the PNDF, which is wrong about heparin.
- **One drug per PNDF name.** A brand that resolves to a route variant shows no listing: Zovirax
  is "Acyclovir (topical)". That is the conservative side of the rule, so absence stays
  uninformative.
- **Isosorbide's identity.** MedGuard's Isosorbide has cached rxcui 28004 and the nitrate class
  C01DA. 28004 is isosorbide mononitrate; RxNorm resolves "isosorbide" itself to 6057. If
  DDInter's Isosorbide is the osmotic diuretic, Compare shows it under the wrong class. This
  belongs with the enrichment identity work (names spec §6). Until it is fixed, "Isosorbide
  (as 5-Mononitrate)" stays unmatched, because two drugs claim its concept. Resolved 2026-10-28:
  DDInter's Isosorbide is the nitrate, so the class stands; its rxcui is now 6057 (names spec §6).
- `test/integration.test.js` still says "C, J, M or N" in the comment above the not-checkable
  tests; the code and the test pin six letters.
- The About page's coverage note quotes 96.4% generic and 72.0% brand; `CLAUDE.md` has 98.6% and
  73.9% since 2026-10-11.

## 8. Next

1. **Cloud SQL: done, 2026-10-21**, on the owner's word. A GCS export came first
   (`medguard-2026-10-21-pre-pndf.sql.gz`, all eleven tables), then `npm run db:rebuild` through
   the Auth Proxy, in 66 s. It was the simplest correct path, because the change touches four
   steps: the schema and grant for `drug_formulary`, both alias files, the Singapore import (18
   more ingredients) and the formulary. Verified afterwards:
   - every reference table matches local in content, hashed by drug name with `COLLATE "C"`
     (the two servers collate text differently);
   - the account tables are unchanged, row for row;
   - the API login reads `drug_formulary` and cannot write it;
   - the deployed API, still the old code, now finds Calcium Folinate (Leucovorin), Aciclovir
     (Acyclovir, where it found only Valaciclovir before) and Sodium Valproate (Valproic acid).

   Then deployed, the API first:
   - Cloud Run revision `medguard-api-00006-xrb`; the one before it, `medguard-api-00005-hpn`, is
     the rollback;
   - then the SPA, to Firebase Hosting.

   Checked live:
   - Leucovorin's public profile carries `formularies: ["pndf"]`, and Sildenafil's is `[]`;
   - Compare, asked for Calcium Folinate, shows "Listed in the Philippine National Drug
     Formulary" under leucovorin, and Sildenafil shows no line;
   - the About page carries the DOH credit.
2. A pharmacist reads §5's open rows and `pndf-aliases.json`. Agreed bridges go into
   `inn-aliases.json`, and rule changes into `db/pndf-names.js`.
3. Fix Isosorbide's RxNorm identity (§7), with the enrichment identity tests.
4. Decide combinations (Co-Amoxiclav, Cotrimoxazole): the workbook now supplies their
   ingredients (2026-10-10 audit §2.7).
5. The report: `appendices/data-provenance.md` now lists the PNDF as a source, with its matching
   rules and these numbers. That change is committed in the separate report repository
   (8d5ae06), for the owner to review. §5.4 quotes neither figure today. Adding §3's 20.8%, measured from the
   release itself, would be a new sentence and the owner's edit to make.
