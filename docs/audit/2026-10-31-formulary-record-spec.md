# Formulary record: when a medicine came onto the PNDF, and every edition's list (spec, 2026-10-31)

Status: written 2026-10-31 for the owner's approval. Nothing is built until it is approved.

Replaces Task 3 of `docs/audit/2026-10-29-pndf-2022-plan.md` and the wording in §3 of `docs/audit/2026-10-29-brand-page-and-history-spec.md` ("Not in the November 2022 list."), which would have been false on many pages (see Why).

## Why

The pharmacists asked for the formulary's history (feedback, 2026-10-29). The November 2022 list is imported as its own source (`pndf-2022-11`, branch `feature/pndf-2022`: 643 entries, 430 drugs, 41 combination sets). Comparing it with the September 2026 release showed that "listed in one, not the other" cannot be read off the two lists:

- No matched drug is in 2022 only. Nothing was found removed, in any circular.
- Of the 49 drugs only 2026 lists, about 22 are route variants a names-only list cannot have, and several are 2022 names that matched nothing (Calcium, Zinc, Medroxyprogesterone, Alendronate + Vitamin D3).
- The medicines that did come on since November 2022 each trace to a DOH Department Circular.

So the owner chose a dated record built from the circulars, plus a page where each edition can be read whole (2026-10-30 and 2026-10-31).

## Goals

1. A medicine page says, in one line, what the published documents show about its listing: in both editions, or added by a named, dated, linked circular.
2. A Formulary page, in the menu, lists the changes by circular and every name in the edition picked.
3. Every statement names its source document. Nothing is inferred by comparing names.

## Non-goals

- **Strengths and forms** (owner, 2026-10-30). The record is medicine-level. A circular that only adds a preparation of a medicine already listed (levothyroxine 12.5 and 25 mcg, DC 2026-0461; abiraterone 500 mg, DC 2026-0520) is left out for now.
- The 7th edition and older (owner, 2026-10-30).
- The brand page and Compare keep today's line, "Listed in the Philippine National Drug Formulary". The dated record describes a medicine, and its page is one click away (my call).
- The MCP tools and the agent. They do not change.
- The PNDF's other columns (primary care, controlled drug, AWaRe).

## Anti-goals: a failure even if it works

- **A false statement about the formulary.** A date, a circular or an edition that the documents do not show. When unsure, a page says less: today's plain line.
- **"Removed" or "discontinued", in any form.** A name in the 2022 list that is missing from the 2026 list is simply not in the 2026 list.
- **"Added" decided by name matching.** Each addition is checked by hand against the 2022 PDF.
- Any CLAUDE.md rule bends: public pages show identity only; reference data is never written at runtime; `--sev-*` colours only on findings; the spacing scale.

## 1. The medicine page

The line under the class (`formulary-line`, today `listedAtTop` in `MedicineView.vue`) becomes one of three, for the base medicine:

| The documents show | The line |
|---|---|
| Added by a recorded circular | "Added to the Philippine National Drug Formulary by DOH Department Circular 2023-0169, dated 11 April 2023." The circular's number links to it (new tab). |
| Listed in November 2022 and in September 2026 | "Listed in the Philippine National Drug Formulary in November 2022 and in September 2026." |
| Anything else in the September 2026 list | "Listed in the Philippine National Drug Formulary", as today. |

- "Anything else" is a route variant, a 2022 name that matched nothing, and a 2026 medicine with no circular found. A "September 2026" alone would imply absence in 2022, which is false for most of them (owner, 2026-10-31).
- The date is the one printed on the circular. "Dated" rather than "on" is my call: a circular's date is the day it was signed, and it may take effect later.
- "Philippine National Drug Formulary" in each line links to the Formulary page (my call).
- Route sections keep their plain line.
- A medicine only an older edition lists shows no line, as today (none exists now; my call).
- Nothing changes when the September 2026 list does not list the medicine.

## 2. The Formulary page, `/formulary`

In the main menu's Reference group, between Medicines and Compare (owner, 2026-10-31): `{ label: 'Formulary', to: '/formulary', group: 'reference' }` in `navLinks`. Also in the footer beside Medicines and Compare, and in `sitemap.xml` (my calls).

1. **Heading**: "Philippine National Drug Formulary", Department of Health. Under it, one sentence on what the formulary is, quoted word for word from a circular and naming it ("the mandatory basis for the procurement of drug products by the Department of Health (DOH) and all government entities"). If no circular read during curation carries it word for word, the sentence is left out.
2. **Edition picker, latest first**: September 2026, then November 2022. Each edition names its source document:
   - September 2026: "PNDF Data Release (September 2026)", Pharmaceutical Division, Department of Health. DOH sent it as a file. It is linked only if curation finds a public copy (my call).
   - November 2022: "Philippine National Formulary Essential Medicines List, 8th edition (as of November 02, 2022)", linked to PhilHealth's copy, https://www.philhealth.gov.ph/partners/providers/pdf/PNF-EML_11022022.pdf.
3. **Changes since November 2022, newest first.** One entry per circular: its number (linked), the date printed on it, and the medicines it added. A matched medicine links to its page; an unmatched one (a vaccine, an implant) is plain text. Only circulars that add a medicine are listed. This list is the same whichever edition is picked (my call).
4. **Every name in the chosen edition, A to Z** (owner, 2026-10-31: "Every name, link only the matched ones"):
   - Each name is written as the edition writes it, salt included ("Losartan (as potassium)"), with misspellings corrected as `CORRECTIONS` does today. A name the edition repeats is listed once.
   - A matched name links to its medicine page, in the same tab. An unmatched name is plain text.
   - A combination is listed as written, each matched part linked on its own (my call).
   - A count goes at the top, for example "758 names in this edition", counted after repeats are merged.
   - A filter box narrows the list as you type (my call).
   - In the latest edition, a name a recorded circular added carries "Added April 2023" (my call).
5. **States**: while loading, the page reads as loading. A failed request shows `.error-strip` with "MedGuard could not look that up. Try again.", as Compare does.
6. Works at 390 px with no sideways scroll. No interactions and no severity colour. The public disclaimer goes at the foot, as on the medicine page.

## 3. The data

Everything is built from committed inputs by `db:rebuild`, offline. Nothing is harvested and nothing is written at runtime.

- **Edition lists.** `db:pndf` already reads both editions. It also writes each edition's names as above: one row per name per edition, with the drug it matched (NULL when none), and for a combination its parts, each with its drug. "Matched" means the importer's own matcher, the one that writes `drug_formulary` today.
- **The changes.** A new hand-curated file, `db/data/pndf-changes.json`. One entry per circular: its number, the date as printed, its subject, its link, and the medicines it added. Each medicine is named as the September 2026 edition writes it, with the DDInter drug it is, or null. The importer resolves a drug by its exact DDInter name. A name that matches no drug fails the run and writes nothing, as `combination-names.json` does.
- **Editions are data.** The website holds no list of editions; the API says which exist, latest first, with each one's source document.
- New tables get lines in `grants.sql` (SELECT for `medguard_app`) and `fingerprint.sql`, and a privilege decision in the test that checks every table has one. Exact table shapes are left to the plan.
- **API.** One public route, identity only, under the public rate limit: `GET /api/public/formulary?edition=` returns the editions, the changes and the chosen edition's names. It is bounded by one edition's size, about 760 rows. The medicine profile (`GET /api/public/medicines/:key`) gains the base medicine's record: its editions, and the circular that added it, if any.
- **Integrity tests**, pinned in `test/integration.test.js`:
  - Every medicine a recorded circular added is a name in the September 2026 edition.
  - A recorded drug is listed by `pndf` and not by `pndf-2022-11`.
  - Every circular has a date, a link and at least one medicine.
- The About page's PNDF attribution names both editions and the circulars. They are works of the Government of the Philippines (RA 8293 §176.1).

## 4. Curation

This is part of the build, not a later step, and is recorded in `docs/audit/2026-10-31-formulary-record.md`.

- Read every DOH Department Circular since 2 November 2022 that includes a medicine in the PNDF, from hta.dost.gov.ph's issuances and uploads, the PhilHealth advisories (PA2024-0026, PA2025-0013, PA2025-0060) and the workbook's issuance log.
- Record a medicine only when **all** of these hold:
  - the circular itself was read;
  - the medicine is not in the November 2022 PDF, checked by hand;
  - the medicine is in the September 2026 edition.
- A circular whose medicine is not in the September 2026 edition is left for the next edition (my call). The record is then exactly what came on between the two editions, and the first integrity test holds.
- Where sources disagree on a date (rotavirus vaccine, DC 2024-0051: 11 January or 8 February 2024), the circular's own date wins. A circular that cannot be found is left out and listed in the record doc.
- Account for each of the 49 drugs only 2026 lists: a route variant, a 2022 name that matched nothing (which name), or a recorded circular.
- Circulars are linked, not copied into the repo (my call; the cost is a link that may die).

Known so far, each to be confirmed from the circular itself:

| Circular | Date printed | Medicines |
|---|---|---|
| DC 2022-0593 | 9 Nov 2022 (from PhilHealth) | Remdesivir |
| DC 2022-0625 | to confirm (6 or 15 Dec 2022) | Abiraterone |
| DC 2023-0169 | 11 Apr 2023 | Dapagliflozin |
| DC 2023-0282 | 22 Jun 2023 | Apixaban, rivaroxaban |
| DC 2024-0051 (and -A) | to confirm | Rotavirus vaccine |
| DC 2024-0498 | 22 Nov 2024 | Levonorgestrel IUD and implant |
| DC 2025-0341 | 11 Aug 2025 | Pretomanid, factor VIII inhibitor bypassing activity |
| DC 2026-0216 | 20 Mar 2026 | Aflibercept, ranibizumab (the dexamethasone implant is a preparation) |
| DC 2026-0218 | May 2026, day to confirm | Atezolizumab, bevacizumab, lenvatinib |
| DC 2026-0221 | 30 Apr 2026 | Erlotinib, gefitinib, afatinib |
| DC 2026-0422 | 20 Jul 2026 | Ezetimibe |
| DC 2026-0442 (-A, 28 Aug 2026) | 20 Jul 2026 | Paroxetine, vortioxetine |

Still to read: DC 2026-0217, 2026-0311, 2025-0094-A, 2023-0551, 2026-0396, 2026-0441, 2026-0459, 2026-0537, 2025-0279, 2022-0044, 2023-0537, 2023-0059, 2023-0060, 2023-0061. Each is a medicine, a preparation, or neither.

## 5. Branch and release

- Branch `feature/formulary-record`, cut from `feature/page-reorganisation` (PR #57), with `feature/pndf-2022` merged in, so the 2022 commits keep their history. It opens as a PR stacked on #57.
- Demo on 14 November 2026. The order stays: #56, then #57, then this. If it is not ready in time, it ships after the demo (owner, 2026-10-31). There is one release before the 14th, with the owner's go-ahead: Cloud SQL rebuilt and fingerprinted equal to local, then the API (it only adds a route and fields), then the website.
- CLAUDE.md, `docs/audit/README.md`, `db/data/README.md` and `docs/audit/report-notes.md` are updated with the build.

## Left to the builder

Table shapes; how the importer stores a combination's parts; whether the edition sits in the address; the sort order of names that begin with a number ("0.9% Sodium Chloride"); the page's layout within the existing design tokens and shared classes.
