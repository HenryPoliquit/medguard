#!/usr/bin/env node
// alt_names from db/data/inn-aliases.json and pndf-aliases.json, then combination_names and
// ph_name.
// A key that matches no drug is reported; a combination ingredient that matches none or several
// fails the run. npm run db:aliases

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { drugNameMatches } from '../src/services/nameMatch.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const FILES = ['inn-aliases.json', 'pndf-aliases.json'];

// DDInter's own name first, so the result is the same before and after enrichment.
async function seedCombinationNames(client) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'combination-names.json'), 'utf8'));
  const excluded = Object.entries(raw._excluded ?? {});
  delete raw._comment;
  delete raw._excluded;
  const rows = [];
  const problems = [];
  for (const [name, parts] of Object.entries(raw)) {
    const ids = [];
    for (const part of parts) {
      let { rows: found } = await client.query(
        'SELECT drug_id, drug_name FROM medguard.drugs WHERE lower(drug_name) = lower($1)', [part]);
      if (!found.length) {
        ({ rows: found } = await client.query(
          `SELECT drug_id, drug_name FROM medguard.drugs d WHERE ${drugNameMatches('d', 'lower($1)')}`, [part]));
      }
      if (found.length === 1) ids.push(found[0].drug_id);
      else problems.push(`${name}: "${part}" matches ${found.length ? found.map((r) => r.drug_name).join(', ') : 'no drug'}`);
    }
    rows.push([name, [...new Set(ids)].sort((a, b) => a - b).join('+')]);
  }
  if (problems.length) throw new Error(`combination names not seeded:\n  ${problems.join('\n  ')}`);
  await client.query('DELETE FROM medguard.combination_names');
  for (const [name, key] of rows) {
    await client.query('INSERT INTO medguard.combination_names (name, ingredient_key) VALUES ($1, $2)', [name, key]);
  }
  return { seeded: rows.length, excluded };
}

async function seedPhilippineNames(client) {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'philippine-names.json'), 'utf8'));
  delete raw._comment;
  await client.query('UPDATE medguard.drugs SET ph_name = NULL WHERE ph_name IS NOT NULL');
  const problems = [];
  for (const [drugName, name] of Object.entries(raw)) {
    const { rowCount } = await client.query(
      `UPDATE medguard.drugs SET ph_name = $2
        WHERE drug_name = $1 AND lower($2) = ANY (SELECT lower(a) FROM unnest(alt_names) a)`,
      [drugName, name]);
    if (rowCount !== 1) problems.push(`${drugName} -> ${name}`);
  }
  if (problems.length) {
    throw new Error(`Philippine names not seeded (no such drug, or not one of its names):\n  ${problems.join('\n  ')}`);
  }
  return Object.keys(raw).length;
}

async function run() {
  const merged = new Map();
  for (const file of FILES) {
    const raw = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', file), 'utf8'));
    delete raw._comment;
    for (const [drugName, names] of Object.entries(raw)) {
      if (!merged.has(drugName)) merged.set(drugName, { names: [], files: [] });
      const entry = merged.get(drugName);
      entry.files.push(file);
      for (const n of names) {
        if (!entry.names.some((m) => m.toLowerCase() === n.toLowerCase())) entry.names.push(n);
      }
    }
  }

  const pool = new Pool(adminPoolConfig());
  const client = await pool.connect();
  const unmatched = [];
  let applied = 0;
  let aliases = 0;
  let combinations = { seeded: 0, excluded: [] };
  let phNames = 0;
  try {
    await client.query('BEGIN');
    await client.query('UPDATE medguard.drugs SET alt_names = NULL WHERE alt_names IS NOT NULL');
    for (const [drugName, { names, files }] of merged) {
      const res = await client.query(
        'UPDATE medguard.drugs SET alt_names = $2 WHERE drug_name = $1 RETURNING drug_id',
        [drugName, names]
      );
      if (res.rowCount) {
        applied += res.rowCount;
        aliases += names.length;
      } else {
        unmatched.push(`${drugName} (${files.join(', ')})`);
      }
    }
    combinations = await seedCombinationNames(client);
    phNames = await seedPhilippineNames(client);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }

  console.log(`Aliases seeded: ${aliases} name(s) across ${applied} of ${merged.size} drugs.`);
  console.log(`Combination names seeded: ${combinations.seeded}.`);
  console.log(`Philippine names seeded: ${phNames} (db/data/philippine-names.json).`);
  if (combinations.excluded.length) {
    console.log(`${combinations.excluded.length} approved name(s) left out, by db/data/combination-names.json:`);
    for (const [name, why] of combinations.excluded) console.log(`  - ${name}: ${why}`);
  }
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
