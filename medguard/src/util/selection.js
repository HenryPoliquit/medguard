import { productDetail } from '@/util/presentation'

// What a Check slot holds: a drug's canonical name, or `product:<id>` for a product the user
// picked. One brand can be several products, so only the id says which one was meant
// (docs/audit/2026-10-21-combination-products-spec.md).
const PRODUCT = /^product:(\d+)$/

export const productToken = (id) => `product:${id}`
// The product id a value names, or null for a drug name.
export const productIdOf = (value) => {
  const m = PRODUCT.exec(value ?? '')
  return m ? Number(m[1]) : null
}

// Values -> the check's request body: names as names, picked products as ids.
export function splitSelection(values = []) {
  const drugs = []
  const products = []
  for (const v of values) {
    const id = productIdOf(v)
    if (id === null) drugs.push(v)
    else products.push(id)
  }
  return { drugs, products }
}

// One row from POST /api/drugs/parse, as a slot. A product is filled by its id, under its
// brand, described as the search list describes it (productDetail); a name that matches several products is left in the search box, so the list
// offers them and the pharmacist picks.
export function slotFromParsed(row) {
  if (row.kind === 'product') {
    return {
      name: productToken(row.product_id), label: row.brand, detail: productDetail(row), query: null,
    }
  }
  if (row.kind === 'ambiguous') return { name: null, label: null, detail: null, query: row.matched_text }
  return { name: row.drug_name, label: null, detail: null, query: null }
}

// The pasted text in pieces, each name the parser read marked where it stands: 'pick' for a
// name matching several products, 'read' otherwise, null for the rest, kept as written. The
// parser splits on anything but letters, digits and hyphens and matches the lowered words, so
// a match is those words with any such run between them, never part of a longer word. A
// longer name is placed first and a shorter one never inside it.
const WORD = '\\p{L}\\p{N}-'
export function readBack(text, rows = []) {
  const spans = []
  for (const r of [...rows].sort((a, b) => b.matched_text.length - a.matched_text.length)) {
    const words = r.matched_text.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const re = new RegExp(`(?<![${WORD}])${words.join(`[^${WORD}]+`)}(?![${WORD}])`, 'giu')
    for (const m of text.matchAll(re)) {
      const span = { start: m.index, end: m.index + m[0].length, kind: r.kind === 'ambiguous' ? 'pick' : 'read' }
      if (!spans.some((s) => span.start < s.end && s.start < span.end)) spans.push(span)
    }
  }
  const out = []
  let at = 0
  for (const s of spans.sort((a, b) => a.start - b.start)) {
    if (s.start > at) out.push({ text: text.slice(at, s.start), kind: null })
    out.push({ text: text.slice(s.start, s.end), kind: s.kind })
    at = s.end
  }
  if (at < text.length || !out.length) out.push({ text: text.slice(at), kind: null })
  return out
}
