# Philippine FDA import: what the register gave

**Date:** 2026-10-23 · **Type:** build record and measurement · **Status:** built and committed
on branch `feature/ph-fda-brands`, since merged into `main` and `develop` (2026-10-24), imported locally, then on Cloud SQL and deployed on
2026-10-23 (§11).
Design: [`2026-10-22-ph-fda-brands-spec.md`](./2026-10-22-ph-fda-brands-spec.md). Plan:
[`2026-10-22-ph-fda-brands-plan.md`](./2026-10-22-ph-fda-brands-plan.md). Every number below
comes from the runs named beside it, on the local `medguard` database.

## 1. What was harvested, and how

The FDA Verification Portal (`verification.fda.gov.ph`) has no bulk file, and its search feed
refuses an empty query and anything under three characters. `db/phfda-harvest.js` therefore
searched it once for every name MedGuard knows for its drugs, and kept the drug (`cdrr`) results.

| | |
|---|---|
| Search terms | 2,213 (DDInter names, generics, curated and PNDF aliases, brackets removed) |
| Refused by the feed | 0 |
| Registrations, de-duplicated by number | **32,627** |
| Distinct brand strings | 22,830 |
| Rows with no readable expiry date | 0 |
| Harvest date in the file | 2026-10-22 (UTC) |
| Wall time | about 11 hours, 19:24 on 22 October to 06:25 on 23 October (local) |

- **Pacing.** One request at a time, 5 s after each answer, and a minute when
  `x-ratelimit-remaining` fell to 1. The portal itself took about 13 s to answer, so a term cost
  about 18 s, not the plan's 5 s; the harvest took three times the estimated 3½ hours.
- **Stops.** One: three network failures in a row at "oritavancin" (03:00). The progress was
  kept, the run resumed, and "oritavancin" answered on its first try. One transient failure at
  "rosuvastatin calcium" recovered on retry.
- **No result cap.** The largest answers were paracetamol 1,307 rows (as in the probe), ascorbic
  acid 1,297 and amlodipine 1,014: none is a round number.
- **Classification spellings.** Nineteen in all. Seventeen map to one of the FDA's three classes,
  misspellings included ("Over-the-Couter (OTC) Drug", "Prescriptio Drug )Rx)"). Two do not, and
  are never guessed: a blank (5 rows) and "Prescription Drug (OTC)" (1 row), which names two
  classes.
- **Not kept:** the raw row total before de-duplication. The progress file that held it is
  deleted when a harvest completes; at 1,500 terms it stood at 33,889.

## 2. The funnel

`node db/import-phfda.js --dry-run`, after the corrections of §3:

| Step | Rows |
|---|---|
| Registrations | 32,627 |
| Export only | −48 |
| Veterinary | −942 |
| No expiry date | 0 |
| Expired by the harvest date | 0 |
| No brand ("None", "Unbranded", blank) | −3,822 |
| No usable ingredient | −1 |
| Brand is a drug's own name | −17 |
| **Candidates** | **27,797** |
| Complete: every ingredient a DDInter drug | 24,233, of them 2,951 combinations |
| Held back | 3,564 |

The feed lists current registrations only, so nothing was expired against the harvest date.
Complete candidates collapse to **19,039 products under 19,013 brands, on 740 drugs**, 2,260 of
them combinations: one product per brand and ingredient set, so a brand's several strengths are
one product. Two rebuilds from the committed file store the same products (§6).

## 3. Corrections, each checked

66 entries in `CORRECTIONS` (`db/phfda-normalise.js`), found with
`node db/import-phfda.js --dry-run --suggest`. Each was checked three ways:
- RxNorm's exact match for the corrected name is an ingredient (IN) or a precise ingredient (PIN);
- WHO's ATC index lists the substance;
- the corrected key lands on one DDInter drug, through the importer's own matcher.

The first and third were checked for every entry, by script. For the WHO index, the groups
C08CA, B03BA, J07BC, A16AX, N03AG, C09CA, J01CR and B03AC were fetched; the remaining entries
are standard INNs.

| Register's key | Correction | RxNorm | WHO ATC | DDInter drug | Products |
|---|---|---|---|---|---|
| olmesartan medoxomil | olmesartan | 321064 IN | C09CA08 | Olmesartan | 76 |
| levocetirizine dihydrochloride | levocetirizine | 356887 IN | R06AE09 | Levocetirizine | 63 |
| co-amoxiclav | amoxicillin + clavulanic acid | 723 IN; 21216 PIN | J01CR02 | Amoxicillin; Clavulanic acid | 26 |
| methylcobalamin | mecobalamin | 29421 IN | B03BA05 | Mecobalamin | 16 |
| leuprorelin | leuprolide | 42375 IN | L02AE02 | Leuprolide | 15 |
| hydrocortisone acetate | hydrocortisone | 5492 IN | H02AB09 | Hydrocortisone | 13 |
| divalproex | valproic acid | 11118 PIN | N03AG01 | Valproic acid | 13 |
| bupivacaine hydrochloride in dextrose | bupivacaine | 1815 IN | N01BB01 | Bupivacaine | 13 |
| ketorolac tromethamine | ketorolac | 28200 PIN of 35827 | M01AB15 | Ketorolac | 6 |
| polymyxin-b-sulfate | polymyxin b | 8536 IN | J01XB02 | Polymyxin B | 11 |
| chlorhexidine digluconate | chlorhexidine | 2358 IN | D08AC02 | Chlorhexidine | 11 |
| hepatitis b vaccine | hepatitis b surface antigen vaccine | 797752 IN | J07BC01 | Hepatitis B Vaccine (Recombinant) | 9 |
| ethyl alcohol | ethanol | 448 IN | D08AX08 | Ethanol | 9 |
| isosorbide-5-mononitrate | isosorbide mononitrate | 28004 PIN | C01DA14 | Isosorbide mononitrate | 7 |
| tocopherol | vitamin e | 11256 IN | A11HA03 | Vitamin E | 6 |
| suxamethonium | succinylcholine | 10154 IN | M03AB01 | Succinylcholine | 3 |
| recombinant human erythropoietin alfa | epoetin alfa | 105694 IN | B03XA01 | Erythropoietin | 3 |
| s-amlodipine | levamlodipine | 2376944 IN | C08CA17 | Levamlodipine | 2 |
| levomepromazine | methotrimeprazine | 6852 IN | N05AA02 | Methotrimeprazine | 2 |
| alpha lipoic acid, alpha-lipoic acid | thioctic acid | 6417 PIN | A16AX01 | Lipoic acid | 4 |
| chorionic gonadotropin | human chorionic gonadotropin | 340705 PIN | G03GA01 | Chorionic Gonadotropin (Human) | 1 |
| cinchocaine | dibucaine | 3339 IN | D04AB02 | Cinchocaine (topical) | 1 |
| folinic acid | leucovorin | 6313 IN | V03AF03 | Leucovorin | 1 |
| resorcin | resorcinol | 35382 IN | D10AX02 | Resorcinol (topical) | 1 |
| valproate semisodium | valproic acid | 11118 PIN | N03AG01 | Valproic acid | 1 |
| 40 more misspellings, one product or a few each | for example metformin (7 spellings, 10 products), losartan (3 spellings), phenylephrine (2), cyanocobalamin (2) | IN | the INN | the drug of that name | 44 |

Kinds: 41 misspellings, 18 synonyms, 6 salts or esters the register states but DDInter holds only
as the moiety (olmesartan medoxomil, levocetirizine dihydrochloride, chlorhexidine digluconate,
hydrocortisone acetate, bupivacaine in dextrose, ketorolac tromethamine), and one missing "+"
(co-amoxiclav).

**Considered and not made:**
- **A different moiety**, however close the spelling: buclizine (64 products) is not cyclizine;
  dexketoprofen (18) is not ketoprofen; flucloxacillin (10) is not cloxacillin;
  dexchlorpheniramine (4) is not chlorpheniramine; esflurbiprofen is not flurbiprofen.
  "Apagliflozin" could be dapagliflozin or canagliflozin.
- **"Stardine"**, whose row has its brand and generic swapped: the brand reads "Povidone- Iodine".
  It is not stavudine.
- **Mixtures and classes:** multivitamins, vitamin B-complex, "vitamins B9", omega-3, "retinyl".
- **No WHO entry:** garlic extract; and iron sucrose, whose group B03AC names no substance. The
  register's own text is clear in "Iron (as Iron Sucrose)" (29 products) and "Iron (as Ferric
  Hydroxide Sucrose Complex)" (13), and RxNorm agrees (24909 for both), but the rule needs WHO too.
- **A salt the register does not state:** "iron sulfate" and "ferrous sulfate" would land on
  "Ferrous sulfate anhydrous", the only form DDInter holds.
- **"0 9"**: "0.9% Sodium Chloride" reduced by the trailing-salt rule. A correction keyed on
  "0 9" could misfire.
- **"beclometasone diproprionate"** (1 product): its right value is a salted key, which the
  correction test does not accept.

## 4. What was held back

627 ingredients, in the `phfda` section of `db/data/ingredients-not-in-ddinter.json`:
- 598 that DDInter lacks;
- 23 salts the salt guard kept, because DDInter holds another salt of the same moiety as its own
  drug and this one does not match it: "Iron (as Ferrous Fumarate)" and the other iron and
  calcium salts;
- 5 that DDInter holds only as route variants, and the ingredient does not say which:
  naphazoline 8, oxymetazoline 9, salicylic acid 27, silver nitrate 1, tetrahydrozoline 4.

**The 20 most common**, by products: zinc 492, multivitamins 336, tazobactam 295, sulbactam 236,
guaifenesin 223, menthol 171, camphor 148, thiamine mononitrate 136, minerals 106,
povidone-iodine 89, thiamine 89, buclizine 64, vitamin B-complex 64, vildagliptin 55,
hydroquinone 54, domperidone 49, eucalyptus oil 48, calcium 39, ferrous sulfate 34, lysine 34.

Tazobactam and sulbactam hold back every piperacillin + tazobactam and ampicillin + sulbactam
product: DDInter has the penicillins but not the inhibitors. Hyoscine butylbromide stays held
back on purpose. It is butylscopolamine, a different moiety from DDInter's Scopolamine.

## 5. The owner's test brands

`resolveEntries` and `searchDrugs`, before (spec §1) and after:

| Brand | Before | After |
|---|---|---|
| Biogesic | found, through its Singapore registration | a Philippine and Singapore product: Acetaminophen |
| Neozep | not found | **ambiguous**: Acetaminophen + Chlorpheniramine + Phenylephrine (the syrup), or Chlorpheniramine + Phenylephrine (the drops) |
| Bioflu | not found | Acetaminophen + Chlorpheniramine + Phenylephrine |
| Alaxan | not found | Acetaminophen + Ibuprofen |
| Medicol | not found | Ibuprofen |
| Solmux | not found | not found: carbocisteine is not in DDInter, and is held back |

Plain Solmux is carbocisteine alone, so no name MedGuard searches finds it. Its ingredient
reaches the held-back list through Solmux Broncho, found through salbutamol. The probe's 14
Solmux rows came from searching the brand, which the harvest never does.

## 6. Coverage, classes and reproducibility

**Brand coverage** (`node db/pipeline-stats.js`), drugs in at least one live product: before
1,361 of 1,939 (70.2%), after **1,410 (72.7%)**. The Philippine products alone cover 740 drugs
(38.2%), mostly ones the US and Singapore already covered.

**Supply classes**, drugs per class:

| Country | Class | Drugs |
|---|---|---|
| PH | Prescription drug (`rx`) | 697 |
| PH | Over-the-counter (`otc`) | 63 |
| PH | Household remedy (`hr`) | 13 |
| SG | Prescription only (`rx`) | 624 |
| SG | Pharmacy only (`pharmacy`) | 35 |
| SG | General sale (`general`) | 38 |

**Reproducible.** `npm run db:rebuild` ran twice. Both times the Philippine import read
`inserted 0, unchanged 19039, removed 0`, and the fingerprints were identical:
- products 24,711 (`e10a1476…`);
- drug_legal_status 1,470 (`4bc0ae50…`);
- every other reference table unchanged.

The importer makes no request: `rxnav.js` is imported only behind `--suggest`.

## 7. Found on the way

- **25 brand strings are now ambiguous across countries.** Each had one ingredient set in
  the US or Singapore and gained a different Philippine one. The register says so, row by row. The
  Philippines has local brands that share foreign names:

  | Brand | Philippines | Elsewhere |
  |---|---|---|
  | Levitra | levetiracetam | vardenafil (US) |
  | Cleocin | clarithromycin | clindamycin (US) |
  | Elavil | allopurinol | amitriptyline (US) |
  | Doxil | doxycycline | doxorubicin (US) |
  | Tricor | tetracycline | fenofibrate (US, SG) |
  | Lodine | felodipine | etodolac (US) |
  | Uristat | febuxostat | phenazopyridine (US) |

  MedGuard reports each as ambiguous and lists the candidates, so a box from either country is
  never silently read as the other. That is the product model doing its job; a pharmacist
  reading these brands should still know that the name alone does not say which.
- **Enhertu** is trastuzumab deruxtecan in the Philippines and plain Trastuzumab among the US
  products. The US mapping looks wrong (RxNorm's fam-trastuzumab deruxtecan); not fixed here.
- **`getDrugInfo('Acetaminophen')`** named all 479 pooled brands: about 5,460 characters, twice
  (content and structuredContent). It now names 20 and says "20 of 479": about 350 characters.
- **The full integration suite takes 48 s**, of which "every product brand resolves to its
  product" is 45 s now that there are 24,711 products. CI runs without a database and skips it.

## 8. The final review's finding: iodine is not iohexol

A fresh whole-branch review found that the register writes contrast agents by their iodine
content: "Iodine (as Iohexol)", "Iodine (as Iopamidol)". The salt rule dropped the bracket, so
eight products (Unihexol 350, Saphiodine, Radiostar-300 and -350, Hexollen-B300 and -B350,
Ashexol-350, Pamidol 370) were stored as elemental Iodine, which has three DDInter rows.
Iohexol has 325 and Iopamidol 337. **Unihexol 350 + Metformin read as an all-clear, where
DDInter grades Iohexol + Metformin Major.**

The rule now: an "(as Y)" that names a substance rather than salt words, where Y is a DDInter
drug the part's own name does not reach, is never reduced to the bare name, and the part is held
back ("iodine iohexol"). "Valproic Acid (as Sodium Valproate)" names one drug twice and still
matches. A scan of every "(as Y)" in the register found 15 such patterns. All but one were
already held back or unmatched. The exception was "Ketorolac (as tromethamine)": tromethamine is
the salt, but DDInter also lists it as a drug, so the rule held back one ketorolac product. A
checked correction (`ketorolac tromethamine` → ketorolac) restores it, and five more registered
as "Ketorolac Tromethamine". Net: eight products removed, four added.

The same review found:
- "For Export Use Only", a spelling the export filter missed (one row, then held back only by its
  iron ingredient);
- two "sold" sentences left on Compare;
- an MCP test whose word-boundary regex had been written as control characters, so its negative
  assertion could never fail.

All four are fixed, each with a test that failed first.

## 9. Departures from the spec

From the plan's "Measured since the spec", and this build:
- **Pace.** One request every 5 s, not 3 s, because the portal allows 15 a minute. The portal's
  own answer time made it about 18 s per term in practice.
- **Terms.** 2,213, not 2,403, since a variant's bracketed suffix repeats an existing name.
- **Compare folds a long list** after 24 brands. Philippine paracetamol alone has 416
  single-ingredient brands.
- **The drug profile's pooled brands are capped** at 20 for the tools, with a count.

## 10. Follow-ups

- **Singapore's variant guess.** Singapore still takes the lowest id among several variants
  (nine products on "Salicylic acid (sodium)"); the Philippines holds them back. Aligning them
  would change Singapore's products.
- **Other sources for the held-back list**: carbocisteine, guaifenesin, zinc, tazobactam,
  sulbactam and the rest. The owner's words: "keep them in a list first and check if there are
  other sources for it".
- **Reading "Iron (as X)" as X** in the normaliser would bring back iron sucrose (42 products)
  and the iron salts DDInter does hold, without a correction.
- **"0.9% Sodium Chloride"** loses its name to the salt rule; a leading strength should be
  stripped before it.
- **The FDA email**, if a reason comes up.

## 11. Rollout (2026-10-23)

On the owner's word, in the corrected order of the plan's Task 12: back up, then the clients,
then the API, then the database.

1. **Backup.** `gs://medguard-501507-db-backups/medguard-2026-10-23-pre-phfda.sql.gz` (1.1 MiB).
   The dump holds all 14 tables: 8 reference tables and 6 account tables.
2. **MCP.** `medguard-mcp-00005-ssl`. `/health` answers, and `tools/list` gives the five tools.
3. **Website.** Firebase Hosting, built against the deployed API. The bundle names no localhost.
4. **API.** `medguard-api-00008-skb`. `/health` reports the database up; `/openapi.json` lists
   `otc` and `hr`.
5. **Database.** `db:rebuild` ran on Cloud SQL through the Auth Proxy, by the guarded script, in
   809 s. It refuses any target without `cloudsql.*` settings.
   - The US and Singapore imports reported `unchanged`.
   - The Philippine import reported `inserted 19039`.
   - Fingerprinted with `COLLATE "C"`: every reference table equals local's (products 24,711
     `e10a1476…`, drug_legal_status 1,470 `4bc0ae50…`, interactions 160,235 `4dc7a49a…`).
   - All six account tables are unchanged from before.

**Checked live** (`medguard-501507.web.app` and the deployed API):
- Compare opens on the Philippines.
- Biogesic reads "Registered in the Philippines as", "Varies by preparation", then 24 brands
  and "All 416 brands".
- Neozep says it matches several products, and the API answers it as ambiguous with the syrup
  and the drops.
- Singapore reads "Registered in Singapore as".
- Solmux and Unihexol 350 answer "Drug not found", never an all-clear.
- Bioflu is a product: acetaminophen, chlorpheniramine and phenylephrine.

**Rollback:**
- API `medguard-api-00007-k88`.
- MCP `medguard-mcp-00004-r44`.
- Website: the previous Hosting release.
- Database: the backup above.

## 12. The agent learns countries (2026-10-23)

The agent reaches data only through the MCP tools, so its numbers were live from the rollout.
But nothing had told it about countries, and the tools hid the one fact a Manila pharmacist
needs: for "Levitra", the agent saw two products, levetiracetam and vardenafil, with no country.

**What changed:**
- **API.** `GET /api/drugs/:name` gives a drug's `markets`: per country, its first 10 brands,
  how many there are, and its supply classes. The pooled `brand_names` stays for older clients.
- **MCP.**
  - Every product a tool names carries its countries, `[PH; product 123]`.
  - `getDrugInfo` lists brands and supply class by country, "registered as" for the
    Philippines and Singapore, "sold as" for the US, each class in its own regulator's words.
  - It says a combination has no supply class on file.
- **Agent.** The instruction gains a `<countries>` block: name every brand's country, never
  assume one, say "registered" and never "sold" for the two registers, and report supply classes
  only as stated, never inferred for a combination from its ingredients. The `name-resolution`
  skill carries the detail.

**Grounding evaluation**, 18 questions (15 existing, 3 new) on the local stack with
`gemini-3.6-flash`. With the owner's approval, about 19 billed turns plus tool round trips:
18 questions, one retry, and an earlier attempt that a session end cut off after at most one
turn.
- **17 of 18 grounded, as before.** The one without a lookup is Q15: it declines dosing
  advice, as in the previous run.
- **Severity faithful 11 of 11, negatives distinct 3 of 3.**
- **Q13** first hit Vertex 429 RESOURCE_EXHAUSTED, Google's quota, and was retried once on its
  own. It passed, listing warfarin's brands and supply classes by country.
- **Two expectations were corrected after the run, and the answers rescored without a model call:**
  - Q5 (digoxin + amiodarone) now expects the "not checkable" answer, which the data has given
    since 2026-09-20.
  - Q17 (Neozep) accepts checking each product by its id with labelled results, and asking
    which. A union of the two products, or one unlabelled result, would still fail.
- **Read by hand:**
  - Q16 names Levitra's two medicines, each with its country (US "sold", PH "registered", with
    its supply class), and asks which box it is.
  - Q17 lists both Neozep products, checks each with warfarin separately, and asks which is
    being dispensed.
  - Q18 says Solmux is not in the reference data, explicitly not a safety finding.

**Deployed:**
- API `medguard-api-00009-d7p`, then MCP `medguard-mcp-00006-7r6`, then agent
  `medguard-agent-00005-bcv`. The agent is still private: an unauthenticated call gets 403.
- The live MCP gives warfarin's brands by country and Levitra's two products with their
  countries.
- **Rollback:** API `00008-skb`, MCP `00005-ssl`, agent `00004-rmj`.

