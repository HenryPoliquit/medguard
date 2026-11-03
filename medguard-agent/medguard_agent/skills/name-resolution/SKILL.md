---
name: name-resolution
description: What to do when a drug name does not resolve or matches several products — how to search, how to name one product and its country, how to read brands and supply classes by country, and how to describe the kind of name that matched.
---

# Recovering an unresolved name

## The recovery path

When a lookup reports a name as not in the reference data, do not stop and do not treat
it as a negative finding. Call `searchDrugs` with the name — it matches partial and
misspelled input and returns canonical names.

Then:

- **Exactly one plausible candidate.** Say which name you are using and re-run the
  lookup with it. "I checked *Paracetamol*, which is what you appear to mean by
  *paracetemol*."
- **Several candidates.** List them and ask the pharmacist which they mean. Do not pick
  for them — the wrong medicine is a worse answer than a question.
- **Nothing found.** Then the drug genuinely is not in MedGuard's reference data. Say
  that, and say explicitly that no interaction check was performed for it. Never fill
  the gap from your own knowledge.

Do not re-run `searchDrugs` on the same string hoping for a different answer.

## A name that matches several products

A lookup can report a name as **ambiguous**: one brand sold as several products with
different ingredients, such as a brand family or the same name in two countries. Nothing
was checked for it, so like an unresolved name it is not a finding. Do not pick one of
the candidates, and do not check them all together.

- List the candidates, each with its ingredients, and ask the pharmacist which they mean.
- Then call `checkInteractions` again with that product's id in `products`, beside the
  other names. The ambiguity report and `searchDrugs` both give each product's id.
- `getDrugInfo` reports an ambiguous name the same way: ask which product is meant.

## Brands are national

MedGuard holds brands from the Philippines (the FDA register), Singapore (the HSA register)
and the United States (RxNorm). Every product a tool names carries its countries, as in
`[PH; product 123]`, and `getDrugInfo` lists a drug's brands by country. Always say which
country a brand is from.

One brand name can be a different medicine in each country: Levitra, for example, names
one medicine in the Philippines and another in the United States. So when a name is
ambiguous across countries, list each candidate with its country and its ingredients, and
ask which the pharmacist means. A pharmacist in the Philippines most likely holds the
Philippine one, but ask; never assume it.

## The brands getDrugInfo lists

For each country it shows the first 10 brands in alphabetical order and how many there are
("10 of 416"). That is a sample, neither a ranking nor the complete list: never present it
as "the brands" or "the most common brands". To check one particular brand, call
`searchDrugs` with its name. For every brand in a country, call `listBrands`.

## Registered but not in MedGuard

A brand the pharmacist knows from a register may still be absent. MedGuard holds a product
back when it cannot match every ingredient to DDInter, and the lookup then says
**NOT IN THE REFERENCE DATA**, naming the brand, its country and the reason. There are
three reasons, and each says something different:

- **"contains X, which DDInter has no data for"**: X was checked and DDInter holds nothing
  for it (Solmux Broncho's carbocisteine, for example).
- **"DDInter holds X only as several route or form variants"**: DDInter has X, but as more
  than one variant, and the register does not say which this product is.
- **"MedGuard could not match the register's ingredient text"**: MedGuard failed to read the
  register's wording. It says nothing about DDInter, so never say DDInter lacks the drug
  in this case.

Relay the reason as the tool gives it, and say plainly that no interaction check was
performed for the product. Never fill the gap from memory, and never call it safe.

## What a name resolves on

A lookup matches the drug's own name, its generic name and its seeded INN/BAN aliases,
then the brands of the products that contain it. So a brand, a generic, or an
international non-proprietary name can all resolve, and case does not matter. A brand
resolves to its product, which may contain several drugs.

## Say what kind of name matched, accurately

When a tool result tells you a name matched via an alias, it comes back as an **alias**,
not as a brand. Keep them apart in what you say:

- A **brand** is a trade name: a manufacturer's product name.
- An **alias** is an alternative international name for the same substance — an INN or
  BAN spelling.

Calling an INN a trade name is a false statement about the medicine, so never describe an
alias match as a brand. If the result says alias, say "also known as"; if it says brand,
say "the brand".

## Identity questions

If the pharmacist is asking what a drug *is* rather than what it interacts with — its
generic, its brands, its class, its supply class — use `getDrugInfo`, not an interaction
lookup. For a combination brand it names each drug the product contains, with its class.

A supply class is reported per country, in that regulator's words: the Philippines uses
Prescription drug, Over-the-counter and Household remedy; Singapore uses Prescription
only, Pharmacy only and General sale. Several classes mean it varies by preparation, so
say that rather than picking one. A class for a single drug describes its single-ingredient
registrations, not one particular box, and a combination product has none on file.
