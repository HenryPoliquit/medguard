// The one definition of "does this name refer to this drug".
//
// MedGuard resolves a drug name against FOUR columns, and every one of them earns its
// place: `drug_name` (DDInter's own label), `generic_name` and `brand_names` (RxNorm
// enrichment, so "Ziagen" finds abacavir), and `alt_names` (seeded INN/BAN aliases, so
// "Paracetamol" finds the row DDInter files under "Acetaminophen" — see db/seed-aliases.js).
//
// This used to be copy-pasted into four queries across three services. That is four places
// for an invariant to drift, and the copy someone forgets is the bug: a name that resolves
// in /check but not on a patient's shelf is a lookup that silently did not happen, which is
// the one failure this codebase spends most of its comments guarding against.
//
// SAFETY: both arguments are CODE-SUPPLIED SQL identifiers — a table alias and either a
// bound parameter or a joined column reference. Never pass request data to either. The
// user's input still arrives as a bound parameter ($1, or a column from an unnest of one),
// so this interpolation adds no injection surface, and it must stay that way.
//
// Exact matching only. `searchDrugs()` in drugs.js does substring search with ILIKE and is
// deliberately NOT built on this — a partial-match helper and an exact-match helper that
// look alike would be mixed up eventually.
function nameMatches(alias, param) {
  return `(
       lower(${alias}.drug_name)    = ${param}
    OR lower(${alias}.generic_name) = ${param}
    OR EXISTS (SELECT 1 FROM unnest(${alias}.brand_names) b WHERE lower(b) = ${param})
    OR EXISTS (SELECT 1 FROM unnest(${alias}.alt_names)  a WHERE lower(a) = ${param})
  )`;
}

// The three DRUG-name columns: DDInter's label, the generic and the aliases. A brand is not
// a drug name. In the product model a brand resolves to its product, through
// src/services/resolve.js, and a generic must never be taken for a trade name.
function drugNameMatches(alias, param) {
  return `(
       lower(${alias}.drug_name)    = ${param}
    OR lower(${alias}.generic_name) = ${param}
    OR EXISTS (SELECT 1 FROM unnest(${alias}.alt_names)  a WHERE lower(a) = ${param})
  )`;
}

export { nameMatches, drugNameMatches };
