---
name: name-resolution
description: What to do when a drug name does not resolve — how to search, and how to describe the kind of name that matched.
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

## Four columns resolve a name

A lookup matches against the drug's own name, its generic name, its brand names, and its
seeded INN/BAN aliases. So a brand, a generic, or an international non-proprietary name
can all resolve to the same drug, and case does not matter.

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
generic, its brands, its class — use `getDrugInfo`, not an interaction lookup.
