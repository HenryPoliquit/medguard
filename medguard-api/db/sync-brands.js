#!/usr/bin/env node
// Reconcile the brand columns. Three passes, in this order:
//
//   1. SEED  — record brands sitting in drugs.brand_names that drug_brands has not seen,
//              as US. db:enrich writes RxNorm brands straight into the array, and RxNorm
//              is the US National Library of Medicine's vocabulary.
//   2. CASE  — put every stored brand into the house casing. The HSA register is 88% ALL
//              CAPS and RxNorm is title case; rendering both on one page looks like a bug.
//   3. REBUILD — rewrite drugs.brand_names from drug_brands, so the pooled resolution
//              column carries every country's brands and a search finds "Panadol" as
//              readily as "Tylenol".
//
// The order matters and the rebuild refuses to run if the seed has not happened — see
// db/brand-columns.js. Idempotent throughout: a second run changes nothing.
//
// Uses the pg pool rather than psql because pass 2 is a JavaScript decision (Postgres
// initcap() would turn "YSP IBUPROFEN" into "Ysp Ibuprofen").
//
// Usage:  npm run db:brands   (reads DB_* from .env; shell env wins)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { SEED_US_BRANDS, REBUILD_BRAND_NAMES, REBUILD_ONLY } from './brand-columns.js';
import { titleCaseBrand } from './brand-case.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

// --prune: rebuild even though drugs.brand_names holds entries drug_brands has never
// seen, discarding them. The one legitimate case is a country that was just deleted and
// re-imported, where the leftovers are stale rows from an older import rather than data
// worth keeping. It also SKIPS the seed, because seeding would first record those stale
// entries as American — which is the mislabelling this whole guard exists to stop.
const PRUNE = process.argv.includes('--prune');

async function main() {
  const pool = new Pool(adminPoolConfig());
  try {
    if (PRUNE) {
      const { rows: [o] } = await pool.query(
        `SELECT count(*)::int AS n FROM (
           SELECT d.drug_id, btrim(b) AS brand
             FROM medguard.drugs d, unnest(d.brand_names) AS b
            WHERE NULLIF(btrim(b), '') IS NOT NULL) v
          WHERE NOT EXISTS (SELECT 1 FROM medguard.drug_brands db
                             WHERE db.drug_id = v.drug_id
                               AND lower(db.brand) = lower(v.brand))`
      );
      console.log(`--prune: discarding ${o.n} stale brand(s) from drugs.brand_names.`);
    }
    const seeded = PRUNE ? { rowCount: 0 } : await pool.query(SEED_US_BRANDS);
    console.log(`Seeded ${seeded.rowCount} unrecorded brand(s) as US.${PRUNE ? ' (skipped by --prune)' : ''}`);

    // Casing: read, decide in JS, write back only what actually differs.
    //
    // The unique index is on (drug_id, country_code, lower(brand)), so a casing change
    // can never collide with the row it is changing — but two rows differing only in case
    // cannot both exist either, so there is nothing to merge.
    const { rows } = await pool.query(
      'SELECT brand_id, brand FROM medguard.drug_brands ORDER BY brand_id'
    );
    const changes = rows
      .map((r) => [r.brand_id, titleCaseBrand(r.brand)])
      .filter(([, cased], i) => cased !== rows[i].brand);

    if (changes.length) {
      await pool.query(
        `UPDATE medguard.drug_brands b
            SET brand = v.brand
           FROM unnest($1::int[], $2::text[]) AS v(brand_id, brand)
          WHERE b.brand_id = v.brand_id`,
        [changes.map((c) => c[0]), changes.map((c) => c[1])]
      );
    }
    console.log(`Re-cased ${changes.length} of ${rows.length} brand(s).`);

    await pool.query(PRUNE ? REBUILD_ONLY : REBUILD_BRAND_NAMES);

    const { rows: tally } = await pool.query(
      `SELECT country_code, source, count(*)::int AS brands,
              count(DISTINCT drug_id)::int AS drugs
         FROM medguard.drug_brands
        GROUP BY country_code, source
        ORDER BY country_code, source`
    );
    console.log('--- brands by country ---');
    for (const t of tally) {
      console.log(`  ${t.country_code}  ${t.source.padEnd(8)} ${String(t.brands).padStart(6)} brands on ${t.drugs} drugs`);
    }
    console.log('Brand columns reconciled.');
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`Brand reconcile failed: ${err.message}`);
  process.exit(1);
});
