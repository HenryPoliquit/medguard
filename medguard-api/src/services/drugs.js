import { resolveEntries, lookupNames } from './resolve.js';
import { ROUTE_ATC } from './classes.js';
import { likeText } from './nameMatch.js';

// A brand is a PRODUCT with one or more ingredients, not a name on a drug.

const keyOf = (drugIds) => [...drugIds].sort((a, b) => a - b).join('+');

// Drug rows first (exact generic, exact alias, substrings, prefix, name), then combination names,
// then products.
// An exact drug hit drops products whose brand only contains it: "Paracetamol" must not show "AXCEL
// PARACETAMOL-120".
async function searchDrugs(pg, q, limit = 50) {
  if (!q || !q.trim()) {
    const all = await pg.query(
      'SELECT drug_id, drug_name, generic_name FROM medguard.drugs ORDER BY drug_name LIMIT $1',
      [limit]
    );
    return all.rows.map((r) => ({ kind: 'drug', ...r, matched_alias: null }));
  }
  const term = q.trim();
  const low = term.toLowerCase();
  const like = `%${likeText(term)}%`;
  const drugRes = await pg.query(
    `SELECT drug_id, drug_name, generic_name,
            CASE WHEN drug_name ILIKE $1 OR generic_name ILIKE $1 THEN NULL
                 ELSE (SELECT a FROM unnest(alt_names) a WHERE a ILIKE $1
                        ORDER BY (lower(a) = $4) DESC, a LIMIT 1)
            END AS matched_alias,
            (lower(drug_name) = $4 OR lower(generic_name) = $4
             OR EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE lower(a) = $4)) AS exact
       FROM medguard.drugs
      WHERE drug_name ILIKE $1
         OR generic_name ILIKE $1
         OR EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE a ILIKE $1)
      ORDER BY (lower(drug_name) = $4 OR lower(generic_name) = $4) DESC,
               EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE lower(a) = $4) DESC,
               (drug_name ILIKE $1 OR generic_name ILIKE $1) DESC,
               EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE a ILIKE $1) DESC,
               (drug_name ILIKE $2) DESC,
               drug_name
      LIMIT $3`,
    [like, `${likeText(term)}%`, limit, low]
  );
  const drugRows = drugRes.rows.map(({ exact, ...r }) => ({ kind: 'drug', ...r }));
  if (drugRows.length >= limit) return drugRows;

  const squeezed = low.replace(/[\s–—-]/g, '');
  const comboRes = squeezed ? await pg.query(
    `SELECT c.name, c.ingredient_key,
            (SELECT array_agg(d.drug_name ORDER BY d.drug_name) FROM medguard.drugs d
              WHERE d.drug_id = ANY(string_to_array(c.ingredient_key, '+')::int[])) AS ingredients
       FROM medguard.combination_names c
      WHERE regexp_replace(lower(c.name), '[[:space:]–—-]', '', 'g') LIKE $1
      ORDER BY (regexp_replace(lower(c.name), '[[:space:]–—-]', '', 'g') = $2) DESC, c.name
      LIMIT $3`,
    [`%${likeText(squeezed)}%`, squeezed, limit - drugRows.length]
  ) : { rows: [] };
  const countries = await countriesOfKeys(pg, comboRes.rows.map((r) => r.ingredient_key));
  const comboRows = comboRes.rows.map((r) => ({
    kind: 'combination', name: r.name, ingredients: r.ingredients, country_codes: countries.get(r.ingredient_key) ?? [],
  }));
  const room = limit - drugRows.length - comboRows.length;
  if (room <= 0) return [...drugRows, ...comboRows];

  const exactDrug = drugRes.rows.some((r) => r.exact);
  const productRes = await pg.query(
    `SELECT g.product_id, g.brand, g.country_codes,
            (SELECT array_agg(d.drug_name ORDER BY d.drug_name)
               FROM medguard.product_ingredients pi
               JOIN medguard.drugs d ON d.drug_id = pi.drug_id
              WHERE pi.product_id = g.product_id) AS ingredients,
            ${PRESENTATIONS_SQL('g.product_ids')} AS presentations
       FROM (SELECT min(p.product_id) AS product_id, min(p.brand) AS brand,
                    array_agg(DISTINCT p.country_code::text ORDER BY p.country_code::text) AS country_codes,
                    array_agg(p.product_id) AS product_ids,
                    lower(p.brand) AS lowered
               FROM medguard.products p
              WHERE p.brand ILIKE $1 AND p.retired_at IS NULL ${exactDrug ? 'AND lower(p.brand) = $3' : ''}
              GROUP BY lower(p.brand), p.ingredient_key) g
      ORDER BY (g.lowered = $3) DESC, (g.lowered LIKE $2) DESC, g.brand, g.product_id
      LIMIT $4`,
    [like, `${likeText(low)}%`, low, room]
  );
  return [...drugRows, ...comboRows, ...productRes.rows.map((r) => ({ kind: 'product', ...r }))];
}

async function countriesOfKeys(pg, keys) {
  const out = new Map();
  if (!keys.length) return out;
  const { rows } = await pg.query(
    `SELECT ingredient_key, array_agg(DISTINCT country_code::text ORDER BY country_code::text) AS codes
       FROM medguard.products WHERE ingredient_key = ANY($1) AND retired_at IS NULL
      GROUP BY ingredient_key`,
    [keys]
  );
  for (const r of rows) out.set(r.ingredient_key, r.codes);
  return out;
}

// NULL is unknown, never a guess. The same label in two countries is two presentations.
const PRESENTATION_JSON = `json_build_object('label', s.label, 'dosage_form', s.dosage_form, 'route', s.route,
                                    'country', s.country,
                                    'strengths', (SELECT json_agg(json_build_object(
                                                    'ingredient', COALESCE(d.generic_name, lower(d.drug_name)),
                                                    'strength', t.e->>'strength') ORDER BY t.ord)
                                                   FROM jsonb_array_elements(s.strengths) WITH ORDINALITY AS t(e, ord)
                                                   JOIN medguard.drugs d ON d.drug_id = (t.e->>'drugId')::int))`;
const PRESENTATIONS_SQL = (ids) => `COALESCE((
  SELECT json_agg(${PRESENTATION_JSON} ORDER BY s.label, s.country)
    FROM (SELECT DISTINCT pp.label, pp.dosage_form, pp.route, p.country_code::text AS country, pp.strengths
            FROM medguard.product_presentations pp JOIN medguard.products p USING (product_id)
           WHERE pp.product_id = ANY(${ids})) s), '[]'::json)`;

// Batched: as a correlated subquery this built every presentation per row (a 487-brand page took 50
// s).
const PRESENTATIONS_BY_PRODUCT_SQL = (ids) => `
  SELECT s.product_id, json_agg(${PRESENTATION_JSON} ORDER BY s.label, s.country) AS presentations
    FROM (SELECT DISTINCT pp.product_id, pp.label, pp.dosage_form, pp.route, p.country_code::text AS country, pp.strengths
            FROM medguard.product_presentations pp JOIN medguard.products p USING (product_id)
           WHERE pp.product_id = ANY(${ids})) s
   GROUP BY s.product_id`;

async function marketProducts(pg, key) {
  const { rows } = await pg.query(
    `SELECT p.country_code::text AS country, p.product_id, p.brand,
            ARRAY(SELECT DISTINCT pp.dosage_form FROM medguard.product_presentations pp
                   WHERE pp.product_id = p.product_id AND pp.dosage_form IS NOT NULL ORDER BY 1) AS dosage_forms,
            ARRAY(SELECT DISTINCT pp.route FROM medguard.product_presentations pp
                   WHERE pp.product_id = p.product_id AND pp.route IS NOT NULL ORDER BY 1) AS routes
       FROM medguard.products p
      WHERE p.ingredient_key = $1 AND p.retired_at IS NULL
      ORDER BY p.country_code, lower(p.brand), p.product_id`,
    [key]
  );
  const byCountry = new Map();
  for (const { country, ...product } of rows) {
    if (!byCountry.has(country)) byCountry.set(country, []);
    byCountry.get(country).push(product);
  }
  return byCountry;
}

const BRAND_LIMIT = 20;
const MARKET_BRAND_LIMIT = 10;

async function drugProfile(pg, drugId) {
  const res = await pg.query(
    `SELECT d.drug_id, d.drug_name, d.ddinter_id, d.generic_name, d.class_atc, d.class_name, d.ph_name,
            (SELECT array_agg(s.brand ORDER BY s.brand)
               FROM (SELECT DISTINCT ON (lower(p.brand)) p.brand::text AS brand
                       FROM medguard.products p
                      WHERE p.ingredient_key = d.drug_id::text AND p.retired_at IS NULL
                      ORDER BY lower(p.brand), p.brand) s) AS brand_names
       FROM medguard.drugs d
      WHERE d.drug_id = $1`,
    [drugId]
  );
  const drug = res.rows[0];
  if (!drug) return null;
  const classes = await pg.query(
    'SELECT atc_code, class_name, source FROM medguard.drug_classes WHERE drug_id = $1 ORDER BY atc_code',
    [drug.drug_id]
  );
  return { kind: 'drug', ...drug, classes: classes.rows };
}

// A brand with several ingredient sets is { kind: 'ambiguous', candidates }, never guessed.
async function getDrug(pg, name) {
  const { entries, ambiguous } = await resolveEntries(pg, { names: [name] });
  if (ambiguous.length) return { kind: 'ambiguous', candidates: ambiguous[0].candidates };
  const [entry] = entries;
  if (!entry) return null;
  if (entry.ingredients.length > 1) {
    const ids = entry.ingredients.map((i) => i.drugId);
    const named = entry.kind === 'combination';
    const [ingredients, countries] = await Promise.all([
      pg.query(
        `SELECT drug_name, generic_name, class_atc, class_name
           FROM medguard.drugs WHERE drug_id = ANY($1) ORDER BY drug_name`,
        [ids]
      ),
      pg.query(
        `SELECT array_agg(DISTINCT country_code::text ORDER BY country_code::text) AS codes
           FROM medguard.products
          WHERE ($1::text IS NULL OR lower(brand) = lower($1)) AND ingredient_key = $2 AND retired_at IS NULL`,
        [named ? null : entry.name, keyOf(ids)]
      ),
    ]);
    if (named) {
      return { kind: 'combination', name: entry.name, country_codes: countries.rows[0]?.codes ?? [], ingredients: ingredients.rows };
    }
    return {
      kind: 'product',
      product_id: entry.productId,
      brand: entry.name,
      country_codes: countries.rows[0]?.codes ?? [],
      ingredients: ingredients.rows,
    };
  }
  const drug = await drugProfile(pg, entry.ingredients[0].drugId);
  // Capped: every consumer is a tool whose output a model pays for (PH paracetamol has 416 brands).
  const brands = drug.brand_names || [];
  const markets = (await drugMarkets(pg, drug.drug_id)).map((m) => ({
    country: m.country,
    brands: m.brands.slice(0, MARKET_BRAND_LIMIT),
    brand_count: m.brands.length,
    legal_statuses: m.legalStatuses,
  }));
  return { ...drug, brand_names: brands.slice(0, BRAND_LIMIT), brand_count: brands.length, markets };
}

// Identity only, never interaction data. legalStatuses is not collapsed: one ingredient can differ
// by preparation.
async function drugMarkets(pg, drugId) {
  const [brands, statuses] = await Promise.all([
    pg.query(
      `SELECT country_code::text AS country_code, array_agg(DISTINCT brand::text ORDER BY brand::text) AS brands
         FROM medguard.products WHERE ingredient_key = $1 AND retired_at IS NULL GROUP BY country_code`,
      [String(drugId)]
    ),
    pg.query(
      `SELECT country_code, array_agg(status ORDER BY status) AS statuses
         FROM medguard.drug_legal_status WHERE drug_id = $1 GROUP BY country_code`,
      [drugId]
    ),
  ]);
  const byCountry = new Map();
  for (const r of brands.rows) {
    byCountry.set(r.country_code, { country: r.country_code, brands: r.brands, legalStatuses: [] });
  }
  for (const r of statuses.rows) {
    const entry = byCountry.get(r.country_code)
      || { country: r.country_code, brands: [], legalStatuses: [] };
    entry.legalStatuses = r.statuses;
    byCountry.set(r.country_code, entry);
  }
  return [...byCountry.values()].sort((a, b) => a.country.localeCompare(b.country));
}

async function publicDrugProfile(pg, drugId) {
  const drug = await drugProfile(pg, drugId);
  if (!drug) return null;
  const [markets, formularies, products] = await Promise.all([
    drugMarkets(pg, drug.drug_id),
    pg.query(
      'SELECT source FROM medguard.drug_formulary WHERE drug_id = $1 ORDER BY source',
      [drug.drug_id]
    ),
    marketProducts(pg, String(drug.drug_id)),
  ]);
  for (const m of markets) m.products = products.get(m.country) ?? [];

  return {
    kind: 'drug',
    drugName: drug.drug_name,
    genericName: drug.generic_name,
    phName: drug.ph_name,
    brandNames: drug.brand_names || [],
    className: drug.class_name,
    classAtc: drug.class_atc,
    classes: drug.classes.filter((c) => !new RegExp(ROUTE_ATC).test(c.atc_code))
      .map((c) => ({ atc: c.atc_code, name: c.class_name })),
    markets,
    formularies: formularies.rows.map((r) => r.source),
    ingredients: [{
      drugName: drug.drug_name, genericName: drug.generic_name, phName: drug.ph_name, className: drug.class_name, classAtc: drug.class_atc,
    }],
  };
}

async function combinationProfile(pg, entry) {
  const ids = entry.ingredients.map((i) => i.drugId);
  const key = keyOf(ids);
  const [ingredients, markets, formularies, products] = await Promise.all([
    pg.query(
      `SELECT drug_name, COALESCE(generic_name, lower(drug_name)) AS generic_name, ph_name, class_name, class_atc
         FROM medguard.drugs WHERE drug_id = ANY($1) ORDER BY 2`,
      [ids]
    ),
    pg.query(
      `SELECT country_code::text AS country_code, array_agg(DISTINCT brand::text ORDER BY brand::text) AS brands
         FROM medguard.products WHERE ingredient_key = $1 AND retired_at IS NULL
        GROUP BY country_code ORDER BY 1`,
      [key]
    ),
    pg.query(
      'SELECT source FROM medguard.formulary_combinations WHERE ingredient_key = $1 ORDER BY source',
      [key]
    ),
    marketProducts(pg, key),
  ]);
  return {
    kind: 'product',
    brand: entry.name,
    ingredients: ingredients.rows.map((r) => ({
      drugName: r.drug_name, genericName: r.generic_name, phName: r.ph_name, className: r.class_name, classAtc: r.class_atc,
    })),
    markets: markets.rows.map((r) => ({
      country: r.country_code, brands: r.brands, legalStatuses: [], products: products.get(r.country_code) ?? [],
    })),
    formularies: formularies.rows.map((r) => r.source),
  };
}

async function getPublicProfile(pg, { name = null, productId = null } = {}) {
  const { entries, ambiguous } = await resolveEntries(
    pg, name != null ? { names: [name] } : { productIds: [productId] }
  );
  if (ambiguous.length) return { kind: 'ambiguous', candidates: ambiguous[0].candidates };
  const [entry] = entries;
  if (!entry) return null;
  const profile = entry.ingredients.length > 1
    ? await combinationProfile(pg, entry)
    : await publicDrugProfile(pg, entry.ingredients[0].drugId);
  if (entry.kind === 'combination') {
    const { brand, ...rest } = profile;
    return { ...rest, kind: 'combination', name: brand };
  }
  if (profile && entry.kind === 'product') {
    const key = keyOf(entry.ingredients.map((i) => i.drugId));
    const { rows } = await pg.query(
      `WITH same AS (
         SELECT product_id, country_code FROM medguard.products
          WHERE lower(brand) = lower($1) AND ingredient_key = $2 AND retired_at IS NULL),
       regs AS (SELECT r.* FROM medguard.product_registrations r WHERE r.product_id IN (SELECT product_id FROM same))
       SELECT (SELECT array_agg(DISTINCT country_code::text ORDER BY country_code::text) FROM same) AS codes,
              COALESCE((SELECT json_agg(json_build_object('ref', ref, 'kind', kind, 'presentation', presentation, 'holder', holder,
                          'manufacturer', manufacturer, 'manufacturerCountry', manufacturer_country,
                          'importer', importer, 'distributor', distributor, 'trader', trader,
                          'packaging', packaging, 'issued', issued, 'expires', expires,
                          'application', application, 'leaflets', leaflets) ORDER BY ref COLLATE "C")
                          FROM regs), '[]'::json) AS registrations,
              (SELECT max(as_of)::text FROM regs) AS register_date,
              ${PRESENTATIONS_SQL('ARRAY(SELECT product_id FROM same)')} AS p`,
      [entry.name, key]
    );
    // One per ingredient set, never merged: Levitra is levetiracetam in PH and vardenafil in the
    // US.
    const same = await pg.query(
      `SELECT min(p.product_id) AS "productId",
              array_agg(DISTINCT p.country_code::text ORDER BY p.country_code::text) AS "countryCodes",
              (SELECT array_agg(d.drug_name ORDER BY d.drug_name)
                 FROM medguard.drugs d WHERE d.drug_id = ANY(string_to_array(p.ingredient_key, '+')::int[])) AS ingredients
         FROM medguard.products p
        WHERE lower(p.brand) = lower($1) AND p.ingredient_key <> $2 AND p.retired_at IS NULL
        GROUP BY p.ingredient_key
        ORDER BY 1`,
      [entry.name, key]
    );
    // Compare reads a release named only in the brand ("Tegretol CR 200").
    profile.brand = entry.name;
    profile.productId = entry.productId;
    profile.countryCodes = rows[0].codes ?? [];
    profile.presentations = rows[0].p;
    profile.registrations = rows[0].registrations;
    profile.registerDate = rows[0].register_date;
    profile.sameBrand = same.rows;
    // Never the label of the brand's box in another country.
    const label = await pg.query(
      `SELECT l.set_id AS "setId", l.effective::text AS effective, l.boxed_warning AS "boxedWarning", l.storage
         FROM medguard.product_labels pl JOIN medguard.us_labels l USING (set_id)
         JOIN medguard.products p USING (product_id)
        WHERE pl.product_id = $1 AND p.country_code = 'US'
        ORDER BY l.effective DESC, l.set_id LIMIT 1`,
      [entry.productId]
    );
    profile.usLabel = label.rows[0] ?? null;
  }
  return profile;
}

// Deterministic: every 1-3 word window is resolved like a typed name, so nothing is invented.
// Unmatched words are not reported; the pharmacist confirms the list before it is checked.
const MAX_NGRAM = 3;

async function parsePrescription(pg, text) {
  if (!text || !text.trim()) return [];

  const tokens = String(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .filter(Boolean);

  const candidates = new Map();
  for (let i = 0; i < tokens.length; i++) {
    for (let n = 1; n <= MAX_NGRAM && i + n <= tokens.length; n++) {
      const gram = tokens.slice(i, i + n).join(' ');
      if (gram.length < 3) continue;
      if (!candidates.has(gram)) candidates.set(gram, { start: i, end: i + n });
    }
  }
  // A dose stuck to a name ("Paracetamol500mg"); a whole word that is a name (Para500) wins.
  tokens.forEach((t, i) => {
    const letters = /^(\p{L}{4,})\p{N}/u.exec(t)?.[1];
    if (letters && !candidates.has(letters)) candidates.set(letters, { start: i, end: i + 1 });
  });
  if (!candidates.size) return [];

  const grams = [...candidates.keys()];
  const { drugHits, comboHits, groups, ingredients } = await lookupNames(pg, grams);
  const namesOf = (productId) => (ingredients.get(productId) ?? []).map((i) => i.drugName);
  const matches = [];
  for (const gram of grams) {
    const span = candidates.get(gram);
    if (drugHits.has(gram)) {
      for (const d of drugHits.get(gram)) {
        matches.push({ ...span, key: `drug:${d.drug_id}`, row: { kind: 'drug', drug_name: d.drug_name, matched_text: gram } });
      }
    } else if (comboHits.has(gram)) {
      const c = comboHits.get(gram);
      matches.push({
        ...span,
        key: `combination:${c.key}`,
        row: { kind: 'combination', name: c.name, ingredients: c.ingredients.map((i) => i.drugName), matched_text: gram, _key: c.key },
      });
    } else if (groups.has(gram)) {
      const sets = groups.get(gram);
      if (sets.length === 1) {
        const [s] = sets;
        matches.push({
          ...span,
          key: `product:${s.brand.toLowerCase()}:${s.key}`,
          row: { kind: 'product', product_id: s.productId, brand: s.brand, ingredients: namesOf(s.productId), matched_text: gram },
        });
      } else {
        matches.push({
          ...span,
          key: `ambiguous:${gram}`,
          row: {
            kind: 'ambiguous',
            matched_text: gram,
            candidates: sets.map((s) => ({
              productId: s.productId, brand: s.brand, countryCodes: s.countryCodes, ingredients: namesOf(s.productId),
            })),
          },
        });
      }
    }
  }

  // Longest match wins, so "acetylsalicylic acid" does not also return "salicylic acid".
  matches.sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const taken = new Set();
  const seen = new Set();
  const out = [];
  for (const m of matches) {
    let overlaps = false;
    for (let i = m.start; i < m.end; i++) if (taken.has(i)) overlaps = true;
    if (overlaps || seen.has(m.key)) continue;
    for (let i = m.start; i < m.end; i++) taken.add(i);
    seen.add(m.key);
    out.push(m);
  }
  // The website picks a candidate by the dose written beside it.
  const rows = out.sort((a, b) => a.start - b.start).map((m) => m.row);
  const formsOf = async (brand, productId) => {
    const { rows: [g] } = await pg.query(
      `WITH same AS (
         SELECT product_id, country_code FROM medguard.products
          WHERE lower(brand) = lower($1) AND retired_at IS NULL
            AND ingredient_key = (SELECT ingredient_key FROM medguard.products WHERE product_id = $2))
       SELECT (SELECT array_agg(DISTINCT country_code::text ORDER BY country_code::text) FROM same) AS codes,
              ${PRESENTATIONS_SQL('ARRAY(SELECT product_id FROM same)')} AS p`,
      [brand, productId]
    );
    return { codes: g.codes ?? [], presentations: g.p };
  };
  const comboCountries = await countriesOfKeys(pg, rows.filter((r) => r.kind === 'combination').map((r) => r._key));
  for (const r of rows.filter((x) => x.kind === 'combination')) {
    r.country_codes = comboCountries.get(r._key) ?? [];
    delete r._key;
  }
  await Promise.all(rows.flatMap((r) => {
    if (r.kind === 'product') {
      return [formsOf(r.brand, r.product_id).then((f) => { r.country_codes = f.codes; r.presentations = f.presentations; })];
    }
    if (r.kind === 'ambiguous') {
      return r.candidates.map((c) => formsOf(c.brand, c.productId).then((f) => { c.presentations = f.presentations; }));
    }
    return [];
  }));
  return rows;
}

// Display only: everything is still looked up by DDInter's name.
async function philippineNames(pg) {
  const { rows } = await pg.query('SELECT drug_name, ph_name FROM medguard.drugs WHERE ph_name IS NOT NULL');
  return Object.fromEntries(rows.map((r) => [r.drug_name, r.ph_name]));
}

export { searchDrugs, getDrug, getPublicProfile, parsePrescription, philippineNames, PRESENTATIONS_BY_PRODUCT_SQL };
