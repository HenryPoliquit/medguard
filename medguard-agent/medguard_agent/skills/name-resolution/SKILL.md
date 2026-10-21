---
name: name-resolution
description: What to do when a drug name does not resolve or matches several products — how to search, how to name one product, and how to describe the kind of name that matched.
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
generic, its brands, its class — use `getDrugInfo`, not an interaction lookup. For a
combination brand it names each drug the product contains, with its class.
