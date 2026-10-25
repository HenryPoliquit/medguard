// Held-back products: registered brands MedGuard cannot check, because an ingredient is not a
// DDInter drug. They are stored apart from products (medguard.held_back_products), never
// resolve as a checkable entry, and say why (docs/audit/2026-10-24-data-completion-spec.md
// §6.3). Every importer that computes them writes them through syncHeldBack.
//
// The reason must be true. Saying losartan is not in DDInter, when the register's text simply
// failed to parse, would be false, so a key reaches "not-in-ddinter" only once it has been
// reviewed (db/review-missing.js) and everything else is "unmatched-text".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REVIEWED_FILE = path.join(here, 'data', 'ingredients-reviewed-absent.json');

/** The keys db/review-missing.js found absent from DDInter; empty before its first run. */
export function readReviewedAbsent(file = REVIEWED_FILE) {
  return new Set(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).keys : []);
}

/**
 * Whether a key may be reviewed as absent from DDInter at all. Not when DDInter holds salts
 * of it as drugs ("zinc" beside Zinc sulfate and Zinc gluconate): "DDInter has no data for
 * zinc" would be false. `drugNames` are lowercased DDInter drug names; a route variant
 * ("dexamethasone (nasal)") is not a salt. The rule saltStems in phfda-normalise.js uses.
 */
export function mayBeAbsent(key, drugNames) {
  return !drugNames.some((n) => n.startsWith(`${key} `) && !n.startsWith(`${key} (`));
}

/**
 * Why one ingredient key holds a product back:
 * - 'variants-only': DDInter holds it only as several route or form variants, and the
 *   register does not say which;
 * - 'not-in-ddinter': reviewed, and absent from DDInter under every name;
 * - 'unmatched-text': the default, for a key nobody has reviewed.
 */
export function classifyMissing(key, { reviewedAbsent, variants }) {
  if (variants.has(key)) return { key, reason: 'variants-only', variants: variants.get(key) };
  if (reviewedAbsent.has(key)) return { key, reason: 'not-in-ddinter' };
  return { key, reason: 'unmatched-text' };
}

/**
 * Makes one source's held-back products in one country exactly `heldBack` ({ brand,
 * presentDrugIds, missing: classifyMissing()[] }), inside the caller's transaction. One row
 * per brand (ignoring case) and missing set; reference data, so replaced wholesale.
 */
export async function syncHeldBack(client, { countryCode, source, heldBack }) {
  const rows = new Map();
  for (const h of heldBack) {
    const missing = [...h.missing].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const id = `${h.brand.toLowerCase()}\u0000${h.presentDrugIds.join('+')}\u0000${missing.map((m) => m.key).join('\u0001')}`;
    if (!rows.has(id)) rows.set(id, { brand: h.brand, present: h.presentDrugIds, missing });
  }
  const list = [...rows.values()].sort((a, b) => (a.brand < b.brand ? -1 : a.brand > b.brand ? 1 : 0));
  await client.query('DELETE FROM medguard.held_back_products WHERE country_code = $1 AND source = $2', [countryCode, source]);
  const { rowCount } = await client.query(
    `INSERT INTO medguard.held_back_products (brand, country_code, source, present_drug_ids, missing)
     SELECT v.brand, $1, $2, ARRAY(SELECT jsonb_array_elements_text(v.present)::int), v.missing
       FROM unnest($3::text[], $4::jsonb[], $5::jsonb[]) WITH ORDINALITY AS v(brand, present, missing, n)
      ORDER BY v.n`,
    [countryCode, source, list.map((r) => r.brand), list.map((r) => JSON.stringify(r.present)), list.map((r) => JSON.stringify(r.missing))]
  );
  return { stored: rowCount };
}
