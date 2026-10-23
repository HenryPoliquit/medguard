# Notes for the report

Running notes for the December report, one entry per change as it lands: what, why, the
figures, and the record that holds them. Plain facts only; the chapters are written from these.

## Data completion (October 2026)

Spec `2026-10-24-data-completion-spec.md`, plan `2026-10-24-data-completion-plan.md`.

### Products recovered by checked text rules (2026-10-24)

- **What.** The ingredient normaliser shared by the Singapore and Philippine importers now
  drops a strength written before or after the name ("0.9% Sodium Chloride", "Amiodarone
  47.3mg"), a pharmacopoeia mark (BP, USP, Ph. Eur., JP, EP), an "equivalent to …" clause, and
  an unbracketed "as <salt>". A strength is dropped only when it holds both a number and a
  unit, so a chemical locant ("2,4-dichlorobenzyl alcohol") and a letter that belongs to a name
  ("immunoglobulin G") stay. The Philippine reader also takes "Iron (as Iron Sucrose)" as iron
  sucrose, and three corrections, each RxNorm's own exact match: N-acetyl-p-aminophenol is
  acetaminophen (IN 161), "ferric hydroxide sucrose complex" is iron sucrose (24909), and
  "Iron (as Ferric Carboxymaltose)" is ferric carboxymaltose (IN 1433693).
- **Why.** Many held-back products were parse failures, not gaps in DDInter: "losartan
  equivalent to losartan potassium 50mg" was being looked up as one name.
- **Guard.** No rule may move an existing product to a different drug. Each importer was run
  on the committed state and then with the rules: every one reported `removed 0`. An iron salt
  DDInter does not hold ("Iron [equivalent to 250 mg Ferrous Sulfate]") is still held back
  rather than stored as Iron, as the salt guard requires; a first draft got this wrong and the
  key comparison caught it.
- **Figures.** Singapore +394 products (2,500 → 2,894), the Philippines +74 (19,039 →
  19,113), the US +0. Distinct unmatched ingredient keys: Singapore 1,671 → 1,017, the
  Philippines 627 → 589.
- **Not recovered yet.** Neozep Cold Tablet still holds salicylamide, which DDInter's files
  lack; it is re-checked after the website import.
