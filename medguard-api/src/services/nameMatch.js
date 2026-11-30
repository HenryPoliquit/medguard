// The one definition of "is this name a name of this drug": drug_name, generic_name, alt_names. A
// brand is a product, tried only in resolve.js.
// Both arguments are code-supplied SQL (an alias, a bound parameter or column); never request data.
function drugNameMatches(alias, param) {
  return `(
       lower(${alias}.drug_name)    = ${param}
    OR lower(${alias}.generic_name) = ${param}
    OR EXISTS (SELECT 1 FROM unnest(${alias}.alt_names)  a WHERE lower(a) = ${param})
  )`;
}

// `%` and `_` are LIKE wildcards; backslash is the default escape.
const likeText = (text) => String(text).replace(/[\\%_]/g, '\\$&');

export { drugNameMatches, likeText };
