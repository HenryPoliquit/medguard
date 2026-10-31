# Formulary record: the circulars read (2026-10-31)

What `medguard-api/db/data/pndf-changes.json` holds, and why. It follows the curation rules in `docs/audit/2026-10-31-formulary-record-spec.md` §4. A medicine is recorded only when all three of these hold:

- the circular itself was read;
- the medicine is not in the November 2022 PDF, checked by hand;
- the medicine is a name in the September 2026 release.

The date recorded is the one printed on the circular. Each date and number was read from the scan by eye wherever the PDF's text layer garbled it.

## 1. Where the circulars came from

- **hta.dost.gov.ph.** Its sitemap (`wp-sitemap-posts-*.xml`) lists every issuance, assessment and recommendation page. Each assessment page names the Secretary of Health's decision and links the circular's PDF. The site stopped posting circulars as articles in early 2023, so later circulars were found through those assessment pages.
- **PhilHealth advisories** PA2024-0026, PA2025-0013 and PA2025-0060, as leads only. They disagree with the circulars on at least one date (§4).
- **The 2026-only list.** Every drug the September 2026 release lists and the November 2022 list does not: 49 drugs (§3). Also every September 2026 name with no counterpart in the 2022 text.
- **The absence checks.** Each was made twice: against `pndf-2022-11.json` (names, parts and other names) and against the 2022 PDF's whole text. The PDF search was checked with names the list does hold (paracetamol, artesunate, levonorgestrel, ranitidine, dexamethasone), and it found every one.

## 2. Circulars read

| Circular | Date printed | Subject (short) | Verdict | Recorded |
|---|---|---|---|---|
| DC 2022-0580 | 28 Oct 2022 | Final priority list of HTA topics for 2022 | Neither: a list of topics to assess | — |
| DC 2022-0593 | 9 Nov 2022 | Inclusion of remdesivir for adults | Medicine | Remdesivir |
| DC 2022-0625 | 6 Dec 2022 | Inclusion of abiraterone acetate, non-inclusion of enzalutamide | Medicine | Abiraterone (as Acetate) |
| DC 2023-0169 | 11 Apr 2023 | Inclusion of dapagliflozin 10 mg | Medicine | Dapagliflozin |
| DC 2023-0282 | 22 Jun 2023 | Inclusion of apixaban, dabigatran, rivaroxaban | Medicines | Apixaban, Dabigatran, Rivaroxaban |
| DC 2024-0498 | 11 Dec 2024 | Inclusion of new drugs in the PNDF | Medicines and preparations | Dapivirine; Sodium Chloride + Potassium Chloride + Calcium Lactate Pentahydrate |
| DC 2025-0341 | 11 Aug 2025 | Inclusion of drugs in the PNDF | Medicines and preparations | Pancreatin, Pretomanid, Pyronaridine (as Tetraphosphate) + Artesunate, Factor VIII Inhibitor Bypassing Activity, Japanese Encephalitis Vaccine, Silver Diamine Fluoride |
| DC 2026-0216 | 20 Mar 2026 | Inclusion of aflibercept, ranibizumab and the dexamethasone implant | Medicines and a preparation | Aflibercept, Ranibizumab |
| DC 2026-0217 | 20 Mar 2026 | Inclusion of the meningococcal ACWY conjugate vaccine | Preparation (§4) | — |
| DC 2026-0218 | 20 Mar 2026 | Inclusion of atezolizumab + bevacizumab, and lenvatinib | Medicines | Atezolizumab, Bevacizumab, Lenvatinib |
| DC 2026-0221 | 30 Apr 2026 | Inclusion of erlotinib, gefitinib, afatinib | Medicines | Erlotinib, Gefitinib, Afatinib |
| DC 2026-0422 | 20 Jul 2026 | Inclusion of ezetimibe 10 mg | Medicine | Ezetimibe |
| DC 2026-0442 | 20 Jul 2026 | Inclusion of paroxetine and vortioxetine | Medicines | Paroxetine (as Hydrochloride), Vortioxetine |
| DC 2026-0442-A | 28 Aug 2026 | Amends DC 2026-0442's indications | Neither: an amendment | — |
| DC 2024-0051-A | 13 Mar 2026 | Adds rotavirus vaccine's porcine-circovirus-free formulation | Preparation | — |
| DC 2025-0094-A | 13 Mar 2026 | Adds the film-coated tablet of the multiple micronutrient supplement | Preparation | — |
| DC 2026-0520 | 26 Aug 2026 | An additional preparation of abiraterone (500 mg) | Preparation | — |

The preparations in the recorded circulars, left out because the medicine was already listed:

- **DC 2024-0498:**
  - abacavir/lamivudine dispersible tablet;
  - donepezil 23 mg;
  - tenofovir + lamivudine + dolutegravir.
- **DC 2025-0341:**
  - plasma-derived coagulation factor VIII (2022: "Factor VIII Concentrate");
  - the infant pneumococcal conjugate vaccines (2022: PCV);
  - Tdap (2022: DTaP).
- **DC 2026-0216:** the dexamethasone implant.

## 3. The 49 drugs only the September 2026 release lists

- **Recorded circular (19):**
  - Abiraterone, Remdesivir, Dapagliflozin;
  - Apixaban, Rivaroxaban;
  - Pretomanid, Anti-inhibitor coagulant complex (Factor VIII Inhibitor Bypassing Activity);
  - Aflibercept, Ranibizumab (ophthalmic);
  - Atezolizumab, Bevacizumab, Lenvatinib;
  - Erlotinib, Gefitinib, Afatinib;
  - Ezetimibe, Paroxetine, Vortioxetine;
  - and the rotavirus vaccine, which is left out (§4).

  That makes 18 recorded and 1 left out.
- **A 2022 name that matched nothing (8):**
  - Calcium chloride and Calcium lactate (2022: "Calcium");
  - Zinc gluconate and Zinc sulfate (2022: "Zinc");
  - Medroxyprogesterone acetate (2022: "Medroxyprogesterone");
  - Hepatitis A Vaccine (2022: "Hepatitis A Inactivated Vaccine");
  - Varicella zoster vaccine (2022: "Live Attenuated Varicella Vaccine");
  - Sodium iodide (2022: "Sodium Iodide 1311").
- **Route variants (21):**
  - Atropine, Betaxolol, Brimonidine, Brinzolamide, Cyclosporine, Dexamethasone, Phenylephrine, Pilocarpine, Prednisolone, Timolol and Tropicamide (ophthalmic);
  - Betamethasone, Calcipotriol, Clobetasol, Fluocinonide, Hydrocortisone, Imiquimod, Iodine, Miconazole and Salicylic acid (topical);
  - Fluticasone (nasal).
- **Levonorgestrel (1)**, left out (§4).

These total 19 + 8 + 21 + 1 = 49.

Several other September 2026 names match no DDInter drug and have no counterpart in the 2022 text. Those not recorded are §4's last item. The rest are the 2022 names written differently, for example:

- "Regular Insulin" (2022: "Regular, Insulin");
- "Varicella Zoster Immunoglobulin (VZIG)";
- "Artemether + Lumefantrine" (2022: "Lumefantrin");
- "Dimercaptopropane-Sulfonate" (2022: "Dimercaptopropane-sulphonate");
- "Modified Fluid Gelatin";
- the potassium phosphates;
- the DTP and Hib combinations;
- "Vitamin B1 + Vitamin B6 + Vitamin B12".

## 4. Left out

- **Levonorgestrel** (DC 2024-0498, IUD and implant). The 2022 PDF lists "Ethinylestradiol + Levonorgestrel", so the medicine is in the November 2022 list, inside a combination. "Added to the PNDF" on levonorgestrel's page could be read as never listed before, so the rule excludes it. Its page keeps the plain line.
- **Rotavirus vaccine** (DC 2024-0051). The original circular was not found on hta.dost.gov.ph, DOH's sites or by web search. Its amendment, DC 2024-0051-A (read), says the original is "dated February 8, 2024". PhilHealth's PA2025-0013 gives 11 January 2024. The page keeps the plain line until the original is read.
- **Multiple Micronutrient Supplement** (DC 2025-0094). The original was not found. Its amendment, DC 2025-0094-A (read), says "dated March 3, 2025". A DOH issuance list also gives a "DM No. 2025-0094" dated 20 February 2025, which may be another document. Not recorded. The 2022 list has "Micronutrient Powder", a different product.
- **Meningococcal ACWY conjugate vaccine** (DC 2026-0217). The 2022 list has "Meningococcal polysaccharide vaccine", so the medicine (a meningococcal vaccine) was listed. Left out as a preparation.
- **Circulars whose medicine is in the 2022 list**, so they are either before it or a new preparation of a listed medicine, and were not opened:
  - DC 2022-0537 (insulin glargine);
  - DC 2022-0560 (zoledronic acid);
  - DC 2023-0059 (deferasirox);
  - DC 2023-0060 (epoetin alfa);
  - DC 2023-0061 (filgrastim);
  - DC 2026-0311 (pneumococcal vaccine for adults 60 and over);
  - DC 2026-0461 (levothyroxine 12.5 and 25 mcg).
- **Not read at all:** DC 2022-0044, 2023-0537, 2023-0551, 2025-0279, 2026-0396, 2026-0441, 2026-0459 and 2026-0537. Every September 2026 name absent from the 2022 list is accounted for in §3 and in this section. So an unread circular can only add a preparation of a medicine already listed, or one of the three names below. Nothing it says can make a recorded line false. At most, a name goes without its "Added" tag.
- **Names new in September 2026 with no circular found:**
  - "Sodium Bicarbonate + Glutamic Acid + Tartaric Acid + Silicon resin";
  - "Iodine + Potassium Iodide", where the 2022 list has "Iodine" and it may be the same solution;
  - "Multiple Micronutrient Supplement" (above).

  They are listed on the Formulary page with no "Added" tag.

## 5. A public copy of the September 2026 release

None was found: not on pnf.doh.gov.ph, which is the electronic PNDF and not the release, not on doh.gov.ph, and not by web search. DOH sent the workbook as a file. The edition is named on the Formulary page without a link.

## 6. What the formulary is, in DOH's words

DC 2025-0341 (11 August 2025), first paragraph, read from the scan:

> Pursuant to Republic Act No. 6675, otherwise known as the Generics Act of 1988, which advocates the use of drugs by their generic names through a rational system of procurement and distribution, and in accordance with Republic Act No. 9502 and Executive Order No. 49, the Philippine National Drug Formulary (PNDF) or Essential Drugs List shall serve as the mandatory basis for the procurement of drug products by the Department of Health (DOH) and all government entities.

The same sentence opens DC 2026-0422, DC 2026-0442, DC 2024-0051-A and DC 2025-0094-A. The Formulary page quotes its last clause with DC 2025-0341 as the source.
