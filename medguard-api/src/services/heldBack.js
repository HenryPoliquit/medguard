// Held-back products: brands a register lists that MedGuard cannot check, because an
// ingredient is not a DDInter drug (db/held-back.js writes them; spec §6.3). Served apart
// from products, through their own endpoint and beside an unresolved name, and never as a
// checkable entry: a held-back name stays a non-lookup, never an all-clear.
import { likeText } from './nameMatch.js';

// One row, as the API serves it: what DDInter does hold, and what it does not, with why.
// An RxNorm key names its precise form ("lactate (precise form 28393)"); a reader sees the
// ingredient.
const ROW_SQL = `
  SELECT h.brand, h.country_code::text AS country_code, h.source,
         ARRAY(SELECT d.drug_name FROM medguard.drugs d
                WHERE d.drug_id = ANY(h.present_drug_ids) ORDER BY d.drug_name) AS ingredients_known,
         (SELECT jsonb_agg(jsonb_build_object(
                   'name', regexp_replace(m->>'key', ' \\(precise form [0-9]+\\)$', ''),
                   'reason', m->>'reason') ORDER BY m->>'key')
            FROM jsonb_array_elements(h.missing) m) AS ingredients_missing
    FROM medguard.held_back_products h`;

/** Held-back products whose brand contains q, exact first, then prefix. */
async function searchHeldBack(pg, q, limit = 20) {
  const term = String(q ?? '').trim();
  if (!term) return [];
  const { rows } = await pg.query(
    `${ROW_SQL}
      WHERE h.brand ILIKE $1
      ORDER BY (lower(h.brand) = $2) DESC, (lower(h.brand) LIKE $3) DESC, h.brand, h.country_code, h.held_back_id
      LIMIT $4`,
    [`%${likeText(term)}%`, term.toLowerCase(), `${likeText(term.toLowerCase())}%`, limit]
  );
  return rows;
}

/** The held-back products of each name, by exact brand: Map lowerName -> rows. */
async function heldBackFor(pg, names) {
  const out = new Map();
  const lowered = [...new Set(names.map((n) => String(n).trim().toLowerCase()).filter(Boolean))];
  if (!lowered.length) return out;
  const { rows } = await pg.query(
    `${ROW_SQL}
      WHERE lower(h.brand) = ANY($1)
      ORDER BY h.country_code, h.brand, h.held_back_id`,
    [lowered]
  );
  for (const r of rows) {
    const k = r.brand.toLowerCase();
    if (!out.has(k)) out.set(k, []);
    out.get(k).push(r);
  }
  return out;
}

export { searchHeldBack, heldBackFor };
