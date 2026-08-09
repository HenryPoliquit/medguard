// Integration tests against the REAL loaded database. Unlike api.test.js (which
// mocks pg), these exercise the actual SQL in the service functions. They
// auto-skip when no database is configured/reachable, so `npm test` stays green
// on machines without the DB.
import { test, before, after } from 'node:test';
import assert from 'node:assert';
import 'dotenv/config';
// pg is CommonJS: `import { Pool } from 'pg'` resolves to undefined. Import the
// namespace and destructure. Named `pgLib` because `pg` is the query-wrapper below.
import pgLib from 'pg';
import { poolConfig } from '../src/config/db.js';
// These services export named functions only, so they need a namespace import;
// a default import would silently be undefined.
import * as drugs from '../src/services/drugs.js';
import * as interactions from '../src/services/interactions.js';

const { Pool } = pgLib;

let pool = null;
let available = false;
let pg = null;

before(async () => {
  if (!process.env.DB_NAME) return;
  pool = new Pool(poolConfig());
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
  const { interactions: rows, unresolved } = await interactions.checkInteractions(pg, ['warfarin', 'Acetylsalicylic acid']);
  assert.deepEqual(unresolved, []);
  const pair = rows.find((r) => r.severity === 'critical');
  assert.ok(pair, 'expected a critical Warfarin/aspirin interaction');
});

test('checkInteractions returns class tags per drug', async (t) => {
  if (!guard(t)) return;
  const { interactions: rows } = await interactions.checkInteractions(pg, ['Warfarin', 'Acetylsalicylic acid', 'Simvastatin']);
  assert.ok(rows.length >= 1);
  // class_* columns are present in the shape (may be null if unenriched).
  assert.ok('class_atc_1' in rows[0] && 'class_name_2' in rows[0]);
});

test('listForDrug filters by severity', async (t) => {
  if (!guard(t)) return;
  const { interactions: crit } = await interactions.listForDrug(pg, 'Warfarin', { severity: 'critical' });
  assert.ok(crit.length > 0);
  assert.ok(crit.every((r) => r.severity === 'critical'));
});

// Against the real dataset, where Warfarin has hundreds of rows. These three
// properties are what keep a single lookup from costing ~50k tokens.
test('listForDrug pages, and reports totals for the whole set', async (t) => {
  if (!guard(t)) return;
  const page = await interactions.listForDrug(pg, 'Warfarin', { limit: 5 });
  assert.equal(page.interactions.length, 5, 'the page is bounded');
  assert.ok(page.total > 100, `expected a large total, got ${page.total}`);
  assert.equal(page.counts.critical + page.counts.caution, page.total);

  const next = await interactions.listForDrug(pg, 'Warfarin', { limit: 5, offset: 5 });
  assert.notDeepEqual(
    next.interactions.map((r) => r.drug),
    page.interactions.map((r) => r.drug),
    'offset must actually move through the set',
  );
});

// 'caution' sorts before 'critical' alphabetically, so the old ORDER BY i.severity
// would have buried every critical past row 700 once paging landed.
test('listForDrug puts criticals on the first page', async (t) => {
  if (!guard(t)) return;
  const { interactions: rows, counts } = await interactions.listForDrug(pg, 'Warfarin', { limit: 10 });
  assert.ok(counts.critical > 0 && counts.caution > 0, 'need a mixed-severity drug for this to mean anything');
  assert.ok(rows.every((r) => r.severity === 'critical'), 'most-severe-first');
});

test('listForDrug names only the other drug, and drops mechanism', async (t) => {
  if (!guard(t)) return;
  const { interactions: rows } = await interactions.listForDrug(pg, 'Warfarin', { limit: 1 });
  const row = rows[0];
  assert.ok(row.drug && row.drug !== 'Warfarin', 'the queried drug is implicit, not repeated per row');
  assert.deepEqual(Object.keys(row).sort(), ['class_atc', 'class_name', 'drug', 'level', 'severity']);
});

// The SPA renders every one of these from POST /api/interactions/check, so the
// token-trimming pass must not have narrowed that projection. Asserted against real
// SQL rather than a mock, which would only echo the fixture back.
test('checkInteractions keeps the two-sided shape the SPA renders', async (t) => {
  if (!guard(t)) return;
  const { interactions: rows } = await interactions.checkInteractions(pg, ['Warfarin', 'Acetylsalicylic acid']);
  assert.ok(rows.length > 0);
  for (const k of ['drug_1', 'drug_2', 'class_atc_1', 'class_name_1', 'class_atc_2', 'class_name_2', 'severity', 'level']) {
    assert.ok(k in rows[0], `the SPA renders ${k}`);
  }
  assert.equal('mechanism' in rows[0], false, 'NULL on every row; no longer projected');
});

// A pair is just checkInteractions with two names — there is no separate pairwise
// function since medguard-mcp moved out. This pins that the two-name case still
// resolves case-insensitively, which the MCP's checkInteraction tool depends on.
test('a two-name check resolves case-insensitively', async (t) => {
  if (!guard(t)) return;
  const { interactions: rows, unresolved } = await interactions.checkInteractions(
    pg, ['warfarin', 'ACETYLSALICYLIC ACID'],
  );
  assert.deepEqual(unresolved, []);
  assert.equal(rows.length, 1, 'expected exactly the Warfarin/aspirin pair');
  assert.equal(rows[0].severity, 'critical');
});

// Against the real dataset: a name that isn't in it must come back named, not
// swallowed. This is the invariant the whole unresolved-reporting change exists for.
test('an absent drug is reported as unresolved, not as compatible', async (t) => {
  if (!guard(t)) return;
  const check = await interactions.checkInteractions(pg, ['Warfarin', 'Notadrug']);
  assert.deepEqual(check.unresolved, ['Notadrug']);
  assert.deepEqual(check.interactions, [], 'nothing was compared, so nothing is returned');

  const list = await interactions.listForDrug(pg, 'Notadrug');
  assert.deepEqual(list.interactions, []);
  assert.deepEqual(list.unresolved, ['Notadrug']);
});

test('a brand name resolves through checkInteractions (brand<->generic feature)', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    "SELECT brand_names[1] AS brand FROM medguard.drugs WHERE array_length(brand_names,1) > 0 LIMIT 1"
  );
  if (rows.length === 0) {
    t.skip('no enriched drugs with brand names yet');
    return;
  }
  const { unresolved } = await interactions.checkInteractions(pg, [rows[0].brand]);
  assert.deepEqual(unresolved, [], `brand ${rows[0].brand} should resolve`);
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
