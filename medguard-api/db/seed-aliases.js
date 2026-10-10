#!/usr/bin/env node
// Seeds medguard.drugs.alt_names from db/data/inn-aliases.json.
//
// These are names a drug is widely known by that neither DDInter nor the RxNorm
// enrichment carries, almost all of them International Nonproprietary Names against
// United States adopted names. They are seeded rather than fetched because RxNav has
// no endpoint that returns them; the reasoning is in the JSON file's own comment.
//
// A key that does not match a drug is REPORTED, never skipped quietly. A silently
// ignored alias is indistinguishable from one that works, and this is the file that
// decides whether "Paracetamol" resolves at all.
//
// Usage:  node db/seed-aliases.js   (or npm run db:aliases)
// Idempotent: alt_names is replaced wholesale on each run.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const FILE = path.join(__dirname, 'data', 'inn-aliases.json');

async function run() {
  const raw = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  delete raw._comment;
  const entries = Object.entries(raw);

  const pool = new Pool(adminPoolConfig());
  const unmatched = [];
  let applied = 0;
  let aliases = 0;

  for (const [drugName, names] of entries) {
    const res = await pool.query(
      'UPDATE medguard.drugs SET alt_names = $2 WHERE drug_name = $1 RETURNING drug_id',
      [drugName, names]
    );
    if (res.rowCount) {
      applied += res.rowCount;
      aliases += names.length;
    } else {
      unmatched.push(drugName);
    }
  }

  await pool.end();

  console.log(`Aliases seeded: ${aliases} name(s) across ${applied} of ${entries.length} drugs.`);
  if (unmatched.length) {
    console.warn(`\n${unmatched.length} key(s) matched no drug and were NOT applied:`);
    for (const name of unmatched) console.warn(`  - ${name}`);
    console.warn('\nFix the key to the exact drug_name, or remove it.');
  }
}

run().catch((err) => {
  console.error('Alias seeding failed:', err.message);
  process.exit(1);
});
