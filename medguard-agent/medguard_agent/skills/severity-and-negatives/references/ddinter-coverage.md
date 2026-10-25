# Where MedGuard's interaction data comes from, and what it lacks

MedGuard's interaction data is DDInter 2.0, from two places:

- **Its bulk files**, which cover eight ATC categories only: A, B, D, H, L, P, R and V.
  DDInter publishes no file for C, G, J, M, N and S (cardiovascular, genito-urinary and sex
  hormones, systemic anti-infectives, musculoskeletal, nervous system, sensory organs).
- **Its website**, which answers for every drug, including those six categories. MedGuard
  holds what the website records for every pair the files lack, at the level DDInter itself
  gives. A pair both sources hold keeps the file's row.

So most cardiovascular, anti-infective and nervous-system pairs are recorded findings now,
with DDInter's own level, like any other.

A pair is **not checkable** only when DDInter holds nothing for the drugs, neither in its
files nor on its website. Then no source could have recorded the pair, and an empty
result says nothing.

How to say this to a pharmacist, when it is relevant:

> MedGuard's reference data, DDInter, holds nothing for these drugs, neither in its files
> nor on its website, so this pair could not be checked. That is a limit of the reference
> data, not a finding that the combination is safe. Please check another source for it.

Do not volunteer this on every negative result: a "no known interaction" answer for drugs
DDInter covers is a genuine finding.

## Attribution

DDInter 2.0, its files and its website alike, is licensed CC BY-NC-SA 4.0. Drug identity
enrichment (generic names, brand names, ATC classes) comes from the NLM's RxNorm and
RxClass. If asked where the data comes from, name both. MedGuard is a reference tool; the
dispensing decision is the pharmacist's.
