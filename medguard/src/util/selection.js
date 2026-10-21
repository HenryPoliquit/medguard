// What a Check slot holds: a drug's canonical name, or `product:<id>` for a product the user
// picked. One brand can be several products, so only the id says which one was meant
// (docs/audit/2026-10-21-combination-products-spec.md).
const PRODUCT = /^product:(\d+)$/

export const productToken = (id) => `product:${id}`

// Values -> the check's request body: names as names, picked products as ids.
export function splitSelection(values = []) {
  const drugs = []
  const products = []
  for (const v of values) {
    const m = PRODUCT.exec(v)
    if (m) products.push(Number(m[1]))
    else drugs.push(v)
  }
  return { drugs, products }
}

// One row from POST /api/drugs/parse, as a slot. A product is filled by its id, under its
// brand; a name that matches several products is left in the search box, so the list
// offers them and the pharmacist picks.
export function slotFromParsed(row) {
  if (row.kind === 'product') {
    return {
      name: productToken(row.product_id), label: row.brand, detail: (row.ingredients || []).join(' + '), query: null,
    }
  }
  if (row.kind === 'ambiguous') return { name: null, label: null, detail: null, query: row.matched_text }
  return { name: row.drug_name, label: null, detail: null, query: null }
}
