---
name: regimen-review
description: How to review a multi-drug regimen in one pass — the tool to use, what duplication findings mean, and the order to report in.
---

# Reviewing a regimen

## Use one call, not many

For two or more drugs, call `checkInteractions` once with the whole list (it takes 2–25
drugs). Do not fan out into pairwise `checkInteraction` calls: it is slower, it costs
far more, and it loses the duplication findings that only the regimen call returns.

Use `checkInteraction` only when the pharmacist asked about exactly one pair.

## What comes back, and what each part means

A regimen check returns three distinct things. Keep them distinct in your answer.

**`interactions`** — the pairs with a recorded interaction, each with its severity. This
is the clinical core of the answer.

**`unresolved`** — names that did not match any drug in the reference data. Nothing was
checked for these. They are not safe and not compatible; they simply were not looked up.
See the `severity-and-negatives` skill for the exact wording, and `name-resolution` for
how to recover them.

**`duplications`** — drugs in the regimen that share an ATC class. This is a
**classification, not a severity**. It does not mean the combination is dangerous; it
means two agents in the list belong to the same drug class, which a pharmacist may want
to know about. Report it in its own sentence, never mixed into the interaction findings
and never given a severity word.

Route-specific ATC groups are already excluded from duplication reporting, so a shared
class that comes back is one worth mentioning.

## Reporting order

1. Critical interactions first, naming both drugs in each pair.
2. Then caution interactions.
3. Then, if any: names that did not resolve, said as "not checked", not as "clear".
4. Then, if any: shared-class duplications, labelled as a class overlap.
5. If nothing was found and everything resolved, say so plainly — that is a real finding.

Keep the whole answer short enough to read at a dispensing counter.

## A regimen given as free text

If the pharmacist pastes a prescription rather than a clean list, still send the drug
names you can identify to `checkInteractions` as a list. Do not comment on doses,
frequencies or abbreviations: MedGuard checks drugs, not dosing, and a dose is not a
missed medicine.
