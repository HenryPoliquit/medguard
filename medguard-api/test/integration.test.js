// Integration tests against the REAL loaded database. Unlike api.test.js (which
// mocks pg), these exercise the actual SQL in the service functions. They
// auto-skip when no database is configured/reachable, so `npm test` stays green
// on machines without the DB.
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const { Pool } = require('pg');
require('dotenv').config();

const drugs = require('../src/services/drugs');
const interactions = require('../src/services/interactions');

let pool = null;
let available = false;
let pg = null;

before(async () => {
  if (!process.env.DB_NAME) return;
  pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' }
      : false,
  });
  try {
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM medguard.interactions');
    available = rows[0].n > 0;
    pg = { query: (t, p) => pool.query(t, p) };
  } catch {
    available = false;
  }
});

after(async () => {
  if (pool) await pool.end();
});

const guard = (t) => {
  if (!available) {
    t.skip('no database configured/loaded');
    return false;
  }
  return true;
};

test('checkInteractions resolves brand/case and returns critical for Warfarin + aspirin', async (t) => {
  if (!guard(t)) return;
  // lowercase + a name variant exercise case-insensitive resolution.
  const rows = await interactions.checkInteractions(pg, ['warfarin', 'Acetylsalicylic acid']);
  const pair = rows.find((r) => r.severity === 'critical');
  assert.ok(pair, 'expected a critical Warfarin/aspirin interaction');
});

test('checkInteractions returns class tags per drug', async (t) => {
  if (!guard(t)) return;
  const rows = await interactions.checkInteractions(pg, ['Warfarin', 'Acetylsalicylic acid', 'Simvastatin']);
  assert.ok(rows.length >= 1);
  // class_* columns are present in the shape (may be null if unenriched).
  assert.ok('class_atc_1' in rows[0] && 'class_name_2' in rows[0]);
});

test('listForDrug filters by severity', async (t) => {
  if (!guard(t)) return;
  const crit = await interactions.listForDrug(pg, 'Warfarin', 'critical');
  assert.ok(crit.length > 0);
  assert.ok(crit.every((r) => r.severity === 'critical'));
});

test('checkPair resolves case-insensitively (shares resolveDrugIds with checkInteractions)', async (t) => {
  if (!guard(t)) return;
  const row = await interactions.checkPair(pg, 'warfarin', 'ACETYLSALICYLIC ACID');
  assert.ok(row, 'expected a Warfarin/aspirin interaction row');
  assert.equal(row.severity, 'critical');
});

test('getDrug returns a drug profile', async (t) => {
  if (!guard(t)) return;
  const drug = await drugs.getDrug(pg, 'Warfarin');
  assert.equal(drug.drug_name, 'Warfarin');
  assert.ok(Array.isArray(drug.classes));
});

test('searchDrugs resolves a brand name to its canonical drug (if any enriched)', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    "SELECT drug_name, brand_names[1] AS brand FROM medguard.drugs WHERE brand_names IS NOT NULL AND array_length(brand_names,1) > 0 LIMIT 1"
  );
  if (rows.length === 0) {
    t.skip('no enriched drugs with brand names yet');
    return;
  }
  const found = await drugs.searchDrugs(pg, rows[0].brand);
  assert.ok(found.some((d) => d.drug_name === rows[0].drug_name), `brand ${rows[0].brand} should resolve to ${rows[0].drug_name}`);
});
