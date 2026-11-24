import { resolveEntries, lookupNames } from './resolve.js';
import { ROUTE_ATC } from './classes.js';
import { likeText } from './nameMatch.js';

// Drug lookups. Single source of truth for drug data; REST routes, MCP tools,
// and the chat endpoint all call these — they never write their own SQL.
// Each function takes the pg wrapper (fastify.pg) so it stays framework-free
// and unit-testable with a mocked query().
//
// Since the product model (docs/audit/2026-10-21-combination-products-spec.md), a brand is
// a PRODUCT with one or more ingredients rather than a name stored on a drug. Search and
// parsing return product rows beside drug rows, and a profile is a drug's or a
// combination's.

// A product's ingredient set, as products.ingredient_key stores it.
const keyOf = (drugIds) => [...drugIds].sort((a, b) => a - b).join('+');

// Search by a drug's own names (DDInter's label, the generic, the aliases) and by product
// brand. `q` is a case-insensitive substring; an empty or absent q lists the drugs.
//
// Drug rows, { kind: 'drug', drug_id, drug_name, generic_name, matched_alias }, come first,
// ranked generic first: exact generic, exact alias, generic substring, alias substring,
// prefix, then name. Without it "statin" listed Octreotide (via the brand Sandostatin)
// above Simvastatin. A brand hit is a product row now, and every drug row precedes every
// product row.
//
// Combination-name rows, { kind: 'combination', name, ingredients, country_codes }, come between
// the two (docs/audit/2026-10-27-combination-names-spec.md): an approved name for a fixed set
// ("Co-amoxiclav"), matched without its spaces, hyphens and dashes, exact first. country_codes are the
// countries with a live product of that set, [] when none: the name is its ingredients,
// whoever makes them.
//
// Product rows, { kind: 'product', product_id, brand, country_codes, ingredients }: one per
// brand and ingredient set, whichever countries list it, ranked exact, prefix, substring.
// An EXACT drug hit drops products whose brand merely contains the query. Real registry
// data forced this: Singapore lists "AXCEL PARACETAMOL-120 (CHERRY)", so a search for the
// INN "Paracetamol" matched a trade name by substring and would have shown that box to
// someone who typed a generic name. An INN is not a trade name.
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

// The countries with a live product of each ingredient key: a combination name's "where it is
// made", [] for none.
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

// The presentations of the products in an int[] expression, as [{ label, dosage_form, route,
// country, strengths }] by label then country: the register's own strength and form, and the
// form and route read from it where a word list could (db/dosage-form.js). `strengths` is one
// { ingredient, strength } per active ingredient in the register's order, the ingredient named
// as a profile names it (generic name, else the lower-cased drug name), or null when the
// register's strengths could not be paired with the ingredients. NULL is unknown, never a guess.
// The same label in two countries is two presentations.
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

// The same, one row per product: { product_id, presentations } for the products in `ids` (an
// int[] parameter). Inside a correlated subquery PRESENTATIONS_SQL is not filtered by its
// product, and builds every presentation in the register for each row (a medicine page with 487
// brands took 50 s), so a page of products asks for theirs at once.
const PRESENTATIONS_BY_PRODUCT_SQL = (ids) => `
  SELECT s.product_id, json_agg(${PRESENTATION_JSON} ORDER BY s.label, s.country) AS presentations
    FROM (SELECT DISTINCT pp.product_id, pp.label, pp.dosage_form, pp.route, p.country_code::text AS country, pp.strengths
            FROM medguard.product_presentations pp JOIN medguard.products p USING (product_id)
           WHERE pp.product_id = ANY(${ids})) s
   GROUP BY s.product_id`;

// Each country's products of one ingredient set, with the forms and routes they come in:
// { country -> [{ product_id, brand, dosage_forms, routes }] }, by brand.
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

// One drug's profile by id: identity, the brands of the single-ingredient products it is,
// and its class tags.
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

// Full profile by any name: { kind: 'drug', ... } for a drug or a single-ingredient
// product (the drug it contains); { kind: 'product', ... } for a combination brand, with each
// ingredient's identity and class; { kind: 'combination', name, ... } for a combination name
// (co-amoxiclav), with the countries that have any live product of its set;
// { kind: 'ambiguous', candidates } for a brand with several ingredient sets, reported rather
// than guessed. Null if not found.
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
  // Capped, with the total: every consumer of this endpoint is a tool whose output a model
  // pays for, in both content and structuredContent, and Philippine paracetamol alone has
  // 416 brands. The public profile is not capped, since Compare shows every brand.
  // `markets` says which country registered which brand, with that country's own count and
  // supply classes; `brand_names` stays, pooled, for clients that predate it.
  const brands = drug.brand_names || [];
  const markets = (await drugMarkets(pg, drug.drug_id)).map((m) => ({
    country: m.country,
    brands: m.brands.slice(0, MARKET_BRAND_LIMIT),
    brand_count: m.brands.length,
    legal_statuses: m.legalStatuses,
  }));
  return { ...drug, brand_names: brands.slice(0, BRAND_LIMIT), brand_count: brands.length, markets };
}

// The public, lay-facing projection of a drug's IDENTITY only: generic (active
// ingredient), the brands it is sold as, and its drug class. Deliberately drops internal
// ids and never touches the interactions table — the general-public view must not expose
// interaction or severity data.
//
// `markets` is what makes the brand answer usable: a brand is only a fact about a country,
// and RxNorm's are American. Each entry names the country, the brands registered there, and
// the legal supply statuses recorded for it. legalStatuses is an ARRAY and is not collapsed
// here: one ingredient legitimately carries different statuses across preparations, and
// picking one would state something false about the other.
//
// `formularies` names the national formularies that list the drug ("pndf"). Empty is not
// "unlisted": a formulary name that matched no drug leaves no row either.
// A drug's brands and supply classes by country, from its single-ingredient products and
// drug_legal_status: [{ country, brands, legalStatuses }], by country code.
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
    // The name the website titles it by where the Philippine formulary calls it otherwise.
    phName: drug.ph_name,
    // Kept: the pooled, all-countries list the existing view already renders.
    brandNames: drug.brand_names || [],
    className: drug.class_name,
    classAtc: drug.class_atc,
    // Every therapeutic class, for Compare's "same drug class": the one above is for display only.
    classes: drug.classes.filter((c) => !new RegExp(ROUTE_ATC).test(c.atc_code))
      .map((c) => ({ atc: c.atc_code, name: c.class_name })),
    markets,
    formularies: formularies.rows.map((r) => r.source),
    ingredients: [{
      drugName: drug.drug_name, genericName: drug.generic_name, phName: drug.ph_name, className: drug.class_name, classAtc: drug.class_atc,
    }],
  };
}

// A combination's public profile: each ingredient with its class, the brands with exactly
// this ingredient set in each country (Compare's "also sold as"), and the formularies that
// list the set as a whole (formulary_combinations).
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

// The public profile for a name or a product id: a drug's, a combination's, or
// { kind: 'ambiguous', candidates }. Null if not found.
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
  // A combination name (co-amoxiclav) is its ingredients, whoever makes them: no brand, no
  // countries of its own and no forms, since no one product's forms are the name's.
  if (entry.kind === 'combination') {
    const { brand, ...rest } = profile;
    return { ...rest, kind: 'combination', name: brand };
  }
  // A product looked up as itself speaks for its brand: the countries that register it with
  // these ingredients, and what it comes as in each, whichever country's product was picked.
  if (profile && entry.kind === 'product') {
    const key = keyOf(entry.ingredients.map((i) => i.drugId));
    // Its registrations too, as each register wrote them (db/schema.sql, product_registrations),
    // and the date the Philippine register was read.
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
    // Other medicines under the same brand string, one per ingredient set, never merged:
    // Levitra is levetiracetam in the Philippines and vardenafil in the US.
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
    // Its brand too, single-ingredient or not: Compare reads a release named only in the
    // brand from it ("Tegretol CR 200" is a 200 mg film-coated tablet in Singapore's label).
    profile.brand = entry.name;
    // The product it resolved to, so a brand typed by name can link its page.
    profile.productId = entry.productId;
    profile.countryCodes = rows[0].codes ?? [];
    profile.presentations = rows[0].p;
    profile.registrations = rows[0].registrations;
    profile.registerDate = rows[0].register_date;
    profile.sameBrand = same.rows;
    // The picked product's own US label, the latest of its labels (db/schema.sql, us_labels).
    // Only a US product has one: never the label of the brand's box in another country.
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

// Pull medicine names out of free-typed prescription text.
//
// Deterministic: the text is split into word runs and every 1-to-3 word window is
// resolved exactly as a typed name is (src/services/resolve.js): a drug's own names, then
// product brands. No model is involved, which means this cannot invent a medicine that is
// not in the reference data, needs no credential, and is testable. "Amoxil 500mg TID"
// matches because Amoxil is a product on file, not because anything guessed. A brand with
// several ingredient sets comes back as { kind: 'ambiguous', candidates } for the
// pharmacist to pick; a combination comes back whole, never as one of its ingredients.
//
// What it deliberately does NOT do is report what it failed to understand. Every
// unmatched word in a prescription is not a missed drug, and listing dosages and
// abbreviations as "unresolved" would drown the real signal from the interaction check.
// The pharmacist confirms the extracted list before it is checked, which is why the
// route describes this as a convenience rather than a reading of the prescription.
const MAX_NGRAM = 3;

async function parsePrescription(pg, text) {
  if (!text || !text.trim()) return [];

  // Runs of letters, digits and internal hyphens. Splitting on everything else keeps
  // dosages and punctuation from joining two drug names into one phrase.
  const tokens = String(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .filter(Boolean);

  const candidates = new Map(); // ngram -> { start, end }
  for (let i = 0; i < tokens.length; i++) {
    for (let n = 1; n <= MAX_NGRAM && i + n <= tokens.length; n++) {
      const gram = tokens.slice(i, i + n).join(' ');
      if (gram.length < 3) continue; // "of", "b d" and the like can only be noise
      if (!candidates.has(gram)) candidates.set(gram, { start: i, end: i + n });
    }
  }
  // A dose stuck to a name ("Paracetamol500mg"): the word's letters alone are tried too, over the
  // same word, after it, so where the whole word is a name (26 brands end in digits: Para500,
  // Atorvax20) it is matched first and keeps the word (owner, 2026-10-27).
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
      // A combination name is one entry: a dose beside it picks nothing, since no products
      // stand behind it to choose between.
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

  // Longest match wins, and a matched span is consumed. Without this, "acetylsalicylic
  // acid" would also return the shorter "salicylic acid" sitting inside it.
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
  // A product says where it is on record and what it comes as, as a search row does: its
  // countries, and the presentations of every live product of that brand and ingredient set.
  // So does each candidate of an ambiguous name: the website picks one by the dose written
  // beside it, when only one comes at that strength (owner, 2026-10-26).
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

// The name the website shows a medicine by where the Philippine formulary calls it otherwise,
// keyed by DDInter's name (Acetaminophen: Paracetamol). The hand-checked list in
// db/data/philippine-names.json. Display only: everything is still looked up by DDInter's name.
async function philippineNames(pg) {
  const { rows } = await pg.query('SELECT drug_name, ph_name FROM medguard.drugs WHERE ph_name IS NOT NULL');
  return Object.fromEntries(rows.map((r) => [r.drug_name, r.ph_name]));
}

export { searchDrugs, getDrug, getPublicProfile, parsePrescription, philippineNames, PRESENTATIONS_BY_PRODUCT_SQL };
