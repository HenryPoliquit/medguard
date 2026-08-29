# Why a real interaction can be absent from MedGuard

MedGuard's interaction data is DDInter 2.0. DDInter publishes bulk files for eight ATC
categories only: A, B, D, H, L, P, R and V. It publishes no bulk file for categories
C (cardiovascular), J (anti-infectives), M (musculoskeletal) or N (nervous system).

The consequence, stated precisely:

- A drug in an unpublished category still appears in MedGuard **if** it is the partner in
  a pair whose other drug sits in a published category. So many C/J/M/N drugs resolve
  fine and have interactions recorded.
- A pair where **both** drugs sit in an unpublished category is simply absent from the
  source data. The lookup correctly returns no recorded interaction, because there is no
  row — not because the pair has been assessed and cleared.

How to say this to a pharmacist, when it is relevant:

> Both of these sit in ATC categories that DDInter does not publish a bulk file for, so
> MedGuard has no row for this pair. That is a limit of the reference dataset's coverage,
> not a finding that the combination is safe. Please check another source for this pair.

Do not volunteer this on every negative result — most negatives are genuine findings.
Raise it when a pharmacist questions a negative, or when both drugs are clearly
cardiovascular, anti-infective, musculoskeletal or nervous-system agents.

## Attribution

DDInter 2.0 is licensed CC BY-NC-SA 4.0. Drug identity enrichment (generic names, brand
names, ATC classes) comes from the NLM's RxNorm and RxClass. If asked where the data
comes from, name both. MedGuard is a reference tool; the dispensing decision is the
pharmacist's.
