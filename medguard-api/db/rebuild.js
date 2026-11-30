#!/usr/bin/env node
// The whole database from committed inputs; each step reads what the one before wrote. npm run
// db:rebuild
// Needs the database, the medguard_app login and DB_ADMIN_*. Keeps accounts: drugs insert ON
// CONFLICT DO NOTHING.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const steps = [
  'schema.js',
  'import-ddinter.js',
  'seed-aliases.js',
  'enrich-rxnorm.js',
  'import-rxnorm-products.js',
  'import-openfda.js',
  'import-hsa.js',
  'import-phfda.js',
  'import-pndf.js',
  'pipeline-stats.js',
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
