#!/usr/bin/env node
// Philippine brands and supply classes, from the Food and Drug Administration's register.
//
// Source:  FDA Verification Portal (https://verification.fda.gov.ph), drug (cdrr) results of
//          its search feed, harvested by db/phfda-harvest.js into db/data/phfda-products.json.
// Basis:   no copyright subsists in a work of the Government of the Philippines (RA 8293
//          §176.1); prior approval is needed only to exploit one for profit, and MedGuard is
//          non-commercial. Attributed on the SPA About page, which links the portal.
//
// OFFLINE: it reads only the committed file, never the portal, so db:rebuild reproduces the
// same products from one harvest. Expiry is judged against the file's harvest date.
//
// Each registration becomes a product of the Philippines (db/products.js syncProducts),
// combinations included; one with an ingredient DDInter lacks is held back whole and listed
// in ingredients-not-in-ddinter.json. Supply classes come from single-ingredient
// registrations only (db/phfda-normalise.js says why).
//
// Usage:
//   node db/import-phfda.js              store products and supply classes (npm run db:phfda)
//   node db/import-phfda.js --dry-run    report what would be stored, write nothing
//   node db/import-phfda.js --dry-run --suggest
//                                        also ask RxNorm about every unmatched key: its exact
//                                        concept, spelling suggestions, and the DDInter drug
//                                        each would land on. The only path that touches the
//                                        network; it writes nothing and never runs in db:rebuild.
//
// Requires: DB_* and DB_ADMIN_* in .env.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import {
  PHFDA_FILE, productCandidates, supplyStatuses, saltStems, staleCorrections, confirmPairings, pairingKey,
} from './phfda-normalise.js';
import { ingredientMatches, partitionProducts, pickDrug, syncProducts, syncPresentations, syncRegistrations, withRouteVariants } from './products.js';
import { writeMissingIngredients } from './missing-ingredients.js';
import { classifyMissing, readReviewedAbsent, syncHeldBack } from './held-back.js';

const { Pool } = pg;
const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '..', '.env'));

const FILE = path.join(here, 'data', PHFDA_FILE);
const SUGGEST = process.argv.includes('--suggest');
const DRY_RUN = process.argv.includes('--dry-run') || SUGGEST;

// Candidates for CORRECTIONS (db/phfda-normalise.js), never applied here: each one is
// checked against RxNorm and WHO's ATC index by hand before it goes in.
async function suggest(pool, keys) {
  const { get, each } = await import('./rxnav.js');
  const q = encodeURIComponent;
  const lands = async (name) => {
    const list = (await ingredientMatches(pool, [name.toLowerCase()])).get(name.toLowerCase()) ?? [];
    const id = pickDrug(list);
    return id === null ? (list.length ? `variants only (${list.map((d) => d.name).join('; ')})` : 'no DDInter drug')
      : list.find((d) => d.id === id).name;
  };
  const lines = new Map();
  await each(keys, async (key) => {
    const ids = (await get(`/rxcui.json?name=${q(key)}&search=0`)).idGroup?.rxnormId ?? [];
    let exact = 'no exact concept';
    if (ids.length) {
      const props = (await get(`/rxcui/${ids[0]}/properties.json`)).properties;
      exact = `exact ${ids[0]} ${props?.name} [${props?.tty}] -> ${await lands(props?.name ?? key)}`;
    }
    const spelled = (await get(`/spellingsuggestions.json?name=${q(key)}`)).suggestionGroup?.suggestionList?.suggestion ?? [];
    const sugg = await Promise.all(spelled.slice(0, 3).map(async (s) => `${s} -> ${await lands(s)}`));
    lines.set(key, `  ${key}\n    ${exact}\n    suggestions: ${sugg.length ? sugg.join('; ') : 'none'}`);
  });
  console.log('\nSuggestions (decide each by hand; nothing is applied):');
  for (const key of keys) console.log(lines.get(key));
}

async function main() {
  const { harvested, rows } = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  console.log(`FDA register: ${rows.length} registrations, harvested ${harvested}`);

  const pool = new Pool(adminPoolConfig());
  try {
    const { rows: drugs } = await pool.query('SELECT drug_id, drug_name, generic_name, alt_names FROM medguard.drugs');
    // Every DDInter drug a name reaches, on a drug's own three names (the matcher's columns).
    const named = new Map();
    for (const d of drugs) {
      for (const n of [d.drug_name, d.generic_name, ...(d.alt_names ?? [])]) {
        if (!n) continue;
        const k = n.toLowerCase();
        if (!named.has(k)) named.set(k, new Set());
        named.get(k).add(d.drug_id);
      }
    }
    const opts = {
      isSaltStem: saltStems(drugs.map((d) => d.drug_name.toLowerCase())),
      drugsNamed: (n) => named.get(n) ?? new Set(),
    };
    const products = productCandidates(rows, harvested, opts);
    const { statuses, unknown } = supplyStatuses(rows, harvested, opts);

    // A brand that is a drug's own name is a generic, not a trade name: an INN is not a
    // brand, and storing it as one would make the drug's name resolve to a product.
    const brandHits = await ingredientMatches(pool, [...new Set(products.candidates.map((c) => c.brand.toLowerCase()))]);
    const candidates = products.candidates.filter((c) => !brandHits.has(c.brand.toLowerCase()));
    const brandIsDrug = products.candidates.length - candidates.length;

    // Every key, through the shared matcher: a plain drug before any variant, and several
    // variants never guessed between.
    const keys = [...new Set([...candidates.flatMap((c) => c.ingredients), ...statuses.keys()])];
    const matches = await ingredientMatches(pool, keys);
    const drugFor = new Map();
    const variants = new Map();
    for (const [key, list] of matches) {
      const id = pickDrug(list);
      if (id === null) variants.set(key, list.map((d) => d.name).sort());
      else drugFor.set(key, id);
    }

    const partition = partitionProducts(candidates, drugFor,
      withRouteVariants(matches, drugs.map((d) => ({ id: d.drug_id, name: d.drug_name }))));
    // A combination's positional pairing stands only where confirmed (confirmPairings): by a
    // Singapore or US product of the same ingredients, which db:rebuild imports first, or by
    // all-equal strengths. The rest show their label as written.
    const { rows: others } = await pool.query(
      `SELECT pp.strengths FROM medguard.product_presentations pp
         JOIN medguard.products p USING (product_id)
        WHERE p.source IN ('hsa', 'rxnorm') AND p.retired_at IS NULL
          AND pp.strengths IS NOT NULL AND jsonb_array_length(pp.strengths) > 1`);
    const confirmation = confirmPairings(partition.complete, new Set(others.map((o) => pairingKey(o.strengths))));
    const complete = confirmation.products;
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

    const { counts } = products;
    console.log(`  funnel: ${counts.rows} rows; skipped export only ${counts['export only']}, `
      + `veterinary ${counts.veterinary}, no expiry date ${counts['no expiry date']}, expired ${counts.expired}, `
      + `no brand ${counts['no brand']}, no usable ingredient ${counts['no usable ingredient']}, `
      + `brand is a drug name ${brandIsDrug}; candidates ${candidates.length} `
      + `(${counts.single} single and ${counts.combination} combination rows before the drug-name check)`);
    const combos = complete.filter((p) => p.drugIds.length > 1).length;
    console.log(`  products: ${complete.length} complete, ${combos} of them combinations; `
      + `${candidates.length - complete.length} held back with an ingredient DDInter lacks or holds only as variants.`);
    const c = confirmation.counts;
    console.log(`  combination strengths: ${c.confirmed} confirmed by Singapore or the US, ${c.equal} all equal, `
      + `${c.unconfirmed} unconfirmed and left as written (candidate presentations).`);

    const productsWith = new Map();
    for (const c of candidates) for (const k of c.ingredients) productsWith.set(k, (productsWith.get(k) ?? 0) + 1);
    const unmatched = [...productsWith].filter(([k]) => !drugFor.has(k)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    console.log(`  unmatched ingredient keys: ${unmatched.length}, by product count:`);
    for (const [k, n] of unmatched) console.log(`    ${String(n).padStart(4)}  ${k}${variants.has(k) ? `  (only as variants: ${variants.get(k).join('; ')})` : ''}`);
    console.log(`  unknown classification spellings: ${unknown.size ? [...unknown].map(([s, n]) => `${JSON.stringify(s)} ${n}`).join(', ') : 'none'}`);
    const stale = staleCorrections(rows, opts);
    console.log(`  stale corrections (no row needs them any more): ${stale.length ? stale.join(', ') : 'none'}`);

    // One row per DISTINCT class: an ingredient over the counter as a tablet and on
    // prescription as an infusion reads as "varies by preparation".
    const statusRows = new Map();
    for (const [key, set] of statuses) {
      const drugId = drugFor.get(key);
      if (!drugId) continue;
      for (const s of set) statusRows.set(`${drugId}:${s}`, [drugId, s]);
    }
    console.log(`  supply classes: ${statusRows.size} rows on ${new Set([...statusRows.values()].map((r) => r[0])).size} drugs.`);

    if (SUGGEST) await suggest(pool, unmatched.map(([k]) => k));
    if (DRY_RUN) {
      console.log('--dry-run: nothing written.');
      return;
    }

    const client = await pool.connect();
    let r;
    try {
      await client.query('BEGIN');
      r = await syncProducts(client, { countryCode: 'PH', source: 'phfda', products: complete });
      r.presentations = (await syncPresentations(client, { countryCode: 'PH', source: 'phfda', products: complete })).stored;
      r.registrations = (await syncRegistrations(client, { countryCode: 'PH', source: 'phfda', products: complete })).rows;
      r.heldBack = (await syncHeldBack(client, { countryCode: 'PH', source: 'phfda', heldBack })).stored;
      await client.query(`DELETE FROM medguard.drug_legal_status WHERE country_code = 'PH' AND source = 'phfda'`);
      const values = [...statusRows.values()];
      await client.query(
        `INSERT INTO medguard.drug_legal_status (drug_id, country_code, status, source)
         SELECT v.drug_id, 'PH', v.status, 'phfda'
           FROM unnest($1::int[], $2::text[]) AS v(drug_id, status)
         ON CONFLICT DO NOTHING`,
        [values.map((v) => v[0]), values.map((v) => v[1])]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    writeMissingIngredients('phfda', missing);
    console.log(`PH products: inserted ${r.inserted}, unchanged ${r.unchanged}, `
      + `removed ${r.removed}, kept for shelves ${r.keptForShelves}; presentations ${r.presentations}; registrations ${r.registrations}; held back ${r.heldBack}.`);

    const { rows: [tally] } = await pool.query(
      `SELECT count(DISTINCT p.product_id) AS products, count(DISTINCT lower(p.brand)) AS brands,
              count(DISTINCT pi.drug_id) AS drugs
         FROM medguard.products p
         JOIN medguard.product_ingredients pi ON pi.product_id = p.product_id
        WHERE p.country_code = 'PH' AND p.retired_at IS NULL`
    );
    console.log(`PH total: ${tally.products} products under ${tally.brands} brands, on ${tally.drugs} drugs.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`FDA import failed: ${err.message}`);
  process.exit(1);
});
