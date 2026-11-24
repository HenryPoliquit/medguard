// The one definition of "is this name a name of this drug".
//
// A drug's own names are THREE columns, and every one of them earns its place:
// `drug_name` (DDInter's own label), `generic_name` (RxNorm enrichment) and `alt_names`
// (seeded INN/BAN aliases, so "Paracetamol" finds the row DDInter files under
// "Acetaminophen" — see db/seed-aliases.js). A brand is not a drug name: it is a product,
// which may hold several drugs, and src/services/resolve.js tries the product brands only
// for a name that is no drug's own (docs/audit/2026-10-21-combination-products-spec.md).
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
function drugNameMatches(alias, param) {
  return `(
       lower(${alias}.drug_name)    = ${param}
    OR lower(${alias}.generic_name) = ${param}
    OR EXISTS (SELECT 1 FROM unnest(${alias}.alt_names)  a WHERE lower(a) = ${param})
  )`;
}

// Typed text inside a LIKE pattern, read as itself: `%` and `_` are wildcards there, so a search for
// "_" matched every name. Backslash is LIKE's default escape.
const likeText = (text) => String(text).replace(/[\\%_]/g, '\\$&');

export { drugNameMatches, likeText };
