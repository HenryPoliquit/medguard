// The one writer for medguard.products and medguard.product_ingredients, shared by every
// brand importer so they cannot drift apart.
//
// A product is a brand, in a country, from a source, with one or more DDInter
// ingredients. Its identity includes the ingredient set, so a re-import finds the same row
// and keeps its id: a product a patient has saved to their shelf survives the rebuild
// that re-imports it (docs/audit/2026-10-21-combination-products-spec.md).

const byNumber = (a, b) => a - b;
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The ingredient set as stored in products.ingredient_key: sorted ids joined with '+'. */
export function ingredientKey(drugIds) {
  return [...new Set(drugIds.map(Number))].sort(byNumber).join('+');
}

/**
 * RxNorm's branded drugs under one brand, grouped into products: one entry per distinct
 * ingredient set, listing the branded drugs that have it. A brand family (one name, two
 * formulations) is therefore two products; RxNorm decides, the brand string does not.
 *
 * An ingredient is { in, pin, name }: the ingredient concept, the precise ingredient it
 * was formulated as (or null), and the ingredient's name. Sets compare on both ids, so a
 * precise identity is never discarded here; two salts that map to one DDInter drug merge
 * later, when syncProducts compares products by drug ids.
 *
 * @param {{rxcui: string, ingredients: {in: string, pin: string|null, name: string}[]}[]} sbds
 */
export function productSets(sbds) {
  const sets = new Map(); // set key -> { sbds, ingredients }
  for (const { rxcui, ingredients } of sbds) {
    const sorted = [...ingredients].sort((a, b) => Number(a.in) - Number(b.in) || byCodePoint(a.pin ?? '', b.pin ?? ''));
    const key = sorted.map((i) => `${i.in}/${i.pin ?? ''}`).join('+');
    if (!sets.has(key)) sets.set(key, { sbds: [], ingredients: sorted });
    sets.get(key).sbds.push(rxcui);
  }
  return [...sets]
    .sort(([a], [b]) => byCodePoint(a, b))
    .map(([, s]) => ({ sbds: [...s.sbds].sort(byCodePoint), ingredients: s.ingredients }));
}

/**
 * Splits candidates into products every ingredient of which is a DDInter drug, and the
 * ingredients that are not.
 *
 * A product with any missing ingredient is held back whole. Storing it with only the
 * ingredients DDInter knows would make a check of it look complete when it is not, which
 * is the failure this design exists to prevent (spec §5.1).
 *
 * @param {{brand: string, ingredients: string[]}[]} candidates
 * @param {Map<string, number>} drugFor ingredient -> DDInter drug_id
 */
/**
 * Which DDInter drug an RxNorm ingredient is, among the drugs enriched as it or a form of
 * it ({ id, name, rxcui }[]; db/import-rxnorm-products.js). Returns a drug id, or null.
 *
 * A plain drug before any bracketed variant: an ingredient names no route, and enrichment
 * cached some variants as the bare ingredient ("Dexamethasone (nasal)" is concept 3264,
 * plain Dexamethasone a salt form), so trusting the concept sent Decadron to the nasal
 * variant and its Major interactions went unreported. Among plain drugs, the one enriched
 * as exactly this concept, then the lowest id. With no plain drug, a lone variant is the
 * drug; several are not guessed (insulin aspart is "(aspart)" and "(aspart protamine)",
 * and the ingredient does not say which), so the product is held back and listed.
 */
export function chooseDrug(candidates, exact) {
  const plain = candidates.filter((d) => !d.name.includes('('));
  if (!plain.length) return candidates.length === 1 ? candidates[0].id : null;
  return [...plain].sort((a, b) => (b.rxcui === exact) - (a.rxcui === exact) || a.id - b.id)[0].id;
}

/**
 * chooseDrug's rule for a register, whose ingredients carry no RxNorm concept: the first
 * plain drug in the order given (ingredientMatches' order), else a lone variant, else null.
 * Several variants are never guessed between.
 *
 * @param {{id: number, name: string}[]} candidates
 */
export function pickDrug(candidates) {
  const plain = candidates.find((d) => !d.name.includes('('));
  if (plain) return plain.id;
  return candidates.length === 1 ? candidates[0].id : null;
}

/**
 * Every DDInter drug each lowercased register ingredient names, on a drug's own three
 * names, never a brand.
 *
 * An ingredient string is a generic name, so matching it against brand names is wrong on
 * its own terms, and because the importers WRITE brands, as products, including them would
 * make an import feed itself: each run would resolve ingredients against brands the
 * previous run stored. Three columns, and the import is deterministic.
 *
 * An ingredient can match more than one drug: a route variant shares its parent's generic
 * ("Miconazole (topical)"). Each list is in one order, by rule rather than by whichever row
 * the join returned last, so a rebuild reproduces it: the drug of exactly that name, then
 * an alias match, then the lowest id. A name with no match is absent from the map.
 *
 * @returns {Promise<Map<string, {id: number, name: string}[]>>}
 */
export async function ingredientMatches(db, names) {
  const { rows } = await db.query(
    `SELECT q.name AS ingredient, d.drug_id, d.drug_name, ${FILE_NAMED_SQL} AS file_named
       FROM unnest($1::text[]) AS q(name)
       JOIN medguard.drugs d
         ON lower(d.drug_name)    = q.name
         OR lower(d.generic_name) = q.name
         OR EXISTS (SELECT 1 FROM unnest(d.alt_names) a WHERE lower(a) = q.name)
      ORDER BY q.name,
               (lower(d.drug_name) = q.name) DESC,
               EXISTS (SELECT 1 FROM unnest(d.alt_names) a WHERE lower(a) = q.name) DESC,
               d.drug_id`,
    [names]
  );
  const matches = new Map();
  for (const r of rows) {
    if (!matches.has(r.ingredient)) matches.set(r.ingredient, []);
    matches.get(r.ingredient).push({ id: r.drug_id, name: r.drug_name, fileNamed: r.file_named });
  }
  for (const [k, list] of matches) matches.set(k, preferFileNamed(list));
  return matches;
}

// Whether DDInter's bulk files name the drug `d`: every drug they list is in one of their rows.
export const FILE_NAMED_SQL = `(EXISTS (SELECT 1 FROM medguard.interactions i WHERE i.drug_id_1 = d.drug_id AND i.source = 'file')
  OR EXISTS (SELECT 1 FROM medguard.interactions i WHERE i.drug_id_2 = d.drug_id AND i.source = 'file'))`;

/**
 * Candidates for one ingredient, without the drugs only DDInter's website added when the
 * files name another candidate. The site added a plain "Dinoprostone" with 2 rows beside
 * the files' "Dinoprostone (topical)", which holds the Major rows with oxytocin; a plain
 * drug before any variant would have moved Propess onto it and lost them. Candidates that
 * are all one kind are returned unchanged.
 *
 * @param {{fileNamed: boolean}[]} candidates
 */
export function preferFileNamed(candidates) {
  const named = candidates.filter((d) => d.fileNamed);
  return named.length && named.length < candidates.length ? named : candidates;
}

/**
 * The one route every presentation states, or null: none recorded, any unknown, or several.
 *
 * @param {{route: string|null}[]|undefined} presentations
 */
export function productRoute(presentations) {
  const routes = new Set((presentations ?? []).map((p) => p.route));
  return routes.size === 1 && !routes.has(null) ? [...routes][0] : null;
}

/**
 * Route-aware matching: the candidate named for `route` ("Hydrocortisone (topical)" for a
 * cream, "Timolol (ophthalmic)" for eye drops), when exactly one is. DDInter grades a route
 * variant on its own, so a cream mapped to plain hydrocortisone would carry the systemic
 * drug's interactions. Null when the route names no candidate, and the usual rule applies.
 *
 * @param {{id: number, name: string}[]|undefined} candidates
 * @param {string|null} route
 */
export function routeVariant(candidates, route) {
  if (!route) return null;
  const named = (candidates ?? []).filter((d) => d.name.toLowerCase().endsWith(`(${route})`));
  return named.length === 1 ? named[0].id : null;
}

// The routes DDInter names variants for, in the words presentations use.
const VARIANT_ROUTES = ['topical', 'ophthalmic', 'nasal', 'otic'];

/**
 * Each ingredient's candidates with their own route variants added ("Calcipotriol" brings
 * "Calcipotriol (topical)"), for routeVariant only. A variant can be enriched under another
 * name (calcipotriene), so the register's "calcipotriol" finds only the plain drug.
 *
 * @param {Map<string, {id: number, name: string}[]>} matches
 * @param {{id: number, name: string}[]} drugs every drug
 */
export function withRouteVariants(matches, drugs) {
  const byName = new Map(drugs.map((d) => [d.name.toLowerCase(), d]));
  const out = new Map();
  for (const [key, list] of matches) {
    const ids = new Set(list.map((d) => d.id));
    const added = list.flatMap((d) => VARIANT_ROUTES.map((r) => byName.get(`${d.name.toLowerCase()} (${r})`)))
      .filter((v) => v && !ids.has(v.id) && ids.add(v.id));
    out.set(key, [...list, ...added]);
  }
  return out;
}

/**
 * `matches` (ingredient -> its candidate drugs, as ingredientMatches gives them) lets a
 * product whose presentations all state one route reach that route's variant (routeVariant);
 * without it, every ingredient is drugFor's.
 */
export function partitionProducts(candidates, drugFor, matches = new Map()) {
  const complete = [];
  const heldBack = [];
  const missing = new Map(); // ingredient -> Set<brand>
  for (const { brand, ingredients, presentations, registrations } of candidates) {
    const route = productRoute(presentations);
    const idOf = (i) => routeVariant(matches.get(i), route) ?? drugFor.get(i);
    const absent = ingredients.filter((i) => idOf(i) === undefined);
    if (absent.length) {
      for (const i of absent) {
        if (!missing.has(i)) missing.set(i, new Set());
        missing.get(i).add(brand);
      }
      const presentDrugIds = [...new Set(ingredients.filter((i) => idOf(i) !== undefined).map(idOf))].sort(byNumber);
      heldBack.push({ brand, ingredients, presentDrugIds, missingKeys: absent });
      continue;
    }
    const ids = ingredients.map(idOf);
    const drugIds = [...new Set(ids)].sort(byNumber);
    // A presentation's strengths follow `ingredients`, so each goes to the drug its ingredient
    // reached; two parts that reached one drug cannot be told apart, and leave them null.
    const byDrug = (s) => (s?.length === ids.length && drugIds.length === ids.length
      ? s.map((strength, n) => ({ drugId: ids[n], strength })) : null);
    complete.push({
      brand,
      drugIds,
      ...(presentations && { presentations: presentations.map((p) => ({ ...p, strengths: byDrug(p.strengths) })) }),
      ...(registrations && { registrations }),
    });
  }
  return {
    complete,
    heldBack,
    missing: [...missing]
      .sort(([a], [b]) => byCodePoint(a, b))
      .map(([ingredient, brands]) => ({ ingredient, brands: [...brands].sort(byCodePoint) })),
  };
}

/**
 * Makes one source's products in one country exactly `products`, inside the caller's
 * transaction.
 *
 * Upserts by identity (country, source, brand ignoring case, ingredient set), so an
 * unchanged product keeps its id. Products of this source that are no longer listed are
 * deleted, except any a patient's shelf still references. Those are RETIRED
 * (products.retired_at), never cascaded away, because a shelf row is health data: the
 * shelf keeps them, but nothing else finds them, so a saved product cannot keep reference
 * data live for everyone. A retired product the source lists again is restored.
 *
 * It reads and writes only rows of its own (countryCode, source). One import can therefore
 * never relabel or remove another's, which is what the old brand-loss guard had to enforce
 * by hand.
 */
export async function syncProducts(client, { countryCode, source, products }) {
  const wanted = new Map(); // lower(brand) + key -> { brand, key }
  for (const p of products) {
    const key = ingredientKey(p.drugIds);
    const id = `${p.brand.toLowerCase()}\u0000${key}`;
    if (!wanted.has(id)) wanted.set(id, { brand: p.brand, key });
  }
  const brands = [...wanted.values()].map((w) => w.brand);
  const keys = [...wanted.values()].map((w) => w.key);

  const { rows: [{ shelf }] } = await client.query(
    `SELECT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema = 'medguard' AND table_name = 'patient_medications'
                       AND column_name = 'product_id') AS shelf`
  );
  const stale = `p.country_code = $1 AND p.source = $2
     AND NOT EXISTS (SELECT 1 FROM unnest($3::text[], $4::text[]) AS v(brand, key)
                      WHERE lower(v.brand) = lower(p.brand) AND v.key = p.ingredient_key)`;
  const { rows: [{ n: staleCount }] } = await client.query(
    `SELECT count(*)::int AS n FROM medguard.products p WHERE ${stale}`,
    [countryCode, source, brands, keys]
  );
  const removed = await client.query(
    `DELETE FROM medguard.products p
      WHERE ${stale}
        ${shelf ? 'AND NOT EXISTS (SELECT 1 FROM medguard.patient_medications pm WHERE pm.product_id = p.product_id)' : ''}`,
    [countryCode, source, brands, keys]
  );
  // What is left of the stale set is on someone's shelf: retire it.
  await client.query(
    `UPDATE medguard.products p SET retired_at = now() WHERE ${stale} AND p.retired_at IS NULL`,
    [countryCode, source, brands, keys]
  );
  await client.query(
    `UPDATE medguard.products p SET retired_at = NULL
      WHERE p.country_code = $1 AND p.source = $2 AND p.retired_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM unnest($3::text[], $4::text[]) AS v(brand, key)
                     WHERE lower(v.brand) = lower(p.brand) AND v.key = p.ingredient_key)`,
    [countryCode, source, brands, keys]
  );

  const inserted = await client.query(
    `INSERT INTO medguard.products (brand, country_code, source, ingredient_key)
     SELECT v.brand, $1, $2, v.key FROM unnest($3::text[], $4::text[]) AS v(brand, key)
     ON CONFLICT DO NOTHING
     RETURNING product_id, ingredient_key`,
    [countryCode, source, brands, keys]
  );
  if (inserted.rows.length) {
    await client.query(
      `INSERT INTO medguard.product_ingredients (product_id, drug_id)
       SELECT r.product_id, unnest(string_to_array(r.key, '+'))::int
         FROM unnest($1::int[], $2::text[]) AS r(product_id, key)`,
      [inserted.rows.map((r) => r.product_id), inserted.rows.map((r) => r.ingredient_key)]
    );
  }

  return {
    inserted: inserted.rowCount,
    unchanged: wanted.size - inserted.rowCount,
    removed: removed.rowCount,
    keptForShelves: staleCount - removed.rowCount,
  };
}

/**
 * Makes the presentations of one source's live products in one country exactly those its
 * `products` carry ({ brand, drugIds, presentations: { label, dosageForm, route, strengths }[] }),
 * inside the caller's transaction, after syncProducts. Several candidates of one product
 * pool their presentations; one label is kept once, the first in label order, with its
 * strengths ([{ drugId, strength }] or null). A retired product keeps the rows it had.
 */
export async function syncPresentations(client, { countryCode, source, products }) {
  const rows = new Map(); // lower(brand) + key + label -> row
  for (const p of products) {
    const key = ingredientKey(p.drugIds);
    for (const pr of p.presentations ?? []) {
      if (!pr.label) continue;
      const id = `${p.brand.toLowerCase()}\u0000${key}\u0000${pr.label}`;
      if (!rows.has(id)) rows.set(id, { brand: p.brand, key, ...pr });
    }
  }
  const list = [...rows.values()].sort((a, b) => byCodePoint(a.label, b.label));
  await client.query(
    `DELETE FROM medguard.product_presentations pp USING medguard.products p
      WHERE pp.product_id = p.product_id AND p.country_code = $1 AND p.source = $2
        AND p.retired_at IS NULL`,
    [countryCode, source]
  );
  const inserted = await client.query(
    `INSERT INTO medguard.product_presentations (product_id, label, dosage_form, route, strengths)
     SELECT p.product_id, v.label, v.form, v.route, v.strengths::jsonb
       FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[])
              WITH ORDINALITY AS v(brand, key, label, form, route, strengths, n)
       JOIN medguard.products p
         ON p.country_code = $1 AND p.source = $2 AND p.retired_at IS NULL
        AND lower(p.brand) = lower(v.brand) AND p.ingredient_key = v.key
      ORDER BY v.n
     ON CONFLICT DO NOTHING`,
    [countryCode, source, list.map((r) => r.brand), list.map((r) => r.key), list.map((r) => r.label),
      list.map((r) => r.dosageForm), list.map((r) => r.route),
      list.map((r) => (r.strengths ? JSON.stringify(r.strengths) : null))]
  );
  return { stored: inserted.rowCount };
}

const REGISTRATION_FIELDS = ['ref', 'kind', 'presentation', 'holder', 'manufacturer', 'manufacturerCountry', 'importer',
  'distributor', 'trader', 'packaging', 'issued', 'expires', 'application', 'leaflets', 'asOf'];

/**
 * Makes the registrations of one source's live products in one country exactly those its
 * `products` carry (`registrations`: { ref, kind, holder?, manufacturer?, … }[]), inside the
 * caller's transaction, after syncProducts, as syncPresentations does: candidates of one
 * product pool theirs, one ref is kept once (the first), and a retired product keeps its rows.
 */
export async function syncRegistrations(client, { countryCode, source, products }) {
  const rows = new Map(); // lower(brand) + key + ref -> row
  for (const p of products) {
    const key = ingredientKey(p.drugIds);
    for (const r of p.registrations ?? []) {
      if (!r.ref) continue;
      const id = `${p.brand.toLowerCase()}\u0000${key}\u0000${r.ref}`;
      if (!rows.has(id)) rows.set(id, { brand: p.brand, key, ...r });
    }
  }
  const list = [...rows.values()].sort((a, b) => byCodePoint(a.ref, b.ref));
  await client.query(
    `DELETE FROM medguard.product_registrations r USING medguard.products p
      WHERE r.product_id = p.product_id AND p.country_code = $1 AND p.source = $2
        AND p.retired_at IS NULL`,
    [countryCode, source]
  );
  const col = (f) => list.map((r) => (f === 'leaflets' ? (r.leaflets ? JSON.stringify(r.leaflets) : null) : r[f] ?? null));
  const inserted = await client.query(
    `INSERT INTO medguard.product_registrations (product_id, ref, kind, presentation, holder, manufacturer,
       manufacturer_country, importer, distributor, trader, packaging, issued, expires, application, leaflets, as_of)
     SELECT p.product_id, v.ref, v.kind, v.presentation, v.holder, v.manufacturer, v.mcountry, v.importer, v.distributor,
            v.trader, v.packaging, v.issued::date, v.expires::date, v.application, v.leaflets::jsonb, v.as_of::date
       FROM unnest($3::text[], $4::text[], $5::text[], $6::text[], $7::text[], $8::text[], $9::text[],
                   $10::text[], $11::text[], $12::text[], $13::text[], $14::text[], $15::text[], $16::text[], $17::text[],
                   $18::text[], $19::text[])
              AS v(brand, key, ref, kind, presentation, holder, manufacturer, mcountry, importer, distributor, trader,
                   packaging, issued, expires, application, leaflets, as_of)
       JOIN medguard.products p
         ON p.country_code = $1 AND p.source = $2 AND p.retired_at IS NULL
        AND lower(p.brand) = lower(v.brand) AND p.ingredient_key = v.key
     ON CONFLICT DO NOTHING`,
    [countryCode, source, list.map((r) => r.brand), list.map((r) => r.key), ...REGISTRATION_FIELDS.map(col)]
  );
  return { rows: inserted.rowCount };
}
