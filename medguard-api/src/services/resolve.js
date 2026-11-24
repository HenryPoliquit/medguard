// What the user entered, resolved: a drug, a product, or an ambiguity
// (docs/audit/2026-10-21-combination-products-spec.md §6.10).
//
// A name is tried against the DRUG names first: DDInter's own label, the generic and the
// INN/BAN aliases (drugNameMatches). A generic is not a trade name, so a name that is a
// drug's name is that drug, whatever brands share it. Only a name that is no drug's name
// is tried against product brands, across every country. One ingredient set makes a
// product entry. Two or more are AMBIGUOUS and come back with their candidates: never a
// union of them, never a silent pick. A product id, which is what the website sends for
// the product the user picked, resolves to exactly that product.
//
// Entries are de-duplicated by what they are, not by how they were spelled. One drug is one
// entry, and one brand with one ingredient set is one entry whichever country listed it.
// An entry's `name` is the canonical one: the DDInter drug name, or the product's brand.
//
// Between the two comes a COMBINATION NAME (docs/audit/2026-10-27-combination-names-spec.md):
// an approved generic name for a fixed set of ingredients ("Co-amoxiclav"), from
// medguard.combination_names. It ranks with generic names, above brands, and becomes one entry
// of kind 'combination' holding its ingredients, checked as a combination product is. Its
// spelling is forgiving of spaces, hyphens and dashes ("co amoxiclav", "Coamoxiclav", "Co–amoxiclav",
// as text copied from the BNF writes it).
import { drugNameMatches } from './nameMatch.js';

async function ingredientsOf(pg, productIds) {
  const out = new Map();
  if (!productIds.length) return out;
  const { rows } = await pg.query(
    `SELECT pi.product_id, d.drug_id, d.drug_name
       FROM medguard.product_ingredients pi
       JOIN medguard.drugs d ON d.drug_id = pi.drug_id
      WHERE pi.product_id = ANY($1)
      ORDER BY d.drug_name`,
    [productIds]
  );
  for (const r of rows) {
    if (!out.has(r.product_id)) out.set(r.product_id, []);
    out.get(r.product_id).push({ drugId: r.drug_id, drugName: r.drug_name });
  }
  return out;
}

// Rows of one brand, grouped by ingredient set. Rows arrive ordered by product_id, so the
// first of each set is its lowest id, which stands for the set.
function bySet(rows) {
  const sets = new Map();
  for (const r of rows) {
    const s = sets.get(r.ingredient_key);
    if (s) {
      if (!s.countryCodes.includes(r.country_code)) s.countryCodes.push(r.country_code);
    } else {
      sets.set(r.ingredient_key, {
        productId: r.product_id, brand: r.brand, key: r.ingredient_key, countryCodes: [r.country_code],
      });
    }
  }
  return [...sets.values()];
}

// The drugs of an ingredient key ('12+34'), by DDInter name.
async function drugsOfKeys(pg, keys) {
  const out = new Map();
  const ids = [...new Set(keys.flatMap((k) => k.split('+').map(Number)))];
  if (!ids.length) return out;
  const { rows } = await pg.query(
    'SELECT drug_id, drug_name FROM medguard.drugs WHERE drug_id = ANY($1) ORDER BY drug_name', [ids]);
  for (const k of keys) {
    const mine = new Set(k.split('+').map(Number));
    out.set(k, rows.filter((r) => mine.has(r.drug_id)).map((r) => ({ drugId: r.drug_id, drugName: r.drug_name })));
  }
  return out;
}

/**
 * The lookups behind resolution, per lowered name: the drugs a name is the name of, else
 * the combination it is the approved name of, else the ingredient sets of the products it
 * is the brand of, with every reported product's ingredients. Shared with
 * parsePrescription(), which resolves every word window of a prescription at once.
 *
 * @param {string[]} wanted lowered, trimmed names
 */
async function lookupNames(pg, wanted) {
  const drugHits = new Map(); // lowered name -> drugs
  if (wanted.length) {
    const { rows } = await pg.query(
      `SELECT q.name, d.drug_id, d.drug_name
         FROM unnest($1::text[]) AS q(name)
         JOIN medguard.drugs d ON ${drugNameMatches('d', 'q.name')}
        ORDER BY d.drug_id`,
      [wanted]
    );
    for (const r of rows) {
      if (!drugHits.has(r.name)) drugHits.set(r.name, []);
      drugHits.get(r.name).push(r);
    }
  }

  const comboHits = new Map(); // lowered name -> { name, key, ingredients }
  const comboNames = wanted.filter((w) => !drugHits.has(w));
  if (comboNames.length) {
    const { rows } = await pg.query(
      `SELECT q.name AS asked, c.name, c.ingredient_key
         FROM unnest($1::text[]) AS q(name)
         JOIN medguard.combination_names c
           ON regexp_replace(lower(c.name), '[[:space:]–—-]', '', 'g') = regexp_replace(q.name, '[[:space:]–—-]', '', 'g')`,
      [comboNames]
    );
    const drugsOf = await drugsOfKeys(pg, rows.map((r) => r.ingredient_key));
    for (const r of rows) {
      comboHits.set(r.asked, { name: r.name, key: r.ingredient_key, ingredients: drugsOf.get(r.ingredient_key) });
    }
  }

  const brandHits = new Map(); // lowered name -> product rows
  const brandNames = wanted.filter((w) => !drugHits.has(w) && !comboHits.has(w));
  if (brandNames.length) {
    const { rows } = await pg.query(
      `SELECT q.name, p.product_id, p.brand, p.country_code, p.ingredient_key
         FROM unnest($1::text[]) AS q(name)
         JOIN medguard.products p ON lower(p.brand) = q.name AND p.retired_at IS NULL
        ORDER BY p.product_id`,
      [brandNames]
    );
    for (const r of rows) {
      if (!brandHits.has(r.name)) brandHits.set(r.name, []);
      brandHits.get(r.name).push(r);
    }
  }

  const groups = new Map([...brandHits].map(([name, rows]) => [name, bySet(rows)]));
  const ingredients = await ingredientsOf(pg, [...groups.values()].flat().map((s) => s.productId));
  return { drugHits, comboHits, groups, ingredients };
}

/**
 * @returns {{ entries: {key: string, name: string, kind: 'drug'|'combination'|'product', productId: number|null,
 *             ingredients: {drugId: number, drugName: string}[]}[],
 *             unresolved: string[],
 *             ambiguous: {name: string, candidates: {productId: number, brand: string,
 *             countryCodes: string[], ingredients: string[]}[]}[] }}
 */
//
// A retired product (its source no longer lists it) is never found by brand, and a
// product id resolves to one only with `includeRetired`, which only the shelf's own check
// passes: the shelf keeps what it holds, and nobody else can pick it up again.
async function resolveEntries(pg, { names = [], productIds = [], includeRetired = false } = {}) {
  const spelling = new Map(); // lowered name -> the first spelling given
  for (const n of names) {
    const s = String(n ?? '').trim();
    if (s && !spelling.has(s.toLowerCase())) spelling.set(s.toLowerCase(), s);
  }
  const wanted = [...spelling.keys()];
  const { drugHits, comboHits, groups, ingredients } = await lookupNames(pg, wanted);

  const ids = [...new Set(productIds)];
  const validIds = ids.filter(Number.isInteger);
  const idRows = new Map();
  if (validIds.length) {
    const { rows } = await pg.query(
      `SELECT product_id, brand, country_code, ingredient_key
         FROM medguard.products WHERE product_id = ANY($1) AND (retired_at IS NULL OR $2)`,
      [validIds, includeRetired]
    );
    for (const r of rows) idRows.set(r.product_id, r);
    const missing = [...idRows.keys()].filter((id) => !ingredients.has(id));
    for (const [id, list] of await ingredientsOf(pg, missing)) ingredients.set(id, list);
  }

  const entries = [];
  const seen = new Set();
  const push = (entry) => {
    if (seen.has(entry.key)) {
      // Reached by a second name too: no longer one name's route variant alone (attributePairs).
      const kept = entries.find((e) => e.key === entry.key);
      if (kept.asked !== entry.asked) kept.asked = null;
      return;
    }
    seen.add(entry.key);
    entries.push(entry);
  };
  const productEntry = (productId, brand, key) => ({
    key: `product:${brand.toLowerCase()}:${key}`,
    name: brand,
    kind: 'product',
    productId,
    ingredients: ingredients.get(productId) ?? [],
  });
  const unresolved = [];
  const ambiguous = [];

  for (const name of wanted) {
    if (drugHits.has(name)) {
      for (const d of drugHits.get(name)) {
        // `asked`: the one name that reached it. DDInter lists a medicine once per route ("Timolol",
        // "Timolol (ophthalmic)"), so one typed name can reach several drugs: one medicine, never
        // paired with itself.
        push({
          key: `drug:${d.drug_id}`, name: d.drug_name, kind: 'drug', productId: null,
          ingredients: [{ drugId: d.drug_id, drugName: d.drug_name }], asked: name,
        });
      }
    } else if (comboHits.has(name)) {
      const c = comboHits.get(name);
      push({ key: `combination:${c.key}`, name: c.name, kind: 'combination', productId: null, ingredients: c.ingredients });
    } else if (!groups.has(name)) {
      unresolved.push(spelling.get(name));
    } else if (groups.get(name).length === 1) {
      const [s] = groups.get(name);
      push(productEntry(s.productId, s.brand, s.key));
    } else {
      ambiguous.push({
        name: spelling.get(name),
        candidates: groups.get(name).map((s) => ({
          productId: s.productId,
          brand: s.brand,
          countryCodes: s.countryCodes,
          ingredients: (ingredients.get(s.productId) ?? []).map((i) => i.drugName),
        })),
      });
    }
  }
  for (const id of ids) {
    const r = idRows.get(id);
    if (r) push(productEntry(r.product_id, r.brand, r.ingredient_key));
    else unresolved.push(`#${id}`);
  }
  // Two products under one brand string (the US and the Singapore Norgesic, both picked
  // from the list) are two entries; each is named with what it contains, so no answer
  // that names its sources can make them one.
  const uses = new Map();
  for (const e of entries) uses.set(e.name.toLowerCase(), (uses.get(e.name.toLowerCase()) ?? 0) + 1);
  for (const e of entries) {
    if (e.kind === 'product' && uses.get(e.name.toLowerCase()) > 1) {
      e.name = `${e.name} (${e.ingredients.map((i) => i.drugName).join(' + ')})`;
    }
  }
  return { entries, unresolved, ambiguous };
}

export { resolveEntries, lookupNames };
