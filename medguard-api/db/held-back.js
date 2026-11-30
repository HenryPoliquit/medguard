// The reason must be true: "not-in-ddinter" only once reviewed (db/review-missing.js); everything
// else is "unmatched-text".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const REVIEWED_FILE = path.join(here, 'data', 'ingredients-reviewed-absent.json');

export function readReviewedAbsent(file = REVIEWED_FILE) {
  return new Set(fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).keys : []);
}

// Not when DDInter holds salts of it ("zinc" beside Zinc sulfate).
export function mayBeAbsent(key, drugNames) {
  return !drugNames.some((n) => n.startsWith(`${key} `) && !n.startsWith(`${key} (`));
}

export function classifyMissing(key, { reviewedAbsent, variants }) {
  if (variants.has(key)) return { key, reason: 'variants-only', variants: variants.get(key) };
  if (reviewedAbsent.has(key)) return { key, reason: 'not-in-ddinter' };
  return { key, reason: 'unmatched-text' };
}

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
