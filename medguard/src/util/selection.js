import { isModifiedRelease, productDetail } from '@/util/presentation'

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

// Or `combination:<name>` for a combination name (co-amoxiclav: its ingredients, whoever makes
// them; docs/audit/2026-10-27-combination-names-spec.md). It is sent by its name, which the API
// resolves to its ingredient set; it has no product id.
const COMBINATION = /^combination:(.+)$/
export const combinationToken = (name) => `combination:${name}`
// The combination name a value names, or null.
export const combinationNameOf = (value) => COMBINATION.exec(value ?? '')?.[1] ?? null

// Values -> the check's request body: names as names (a combination name by its name), picked
// products as ids.
export function splitSelection(values = []) {
  const drugs = []
  const products = []
  for (const v of values) {
    const id = productIdOf(v)
    if (id === null) drugs.push(combinationNameOf(v) ?? v)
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
      note: row.picked_by ? `Picked by the ${row.picked_by} in the prescription.` : null,
    }
  }
  // A combination name is one entry, under its name: a dose beside it picks nothing.
  if (row.kind === 'combination') {
    return { name: combinationToken(row.name), label: row.name, detail: productDetail(row), query: null, note: null }
  }
  if (row.kind === 'ambiguous') return { name: null, label: null, detail: null, query: row.matched_text, note: null }
  // Found by another of its names ("aspirin" for Acetylsalicylic acid): shown by that name, the
  // reference name beneath, as a pick from the list is (A3). The parser lowers the text.
  const text = row.matched_text ?? ''
  if (text && text.toLowerCase() !== row.drug_name.toLowerCase()) {
    return { name: row.drug_name, label: text[0].toUpperCase() + text.slice(1), detail: row.drug_name, query: null, note: null }
  }
  return { name: row.drug_name, label: null, detail: null, query: null, note: null }
}

// A dose as written ("25mg", "25 MG", "250 mg/5 mL"), and its text in the API's form
// ("25 mg", "250 mg/5 ml", lowered for comparison). Only the prescription's text is read here;
// the register's strengths stay as the API paired them.
const DOSE = /(\d+(?:\.\d+)?)\s*(mcg|mg|g|ml|iu|units?)\b(?:\s*\/\s*(\d+(?:\.\d+)?)?\s*(ml|g)\b)?/i
function doseIn(text) {
  const m = DOSE.exec(text)
  if (!m) return null
  const [written, n, unit, per, perUnit] = m
  const strength = `${n} ${unit}` + (perUnit ? `/${per ? `${per} ` : ''}${perUnit}` : '')
  return { written, strength: strength.toLowerCase().replace(/\bunit\b/, 'units') }
}

// A name that matches several products, picked by the dose written beside it when exactly one
// of them comes at that strength (owner, 2026-10-26: "Voltaren 25mg"). The dose must follow the
// name on its line, before any other name read there; a presentation counts only with one
// paired strength and never when modified release (a 25 mg sustained-release tablet is not a
// 25 mg tablet). The pick says what picked it (`picked_by`); otherwise the row is unchanged and
// the pharmacist picks.
export function pickByDose(text, rows = []) {
  const segs = readBack(text, rows)
  const key = (s) => s.toLowerCase().split(/[^\p{L}\p{N}-]+/u).filter(Boolean).join(' ')
  return rows.map((row) => {
    if (row.kind !== 'ambiguous') return row
    const at = segs.findIndex((s) => s.kind === 'pick' && key(s.text) === row.matched_text)
    if (at < 0) return row
    let after = ''
    for (const s of segs.slice(at + 1)) {
      if (s.kind) break
      after += s.text
    }
    const dose = doseIn(after.split('\n')[0])
    if (!dose) return row
    const fits = row.candidates.filter((c) => (c.presentations ?? []).some((p) => p.strengths?.length === 1
      && p.strengths[0].strength?.toLowerCase() === dose.strength
      && !isModifiedRelease(p.label) && !isModifiedRelease(c.brand)))
    if (fits.length !== 1) return row
    const [c] = fits
    return {
      kind: 'product', product_id: c.productId, brand: c.brand, ingredients: c.ingredients,
      country_codes: c.countryCodes, presentations: c.presentations,
      matched_text: row.matched_text, picked_by: dose.written,
    }
  })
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
    // A name ending in a word of four letters or more may run straight into digits, as the parser
    // reads "Paracetamol500mg"; any other name ends where letters, digits and hyphens do.
    const after = /^\p{L}{4,}$/u.test(words.at(-1)) ? '(?![\\p{L}-])' : `(?![${WORD}])`
    const re = new RegExp(`(?<![${WORD}])${words.join(`[^${WORD}]+`)}${after}`, 'giu')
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
