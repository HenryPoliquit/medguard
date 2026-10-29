#!/usr/bin/env node
// US products from RxNorm's own product records: db/data/rxnorm-products.json, written by
// db/rxnorm-products.js. Offline, idempotent, and part of db:rebuild.
//
// Each RxNorm ingredient becomes a DDInter drug through the committed enrichment cache:
//   1. the precise ingredient, when a drug was enriched as exactly that concept (Locoid's
//      hydrocortisone butyrate is the DDInter drug of that name);
//   2. otherwise the ingredient, through the ingredient each cached concept belongs to
//      (db/data/rxnorm-ingredient-of.json). Clavulanic acid was enriched as "clavulanic
//      acid", whose ingredient is the clavulanate Augmentin names.
// Among the drugs found, chooseDrug() (db/products.js) takes a plain drug before any
// bracketed variant ("Dexamethasone", never "Dexamethasone (nasal)"), and holds an
// ingredient back when DDInter has it only as several variants. A product with any
// ingredient that maps to no drug is held back whole, and the ingredient listed
// (docs/audit/2026-10-21-combination-products-spec.md §5.1).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { chooseDrug, partitionProducts, preferFileNamed, syncProducts, syncPresentations, syncRegistrations, withRouteVariants, FILE_NAMED_SQL } from './products.js';
import { presentationOf } from './dosage-form.js';
import { rxnormStrengths } from './strength.js';
import { writeMissingIngredients } from './missing-ingredients.js';
import { classifyMissing, readReviewedAbsent, syncHeldBack } from './held-back.js';

const { Pool } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '..', '.env'));
const read = (file) => JSON.parse(fs.readFileSync(path.join(here, 'data', file), 'utf8'));

// The key an ingredient is matched and listed under: its name, plus the precise form when
// RxNorm records one, so two forms of one ingredient never share a key.
const keyOf = (i) => (i.pin ? `${i.name} (precise form ${i.pin})` : i.name);

// Two RxNorm precise forms of one substance, where products name one and enrichment cached the
// other. Without this, the product's form misses the cache and falls back to the ingredient,
// which lands on the plain drug: US Enhertu became Trastuzumab, a different medicine.
const SAME_PRECISE_FORM = {
  2267574: '2267582', // fam-trastuzumab deruxtecan-nxki (FDA's suffixed name) -> trastuzumab deruxtecan
};

async function main() {
  const brands = read('rxnorm-products.json');
  const cache = read('rxnorm-cache.json');
  const ingredientOf = read('rxnorm-ingredient-of.json');
  // Each branded drug's name (db/rxnorm-presentations.js), its "[Brand]" removed.
  const names = read('rxnorm-presentations.json');
  const presentationsOf = (sbds, ingredients) => sbds.map((c) => {
    if (!names[c]) throw new Error(`rxnorm-presentations.json has no name for ${c}; run npm run db:rxnorm-presentations`);
    const name = names[c].replace(/\s*\[[^\]]*\]\s*$/, '');
    return { ...presentationOf(name), strengths: rxnormStrengths(name, ingredients.map((i) => i.name)) };
  });
  const pool = new Pool(adminPoolConfig());
  const client = await pool.connect();
  try {
    const { rows } = await client.query(`SELECT d.drug_id AS id, d.drug_name AS name, ${FILE_NAMED_SQL} AS file_named FROM medguard.drugs d`);
    const idOf = new Map(rows.map((d) => [d.name, d.id]));
    const fileNamed = new Set(rows.filter((d) => d.file_named).map((d) => d.id));
    const byConcept = new Map(); // cached rxcui -> drugs enriched as exactly that concept
    const byIngredient = new Map(); // ingredient rxcui -> drugs enriched as it or a form of it
    const add = (map, k, v) => (map.has(k) ? map.get(k).push(v) : map.set(k, [v]));
    for (const [name, e] of Object.entries(cache)) {
      const id = idOf.get(name);
      if (!id || !e.rxcui) continue;
      const drug = { id, name, rxcui: e.rxcui, fileNamed: fileNamed.has(id) };
      add(byConcept, e.rxcui, drug);
      // An ingredient-type concept is its own ingredient. rxnorm-ingredient-of.json predates
      // the drugs DDInter's website added, so without this Tazobactam was unreachable.
      const ingredient = e.ingredient_rxcui ?? ingredientOf[e.rxcui] ?? (e.tty === 'IN' ? e.rxcui : undefined);
      if (ingredient) add(byIngredient, ingredient, drug);
    }
    // A precise ingredient found but undecided is not retried as its parent: a liposomal
    // product must never become the plain drug.
    const variants = new Map(); // ingredient key -> the variants it could not choose between
    const matches = new Map(); // ingredient key -> its candidate drugs, for route-aware matching
    const drugOf = (i, k) => {
      const pin = SAME_PRECISE_FORM[i.pin] ?? i.pin;
      const found = pin && byConcept.has(pin) ? [byConcept.get(pin), pin] : [byIngredient.get(i.in), i.in];
      if (!found[0]) return null;
      const candidates = preferFileNamed(found[0]);
      matches.set(k, candidates);
      const id = chooseDrug(candidates, found[1]);
      if (id === null) variants.set(k, candidates.map((d) => d.name).sort());
      return id;
    };

    const drugFor = new Map();
    const candidates = [];
    for (const [brand, sets] of Object.entries(brands)) {
      for (const set of sets) {
        for (const i of set.ingredients) {
          const k = keyOf(i);
          if (!drugFor.has(k)) {
            const id = drugOf(i, k);
            if (id) drugFor.set(k, id);
          }
        }
        candidates.push({ brand, ingredients: set.ingredients.map(keyOf), presentations: presentationsOf(set.sbds, set.ingredients),
          registrations: set.sbds.map((ref) => ({ ref, kind: 'rxnorm' })) });
      }
    }
    const partition = partitionProducts(candidates, drugFor, withRouteVariants(matches, rows));
    const { complete } = partition;
    // Held back with a truthful reason each (db/held-back.js), stored for the API to serve.
    const reviewedAbsent = readReviewedAbsent();
    const heldBack = partition.heldBack.map((h) => ({
      brand: h.brand,
      presentDrugIds: h.presentDrugIds,
      missing: h.missingKeys.map((k) => classifyMissing(k, { reviewedAbsent, variants: variants })),
    }));
    // Listed with the reason, so an ingredient DDInter does hold is not read as one it lacks.
    const missing = partition.missing.map((m) => (variants.has(m.ingredient)
      ? { ...m, ingredient: `${m.ingredient}, held back: DDInter holds it only as route or form variants (${variants.get(m.ingredient).join('; ')}), and the ingredient does not say which` }
      : m));

    await client.query('BEGIN');
    const r = await syncProducts(client, { countryCode: 'US', source: 'rxnorm', products: complete });
    const { stored } = await syncPresentations(client, { countryCode: 'US', source: 'rxnorm', products: complete });
    const registrations = (await syncRegistrations(client, { countryCode: 'US', source: 'rxnorm', products: complete })).rows;
    const held = await syncHeldBack(client, { countryCode: 'US', source: 'rxnorm', heldBack });
    await client.query('COMMIT');
    writeMissingIngredients('rxnorm', missing);

    const combos = complete.filter((p) => p.drugIds.length > 1).length;
    console.log(`US products: ${r.inserted + r.unchanged} from ${complete.length} complete set(s), `
      + `${combos} of them combinations. Inserted ${r.inserted}, unchanged ${r.unchanged}, `
      + `removed ${r.removed}, kept for shelves ${r.keptForShelves}; presentations ${stored}; registrations ${registrations}; held back ${held.stored}.`);
    console.log(`  held back: ${candidates.length - complete.length} set(s) with an ingredient DDInter lacks, `
      + `or holds only as variants; ${missing.length} ingredient(s) listed in ingredients-not-in-ddinter.json.`);
    if (variants.size) {
      console.log(`  only as variants (${variants.size}), not guessed: `
        + `${[...variants].map(([k, names]) => `${k} (${names.join('; ')})`).join(', ')}`);
    }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`US product import failed: ${err.message}`);
  process.exit(1);
});
