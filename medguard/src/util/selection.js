import { isModifiedRelease, productDetail } from '@/util/presentation'

// `product:<id>`: one brand can be several products, so only the id says which.
const PRODUCT = /^product:(\d+)$/

export const productToken = (id) => `product:${id}`
export const productIdOf = (value) => {
  const m = PRODUCT.exec(value ?? '')
  return m ? Number(m[1]) : null
}

// `combination:<name>`, sent by name; it has no product id.
const COMBINATION = /^combination:(.+)$/
export const combinationToken = (name) => `combination:${name}`
export const combinationNameOf = (value) => COMBINATION.exec(value ?? '')?.[1] ?? null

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

// A name matching several products stays in the search box for the pharmacist to pick.
export function slotFromParsed(row) {
  if (row.kind === 'product') {
    return {
      name: productToken(row.product_id), label: row.brand, detail: productDetail(row), query: null,
      note: row.picked_by ? `Picked by the ${row.picked_by} in the prescription.` : null,
    }
  }
  if (row.kind === 'combination') {
    return { name: combinationToken(row.name), label: row.name, detail: productDetail(row), query: null, note: null }
  }
  if (row.kind === 'ambiguous') return { name: null, label: null, detail: null, query: row.matched_text, note: null }
  const text = row.matched_text ?? ''
  if (text && text.toLowerCase() !== row.drug_name.toLowerCase()) {
    return { name: row.drug_name, label: text[0].toUpperCase() + text.slice(1), detail: row.drug_name, query: null, note: null }
  }
  return { name: row.drug_name, label: null, detail: null, query: null, note: null }
}

const DOSE = /(\d+(?:\.\d+)?)\s*(mcg|mg|g|ml|iu|units?)\b(?:\s*\/\s*(\d+(?:\.\d+)?)?\s*(ml|g)\b)?/i
function doseIn(text) {
  const m = DOSE.exec(text)
  if (!m) return null
  const [written, n, unit, per, perUnit] = m
  const strength = `${n} ${unit}` + (perUnit ? `/${per ? `${per} ` : ''}${perUnit}` : '')
  return { written, strength: strength.toLowerCase().replace(/\bunit\b/, 'units') }
}

// Only when exactly one product comes at the dose written after the name; never a modified release.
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

const WORD = '\\p{L}\\p{N}-'
export function readBack(text, rows = []) {
  const spans = []
  for (const r of [...rows].sort((a, b) => b.matched_text.length - a.matched_text.length)) {
    const words = r.matched_text.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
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
