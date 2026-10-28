# PNDF names: corrected, matched through RxNorm, searchable

**Date:** 2026-10-21 · **Type:** design · **Status:** approach approved in chat by the owner
("Looks good continue working"), building on `feature/pndf-import`, local only. Refines
[`2026-10-21-pndf-import.md`](./2026-10-21-pndf-import.md), whose "no `alt_names` from the
PNDF" it replaces.

## 1. Why

The owner's direction, in their words:
- "Wrong spellings we correct."
- "We update what we have so that it has the correct names."
- "Have a way so that we match the other spellings. We might use the different names it can
  go by."
- Check each correction against WHO's official international names and RxNorm, and check every
  name, not only the ones spotted by eye.
- Whether corrected names become search names was left to the builder (decided in §4.3).

A Philippine pharmacist writes the PNDF's names: Calcium Folinate, Aciclovir, Sodium Valproate,
Amlodipine Besilate. MedGuard's names come from DDInter and RxNorm, which lean American. Today the
PNDF's Calcium Folinate neither flags Leucovorin's formulary listing nor finds it in search.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Every misspelling in the release is corrected before anything reads it. Only the correct
   spelling is ever matched, stored or searchable.
2. A PNDF generic matches its MedGuard drug when RxNorm says they are the same medicine, not
   only when the strings are equal.
3. The PNDF's names, corrected, become names people can search by, for the drug they match.
4. `db:rebuild` stays offline and reproducible from committed inputs.

**Non-goals:** combination products (co-amoxiclav, cotrimoxazole); renaming DDInter's drugs;
importing the WHO Model List; editing DOH's workbook; the display-class rule (audit §7); fixing
the Isosorbide identity (§6, recorded only).

**Anti-goals.** Any of these makes the change a failure even if everything else works:
- A misspelling becomes searchable or is stored anywhere.
- A PNDF name resolves to a different medicine. These must never match:
  - hyoscine butylbromide → scopolamine;
  - medroxyprogesterone enanthate → the acetate;
  - plain asparaginase → the Erwinia product;
  - prothionamide → ethionamide;
  - epoetin beta → epoetin alfa;
  - somatostatin → somatotropin;
  - isosorbide mononitrate → isosorbide.
- A new name equals a name another drug already carries.
- The rebuild starts to need the network.
- Singapore's brand matching changes without being measured.

## 3. What the sweep found (2026-10-21)

**The sweep.** Every distinct name the release holds was checked against RxNorm's exact match:
1,016 names in all, covering ingredients, other names, salts, salt forms and combination names.
RxNorm knows 818. The other 198 are mostly:
- IV fluids, nutrition and dialysis products;
- vaccines and sera named by disease;
- Philippine herbal medicines;
- salt words on their own.

Each miss was read, with RxNav's spelling suggestions beside it.

**Ten misspellings.** Each was checked against WHO's ATC index (which names substances by their
INN) and RxNorm:

| In the release | Correct | Where | WHO | RxNorm |
|---|---|---|---|---|
| Propylthiouracyl | Propylthiouracil | ingredient | H03BA02 propylthiouracil | IN 8794 |
| Mycophenolate Acid | Mycophenolic Acid | ingredient | L04AA06 mycophenolic acid | IN 7145 |
| Lumefantrin | Lumefantrine | ingredient (combination only) | P01BF01 artemether and lumefantrine | IN 847728 |
| Leuproreline | Leuprorelin | ingredient | L02AE02 leuprorelin | IN 42375 (leuprolide) |
| Ceftaxidime | Ceftazidime | other name of Ceftazidime | J01DD02 ceftazidime | IN 2191 |
| 5-fluoroyctosine | 5-fluorocytosine | other name of Flucytosine | J02AX01 flucytosine | → flucytosine 4451 |
| 4-methylprazole | 4-methylpyrazole | other name of Fomepizole | V03AB34 fomepizole | → fomepizole 15226 |
| Petroleum | Petroleum Jelly | other name of Petrolatum | (no INN) | → petrolatum 8091 |
| Tromethamol | Trometamol | salt, in Ketorolac (as …) | B05BB03 trometamol | ketorolac trometamol → 28200 |
| …(Fam. Boraglinaceae) | …(Fam. Boraginaceae) | other name of Tsaang Gubat | (botanical) | (botanical) |

Notes on the table:
- "Leuproreline" is the French form, which RxNorm accepts. WHO's English INN is leuprorelin.
- "Petroleum" on its own is a different RxNorm concept (324028, petroleum preparation), so it
  must not be matched as written.

**Not misspellings, left as written:**
- "Peginterferon Alfa 2A": only spacing and hyphens, which the loose pass already handles.
- Mesilate, Besilate and Camsylate: the WHO and US salt conventions.
- "Coagulation Factors II, VII, IX, X": a list, not a typo.

**Two more ATC errors**, for audit §6:
- Isosorbide (as 5-Mononitrate) is coded C01DA08, which is isosorbide dinitrate. The
  mononitrate is C01DA14.
- Hyoscine (as N-Butyl Bromide) is coded A03BA03, which is hyoscyamine. Butylscopolamine is
  A03BB01.

**A trial of the RxNorm rules in §4.2.** None of the 490 current matches was contradicted, and
457 were confirmed outright. The rest:
- **Not confirmed, for benign reasons.** A route variant shares the concept, or the drug's class
  differs: heparin's PNDF code, iron sucrose, sirolimus.
- **15 more generics matched,** including Aciclovir, Calcium Folinate, Sodium Valproate,
  Divalproex Sodium, Thiopental Sodium, Sodium Nitroprusside, Alendronate (as Sodium), Sodium
  Hyaluronate, Para-amino Salicylic Acid, Leuprorelin (as Acetate), Anti-D Immunoglobulin,
  Tetanus Toxoid, Factor VIII Inhibitor Bypassing Activity and both zinc salts.
- **2 wrong matches proposed, which the guards below remove:** Medroxyprogesterone (as
  Enanthate) → the acetate, through its bare moiety; and Asparaginase → the Erwinia product,
  because MedGuard's E. coli product has no RxNorm identity.

## 4. Design

### 4.1 Corrections

- **Location.** `CORRECTIONS` in `db/pndf-normalise.js` becomes the ten rows above, each keyed by
  the exact string in its field.
- **Where they apply.** `singleGenerics()` applies them as it reads the ingredient name, each
  other-name token and the salt. Every later step therefore sees only the correct spelling, and
  `matcher()` stops correcting on its own.
- **DOH's workbook** is never edited.
- **Stale corrections.** A correction whose wrong spelling no longer appears in the release is
  reported by the importer, so the list cannot rot when DOH fixes a typo.
- **Casing.** Corrected strings follow the PNDF's own casing, which is Title Case for names.

### 4.2 Identity through RxNorm

This applies only where the exact matcher finds nothing. The exact matcher is unchanged.

For each candidate name of a generic, in the matcher's order (salt form, name, suffix form, other
names), with two guards applied first:
- **G1.** The bare name of a salted generic is never a candidate. Medroxyprogesterone (as
  Enanthate) is not "Medroxyprogesterone".
- **G2.** A name that begins another drug's name is a family, not a drug: Asparaginase, beside
  "Asparaginase Escherichia coli". It is skipped unless it is itself a drug's name.

Resolution, using RxNorm's exact match and lower-cased queries:
1. **Concept.** A MedGuard drug whose cached rxcui (`rxnorm-cache.json`) is the concept the name
   resolves to. Route variants that share a concept go to the one without a bracketed route,
   when exactly one has none: Conjugated estrogens, not "(topical)". Several left means
   ambiguous, so stop.
2. **Moiety.** Otherwise take the concept's ingredient (the concept itself if it is an IN, its IN
   if it is a PIN). Find every MedGuard drug whose rxcui is that IN or any PIN of it.
   - One drug: that drug.
   - Several: the drug holding the IN itself, if exactly one does. Hydrocortisone Sodium
     Succinate → Hydrocortisone, not the butyrate.
   - Otherwise ambiguous.
3. **G3, the second key.** The generic's own ATC codes, at level 4, must share a class with the
   drug's `drug_classes`. If they share none, or either side has none, there is no match and the
   reason is reported.

The first candidate that passes all of this wins. Anything left unmatched is listed with its
reason: no RxNorm route, ambiguous, G2, or G3.

### 4.3 Search names (the owner left this decision to the builder)

For every generic that matches a drug, whether exactly or through §4.2, the candidate search
names are:
- its full name: the salt form if salted, "Name Vaccine" if suffixed, otherwise the name;
- its corrected other names.

A name is added to the drug only when all of these hold:
- No MedGuard drug carries it yet. If another drug carries it, that is a collision: report it
  and skip.
- G2 allows it.
- §4.2's resolution, including G3, lands on that same drug.

So "Amlodipine Besilate" is added because RxNorm knows the salt. "Amlodipine Camsylate" is not,
because RxNorm does not know it. "Yellow Fever" alone is never added.

**Where the names live.**
- `db/pndf-aliases.js` (`npm run db:pndf-aliases`) writes them to `db/data/pndf-aliases.json`.
  The file is committed and has the same shape as `inn-aliases.json`: drug name → names.
- It runs once per DOH release, since it calls RxNav, and never inside `db:rebuild`. The
  committed file is what makes the rebuild reproducible, and every new search name is a diff
  someone can read before it ships.
- The generator also prints, for any future release:
  - every name RxNorm does not know, with suggestions, which is how new typos surface;
  - the unmatched generics, with reasons;
  - collisions.
- It computes "names MedGuard already has" from `drug_name`, `generic_name`, `brand_names` and
  `inn-aliases.json`, never from the database's `alt_names`. Otherwise its own last output would
  hide the names it should re-emit.
- **Self-check.** It re-runs the exact matcher with the new names added and fails if any generic
  would land on a different drug than intended.

### 4.4 Seeding

`db/seed-aliases.js` loads both files.
- Each drug's `alt_names` is the union: curated names first, then PNDF names, de-duplicated
  ignoring case.
- It clears every drug's `alt_names` first, inside one transaction. The comment says "replaced
  wholesale", but a key removed from the file currently keeps its old names. With a generated
  file that changes every release, that gap matters.
- A key that matches no drug is still reported, naming its file.

### 4.5 Importer

- `db/import-pndf.js` still writes no names. It now matches through the seeded aliases, so the
  §4.2 matches reach `drug_formulary` with no network call.
- It prints how many corrections it applied and any stale ones.
- The header comment changes to match.

## 5. Effects to measure, not assume

Run `db:rebuild`, then record these against the 2026-10-21 figures:
- drugs flagged in `drug_formulary` (432);
- the not-checkable share of formulary pairs (20.6%);
- alias count (65 names on 53 drugs);
- Singapore resolution: `import-hsa.js` matches ingredients through `alt_names`, and its
  `normaliseIngredient` strips salts, so INN names such as Aciclovir can newly resolve HSA
  products (649 drugs, 2,210 brands);
- `pipeline-stats`.

Every test suite must still pass. The brand-coverage and identity assertions in
`test/integration.test.js` are the ones most exposed.

## 6. Found on the way, not fixed here

MedGuard's **Isosorbide** has cached rxcui 28004 and class C01DA. That rxcui is isosorbide
mononitrate's, and C01DA is the organic nitrates. Its own `ingredient_rxcui` is 6057, and RxNorm
resolves "isosorbide" to 6057. If DDInter's Isosorbide is the osmotic diuretic, Compare shows it
under the wrong class. Because Isosorbide and Isosorbide mononitrate now share a concept, §4.2
correctly calls "Isosorbide 5-Mononitrate" ambiguous, so that generic stays unmatched until this
is fixed. It belongs with the enrichment identity work, not here.

**Resolved 2026-10-28.** DDInter's own page for Isosorbide (DDInter988) calls it an organic
nitrate, the oral osmotic form being discontinued, and its Major rows are with sildenafil,
tadalafil, vardenafil, avanafil and riociguat, so C01DA is right. Only the rxcui was wrong: the
cache entry now holds 6057, what the current resolver returns, and "Isosorbide 5-Mononitrate"
lists Isosorbide mononitrate.

## 7. Tests

**Unit**, in `test/pndf-normalise.test.js`:
- corrections reach the name, the salt and the other names, and no misspelling survives;
- a stale correction is reported;
- §4.2:
  - concept;
  - moiety, unique;
  - moiety, IN preferred;
  - the base drug among route variants;
  - G1 (medroxyprogesterone enanthate);
  - G2 (asparaginase);
  - G3 (hyoscine butylbromide against scopolamine's classes);
  - ambiguous;
- §4.3:
  - a salt form is added;
  - an existing name is skipped;
  - a collision is reported;
  - nothing is added that RxNorm does not confirm;
  - the self-check catches an alias that redirects a generic.

**Integration**, after a rebuild:
- Calcium Folinate, Aciclovir and Sodium Valproate resolve to Leucovorin, Acyclovir and Valproic
  acid, and those drugs are flagged;
- none of the ten misspellings resolves, or appears in any `alt_names`;
- the anti-goal pairs never resolve to each other;
- every `alt_names` entry comes from one of the two files, so no stale names.

**Docs to update:**
- `CLAUDE.md`: Stack counts, Commands (`db:pndf-aliases`), and the PNDF gotcha;
- `db/README.md` and `db/data/README.md`, which gains the new file;
- [`2026-10-21-pndf-import.md`](./2026-10-21-pndf-import.md): §2, §3, §5, §6 and §7;
- the index in `docs/audit/README.md`;
- the report's `appendices/data-provenance.md`, in its own repository.

## 8. Calls made without asking

1. Search names: yes, through a generated, committed file rather than from the importer.
2. Every RxNorm-based decision needs the PNDF's own ATC class to agree, so two independent
   sources must say so.
3. Several former "for a pharmacist" items now match by rule, because RxNorm and the ATC agree:
   - Divalproex Sodium and Sodium Valproate → Valproic acid;
   - Anti-D Immunoglobulin;
   - both zinc salts;
   - Tetanus Toxoid;
   - Factor VIII Inhibitor Bypassing Activity.
4. Names that RxNorm cannot confirm are not added, even when their generic matched.
5. "Petroleum" becomes "Petroleum Jelly". "Leuproreline" becomes WHO's English "Leuprorelin".
6. The seeder now clears stale aliases.
7. The change to Singapore matching is accepted as a correct improvement, measured and reported.

**As built (2026-10-21).** 17 generics matched through RxNorm. The base-drug and IN rules added
three that §3's trial did not have:
- Conjugated Estrogen;
- Hydrocortisone (as Sodium Succinate);
- Penicillin G Benzathine → Benzylpenicillin. RxNorm makes it a precise ingredient of
  penicillin G, and its interactions are the moiety's.

Tetanus Toxoid dropped out. It is listed as a vaccine, and RxNorm does not know "Tetanus Toxoid
Vaccine". The generated file holds 205 names on 185 drugs. The measured effects are in
[`2026-10-21-pndf-import.md`](./2026-10-21-pndf-import.md) §3.

**Left to the builder:** function names, how RxNav calls are batched, and output formatting.
