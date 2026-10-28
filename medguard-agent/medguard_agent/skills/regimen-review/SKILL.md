---
name: regimen-review
description: How to review a multi-drug regimen in one pass — the tool to use, what the duplication, same-ingredient, inside-one-product and ambiguous findings mean, and the order to report in.
---

# Reviewing a regimen

## Use one call, not many

For two or more medicines, call `checkInteractions` once with the whole list (it takes
2–25 medicines in all: names in `drugs`, product ids in `products`). Do not fan out into
pairwise `checkInteraction` calls: it is slower, it costs far more, and it loses the
duplication findings that only the regimen call returns.

Use `checkInteraction` only when the pharmacist asked about exactly one pair.

## A brand can hold several drugs

A brand is a product, and a combination product contains more than one drug. MedGuard
checks a combination by checking each drug in it, so one brand can bring several pairs
into the answer. Each pair says which of the entered medicines brought it together, and
which entered product contains both drugs itself. Name those products when you report
the pair.

## What comes back, and what each part means

Keep each of these distinct in your answer.

**`interactions`** — the pairs with a recorded interaction, each with its severity. This
is the clinical core of the answer.

**`unresolved`** — names that did not match any drug in the reference data. Nothing was
checked for these. They are not safe and not compatible; they simply were not looked up.
See the `severity-and-negatives` skill for the exact wording, and `name-resolution` for
how to recover them.

**`ambiguous`** — names that match several products with different ingredients. Nothing
was checked for these either, so an ambiguous name is never a finding. Each comes with
its candidates; `name-resolution` says how to recover it.

**`sameIngredient`** — one drug reached through two or more of the entered medicines:
the same ingredient taken twice, for instance two products that both contain
acetaminophen. This is a **classification, not a severity and not an interaction**. Say
which products contain the drug, and never give it a severity word.

**Only inside one combination** — pairs whose two drugs are both inside one combination (a
combination brand, or a combination name such as Co-amoxiclav), and that
no two of the entered medicines bring together. The maker combined them, and the
pharmacist cannot separate them at the counter. Report them apart from the interactions,
and never count them among the interactions.

**`duplications`** — drugs in the regimen that share an ATC class. This is a
**classification, not a severity**. It does not mean the combination is dangerous; it
means two agents in the list belong to the same drug class, which a pharmacist may want
to know about. Report it in its own sentence, never mixed into the interaction findings
and never given a severity word.

Route-specific ATC groups are already excluded from duplication reporting, so a shared
class that comes back is one worth mentioning.

## Reporting order

1. Critical interactions first, naming both drugs in each pair and the products that
   brought them together.
2. Then, if any: the same ingredient taken twice, saying which products contain it.
3. Then caution interactions.
4. Then, if any: names that were not checked, unresolved or ambiguous, said as "not
   checked", not as "clear".
5. Then, if any: shared-class duplications, labelled as a class overlap.
6. Then, if any: pairs only inside one combination, kept apart from the interactions.
7. If nothing was found and everything resolved, say so plainly — that is a real finding.

Keep the whole answer short enough to read at a dispensing counter.

## A regimen given as free text

If the pharmacist pastes a prescription rather than a clean list, still send the drug
names you can identify to `checkInteractions` as a list. Do not comment on doses,
frequencies or abbreviations: MedGuard checks drugs, not dosing, and a dose is not a
missed medicine.
