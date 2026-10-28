# Combination names (Co-amoxiclav) — spec

Status: approved by the owner, 2026-10-27 ("the combination is important, since most medicines
patients use are combinations"), with the shelf included (§6).

## 1. Why

A prescription says "Co-amoxiclav 625mg TID". MedGuard reads nothing: no drug, alias or brand is
called that, and the Philippine National Drug Formulary names its combinations by their
ingredients ("Amoxicillin + Clavulanic Acid"). The owner asked for combination names to be found
by search, paste and Check like a brand (2026-10-27).

## 2. What a combination name is

A generic name for a fixed combination of ingredients: the British Approved Names "co-amoxiclav"
(amoxicillin + clavulanic acid), "co-trimoxazole", "co-codamol", "co-careldopa" and the like. It is
not a brand (no maker, no country) and not one drug. It names an **ingredient set**, which is
exactly what MedGuard already uses to identify a combination product.

## 3. The list

- A committed, curated file `medguard-api/db/data/combination-names.json`: each name with its
  ingredients by DDInter name, each checked against the BNF's list of approved combination names
  and RxNorm, as the PNDF corrections were.
- A name is stored only when **every** ingredient is one DDInter drug. Measured today (local):

  | Name | Ingredients | Live products with that set |
  |---|---|---|
  | Co-amoxiclav | Amoxicillin + Clavulanic acid | PH 23, US 6 |
  | Co-trimoxazole | Sulfamethoxazole + Trimethoprim | SG 10, US 2 |
  | Co-careldopa | Carbidopa + Levodopa | PH 15, SG 2, US 6 |
  | Co-codamol | Codeine + Acetaminophen | SG 1, US 1 |
  | Co-triamterzide | Triamterene + Hydrochlorothiazide | SG 1, US 2 |
  | Co-amilozide | Amiloride + Hydrochlorothiazide | SG 1 |
  | Co-tenidone | Atenolol + Chlorthalidone | US 1 |
  | Co-dydramol, Co-amilofruse, Co-codaprin, Co-zidocapt | (all in DDInter) | none |

  Not stored, and reported by the importer with the reason: Co-beneldopa (no benserazide in
  DDInter), Co-fluampicil (no flucloxacillin), Co-magaldrox (no aluminium hydroxide),
  Co-phenotrope (atropine matches two DDInter drugs: never guessed).
- Imported by `db:aliases` into a new reference table `combination_names (name, ingredient_key)`,
  read-only at runtime like the others, with a grants line. A name whose ingredients do not resolve
  fails the import loudly, as an alias key that matches no drug does today.

## 4. Behaviour

- **Resolution order**: a drug's own names, then **combination names**, then product brands. A
  combination name is a generic name, so it ranks with generic names, above brands.
- **An entry**: "Co-amoxiclav" becomes one entry of kind `combination`, named by its approved name
  (owner, 2026-10-28: "co amoxiclav" typed reads Co-amoxiclav, as a drug reads by its reference
  name), holding
  its ingredients. It is checked as a combination product is: the pair inside it is attributed to
  it ("inside Co-amoxiclav"), and the same-ingredient finding works ("Amoxicillin is in
  Co-amoxiclav and Amoxil"). It is never two entries, and never a union of products.
- **Search** (Check, Compare, Medicines, the shelf): a row for the name, with its ingredients and
  the countries that have products of that set. The website sends it by name (no product id): a
  combination name means its ingredients, whoever makes it.
- **Paste**: a combination name fills its slot like a product; a dose beside it is read but picks
  nothing (there is one entry, not several products).
- **Compare**: shows the combination's profile (its ingredients and classes, as a combination
  brand's card does), with no forms (no one product's forms are the name's).
- **Medicines**: a search hit opens the first ingredient's page, as a combination brand does.
- **The patient shelf**: a name can be saved, as a product id is today. This needs a third kind of
  shelf row (a CHECK constraint change on `patient_medications`) — **the one schema change to
  personal data in this spec; decide in §6.**
- **MCP and the agent**: `searchDrugs` and the check tools name it as a combination, with its
  ingredients, in the words already used for combination products.

## 5. Never

- No severity, and nothing a model writes. The check is the same fixed lookup.
- No guess: an ingredient matching several drugs keeps the name out.
- No name is invented: each comes from the approved-names list, with its source in the file.

## 6. Decided (owner, 2026-10-27)

1. **The shelf: yes.** Most medicines patients take are combinations, so a patient can save a
   combination name. `patient_medications` gains a third kind of row (a combination name, by its
   `combination_names` row), and its CHECK stays "exactly one of drug, product, combination". The
   invariant is unchanged: every row describes the account holder, and its `label` is still not
   free text (it must be the combination's own name). Integration tests pin the constraint, the
   label rule and the shelf's check, as they do for products.
2. **The names: the eleven in §3** (seven with products today, four without), extended later by
   editing the file.

## 7. Delivery

API (table, import, resolver, search, parse), website (search rows, slots), MCP wording, then a
Cloud SQL rebuild with the next release (a new table). One plan, inline, with a final review.
