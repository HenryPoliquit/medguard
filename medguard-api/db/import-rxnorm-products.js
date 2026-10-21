#!/usr/bin/env node
// US products from RxNorm's own product records: db/data/rxnorm-products.json, written by
// db/rxnorm-products.js. Offline, idempotent, and part of db:rebuild.
//
// Each RxNorm ingredient becomes a DDInter drug through the committed enrichment cache:
//   1. the precise ingredient, when a drug was enriched as exactly that concept (Locoid's
//      hydrocortisone butyrate is the DDInter drug of that name);
//   2. otherwise the ingredient, through the ingredient each cached concept belongs to
//      (db/data/rxnorm-ingredient-of.json). Clavulanic acid was enriched as "clavulanic
//      acid", whose ingredient is the clavulanate Augmentin names. A drug enriched as the
//      ingredient itself is preferred over one enriched as a form of it.
// Ties go to the drug whose name has no route bracket ("Acyclovir", not "Acyclovir
// (topical)"), then the lowest id. A product with any ingredient that maps to no drug is
// held back whole, and the ingredient listed
// (docs/audit/2026-10-21-combination-products-spec.md §5.1).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { partitionProducts, syncProducts } from './products.js';
import { writeMissingIngredients } from './missing-ingredients.js';

const { Pool } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '..', '.env'));
const read = (file) => JSON.parse(fs.readFileSync(path.join(here, 'data', file), 'utf8'));

const routed = (name) => name.includes('(');
const pick = (drugs, exact) => [...drugs].sort((a, b) =>
  (b.rxcui === exact) - (a.rxcui === exact) || routed(a.name) - routed(b.name) || a.id - b.id)[0];

// The key an ingredient is matched and listed under: its name, plus the precise form when
// RxNorm records one, so two forms of one ingredient never share a key.
const keyOf = (i) => (i.pin ? `${i.name} (precise form ${i.pin})` : i.name);

async function main() {
  const brands = read('rxnorm-products.json');
  const cache = read('rxnorm-cache.json');
  const ingredientOf = read('rxnorm-ingredient-of.json');
  const pool = new Pool(adminPoolConfig());
  const client = await pool.connect();
  try {
    const { rows } = await client.query('SELECT drug_id AS id, drug_name AS name FROM medguard.drugs');
    const idOf = new Map(rows.map((d) => [d.name, d.id]));
    const byConcept = new Map(); // cached rxcui -> drugs enriched as exactly that concept
    const byIngredient = new Map(); // ingredient rxcui -> drugs enriched as it or a form of it
    const add = (map, k, v) => (map.has(k) ? map.get(k).push(v) : map.set(k, [v]));
    for (const [name, e] of Object.entries(cache)) {
      const id = idOf.get(name);
      if (!id || !e.rxcui) continue;
      const drug = { id, name, rxcui: e.rxcui };
      add(byConcept, e.rxcui, drug);
      const ingredient = e.ingredient_rxcui ?? ingredientOf[e.rxcui];
      if (ingredient) add(byIngredient, ingredient, drug);
    }
    const drugOf = (i) => {
      if (i.pin && byConcept.has(i.pin)) return pick(byConcept.get(i.pin), i.pin).id;
      if (byIngredient.has(i.in)) return pick(byIngredient.get(i.in), i.in).id;
      return null;
    };

    const drugFor = new Map();
    const candidates = [];
    for (const [brand, sets] of Object.entries(brands)) {
      for (const set of sets) {
        for (const i of set.ingredients) {
          const k = keyOf(i);
          if (!drugFor.has(k)) {
            const id = drugOf(i);
            if (id) drugFor.set(k, id);
          }
        }
        candidates.push({ brand, ingredients: set.ingredients.map(keyOf) });
      }
    }
    const { complete, missing } = partitionProducts(candidates, drugFor);

    await client.query('BEGIN');
    const r = await syncProducts(client, { countryCode: 'US', source: 'rxnorm', products: complete });
    await client.query('COMMIT');
    writeMissingIngredients('rxnorm', missing);

    const combos = complete.filter((p) => p.drugIds.length > 1).length;
    console.log(`US products: ${r.inserted + r.unchanged} from ${complete.length} complete set(s), `
      + `${combos} of them combinations. Inserted ${r.inserted}, unchanged ${r.unchanged}, `
      + `removed ${r.removed}, kept for shelves ${r.keptForShelves}.`);
    console.log(`  held back: ${candidates.length - complete.length} set(s) with an ingredient DDInter lacks; `
      + `${missing.length} ingredient(s) listed in ingredients-not-in-ddinter.json.`);
    // Transitional, until the old pair is retired: brands that resolve today only through
    // the per-ingredient lists and now have no complete product (spec §5.1, intended).
    const { rows: [{ old }] } = await client.query("SELECT to_regclass('medguard.drug_brands') IS NOT NULL AS old");
    if (old) {
      const { rows: [{ n }] } = await client.query(
        `SELECT count(DISTINCT lower(b.brand))::int AS n FROM medguard.drug_brands b
          WHERE b.country_code = 'US'
            AND NOT EXISTS (SELECT 1 FROM medguard.products p
                             WHERE p.country_code = 'US' AND p.source = 'rxnorm'
                               AND lower(p.brand) = lower(b.brand))`
      );
      console.log(`  ${n} US brand(s) found today through drugs.brand_names have no complete product: `
        + 'partial combinations, or brands with no branded drug in RxNorm.');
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
