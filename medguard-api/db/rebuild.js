#!/usr/bin/env node
// The whole database from committed inputs, in the one order that is safe.
//
// A fresh environment needs three things first: the database, the medguard_app login
// (db/grants.sql says how), and DB_ADMIN_* pointing at the login that owns the schema.
// Then: npm run db:rebuild
//
// The order is the point. db:enrich writes brand names straight into drugs.brand_names,
// and db:brands must record them in drug_brands BEFORE a country import rebuilds that
// column, or the US brands are silently deleted. That fired twice on Cloud SQL when the
// steps were run by hand.
//
// Safe on a database that already holds accounts: drugs are inserted ON CONFLICT DO
// NOTHING, so drug ids and saved medicines survive; only interactions are rebuilt.
// Network is needed only for enrichment cache misses (RxNav).
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const steps = [
  'schema.js',          // tables, then grants for the API login
  'import-ddinter.js',  // drugs and interactions
  'seed-aliases.js',    // INN/BAN names
  'enrich-rxnorm.js',   // generic names, US brands, ATC classes (cache first)
  'sync-brands.js',     // record enrich's brands in drug_brands before any country import
  'import-rxnorm-products.js', // US products from RxNorm's own records (committed file)
  'import-hsa.js',      // Singapore brands and legal status, from the cached CSV
  'import-pndf.js',     // Philippine formulary listings; after enrich, which it reads classes from
  'pipeline-stats.js',  // the funnel, to compare with docs/report/appendices/data-provenance.md
];

for (const step of steps) {
  console.log(`\n== ${step} ==`);
  const run = spawnSync(process.execPath, [path.join(here, step)], { stdio: 'inherit' });
  if (run.status !== 0) {
    console.error(`\n${step} failed (exit ${run.status}). Every step is idempotent: fix it and re-run.`);
    process.exit(run.status || 1);
  }
}
console.log('\nRebuild complete.');
