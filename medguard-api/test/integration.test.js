// Integration tests against the REAL loaded database. Unlike api.test.js (which
// mocks pg), these exercise the actual SQL in the service functions. They
// auto-skip when no database is configured/reachable, so `npm test` stays green
// on machines without the DB.
import { test, before, after } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import '../src/config/env.js';
// pg is CommonJS: `import { Pool } from 'pg'` resolves to undefined. Import the
// namespace and destructure. Named `pgLib` because `pg` is the query-wrapper below.
import pgLib from 'pg';
import { poolConfig, adminPoolConfig } from '../src/config/db.js';
// These services export named functions only, so they need a namespace import;
// a default import would silently be undefined.
import * as drugs from '../src/services/drugs.js';
import * as interactions from '../src/services/interactions.js';
import * as classes from '../src/services/classes.js';
import { resolveEntries, lookupNames } from '../src/services/resolve.js';
import { listMedicines, getMedicine } from '../src/services/medicines.js';
import * as medicines from '../src/services/medicines.js';
import { CORRECTIONS } from '../db/pndf-normalise.js';
import { CORRECTIONS as PHFDA_CORRECTIONS } from '../db/phfda-normalise.js';
import { ingredientMatches, pickDrug } from '../db/products.js';
import { buildApp, AUTH } from './helper.js';
import Fastify from 'fastify';
import errorHandler from '../src/plugins/errorHandler.js';
import medicinesRoutes from '../src/routes/medicines.js';
import formularyRoutes from '../src/routes/formulary.js';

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
  assert.ok('mechanism' in rows[0], "DDInter's mechanism flags travel with each pair");
});

// The files carry no mechanism; import-ddinter.js copies the website's onto a pair both list.
test("a pair from DDInter's files carries the website's mechanism", async (t) => {
  if (!guard(t)) return;
  const { rows } = await pg.query(`SELECT i.source, i.mechanism FROM medguard.interactions i
    JOIN medguard.drugs a ON a.drug_id = i.drug_id_1 JOIN medguard.drugs b ON b.drug_id = i.drug_id_2
    WHERE a.drug_name IN ($1, $2) AND b.drug_name IN ($1, $2)`, ['Warfarin', 'Acetylsalicylic acid']);
  assert.deepStrictEqual(rows, [{ source: 'file', mechanism: 'synergistic_effect' }]);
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
  // A brand with one ingredient set, so it is a product rather than an ambiguity.
  const { rows } = await pool.query(
    `SELECT min(brand) AS brand FROM medguard.products WHERE retired_at IS NULL
      GROUP BY lower(brand) HAVING count(DISTINCT ingredient_key) = 1 ORDER BY 1 LIMIT 1`
  );
  if (rows.length === 0) {
    t.skip('no products yet');
    return;
  }
  const { unresolved, ambiguous } = await interactions.checkInteractions(pg, [rows[0].brand]);
  assert.deepEqual(unresolved, [], `brand ${rows[0].brand} should resolve`);
  assert.deepEqual(ambiguous, []);
});

test('getDrug returns a drug profile', async (t) => {
  if (!guard(t)) return;
  const drug = await drugs.getDrug(pg, 'Warfarin');
  assert.equal(drug.drug_name, 'Warfarin');
  assert.ok(Array.isArray(drug.classes));
});

test('searchDrugs resolves a brand name to its product and its ingredient', async (t) => {
  if (!guard(t)) return;
  // A brand is a product now (docs/audit/2026-10-21-combination-products-spec.md): its
  // row names the drugs it contains rather than standing in for one of them.
  const { rows } = await pool.query(
    `SELECT p.brand, d.drug_name FROM medguard.products p
       JOIN medguard.drugs d ON d.drug_id::text = p.ingredient_key
      ORDER BY p.product_id LIMIT 1`
  );
  const found = await drugs.searchDrugs(pg, rows[0].brand);
  assert.ok(found.some((r) => r.kind === 'product' && r.ingredients.includes(rows[0].drug_name)),
    `brand ${rows[0].brand} should be found as a product containing ${rows[0].drug_name}`);
});

// ---------- INN / BAN aliases (db/seed-aliases.js) ----------

test('an INN the source data lacks resolves to the drug it names', async (t) => {
  if (!guard(t)) return;
  // DDInter files this drug under its US name. A pharmacist outside the US types the
  // INN, and before aliases existed that was reported as "not in the reference data".
  const { interactions: rows, unresolved } =
    await interactions.checkInteractions(pg, ['Paracetamol', 'Warfarin']);
  assert.deepEqual(unresolved, [], 'Paracetamol must resolve');
  assert.equal(rows.length, 1);
});

test('the Philippine names are the hand-checked list, whole', async (t) => {
  if (!guard(t)) return;
  const { _comment, ...list } = JSON.parse(fs.readFileSync(new URL('../db/data/philippine-names.json', import.meta.url)));
  assert.deepEqual(await drugs.philippineNames(pg), list);
});

test('an alias is reported as an alias, never as a brand', async (t) => {
  if (!guard(t)) return;
  const [hit] = await drugs.searchDrugs(pg, 'Paracetamol', 5);
  assert.equal(hit.drug_name, 'Acetaminophen');
  assert.equal(hit.matched_alias, 'Paracetamol');
  assert.equal(hit.matched_brand, null, 'an INN is not a brand name');
});

test('every alias comes from one of the two alias files', async (t) => {
  if (!guard(t)) return;
  // db/seed-aliases.js clears alt_names, then loads the curated inn-aliases.json and the
  // generated pndf-aliases.json: no name outlives the file that put it there.
  const allowed = new Map();
  for (const file of ['inn-aliases.json', 'pndf-aliases.json']) {
    const raw = JSON.parse(fs.readFileSync(new URL(`../db/data/${file}`, import.meta.url), 'utf8'));
    delete raw._comment;
    for (const [drug, names] of Object.entries(raw)) {
      if (!allowed.has(drug)) allowed.set(drug, new Set());
      for (const n of names) allowed.get(drug).add(n.toLowerCase());
    }
  }
  const { rows } = await pool.query('SELECT drug_name, alt_names FROM medguard.drugs WHERE alt_names IS NOT NULL');
  for (const r of rows) {
    for (const a of r.alt_names) assert.ok(allowed.get(r.drug_name)?.has(a.toLowerCase()), `${r.drug_name}: "${a}" is in neither file`);
  }
  assert.equal(rows.length, await count(
    'SELECT count(*) AS n FROM medguard.drugs WHERE drug_name = ANY($1)', [[...allowed.keys()]]
  ), 'every key that names a drug is seeded');
});

test('a generic-name hit is never listed after a brand-only hit', async (t) => {
  if (!guard(t)) return;
  // "statin" reaches Octreotide only through its brand Sandostatin. Alphabetically that
  // sorts before Simvastatin, so brand hits used to bury the generics the pharmacist
  // was looking for. A brand hit is a product row now, and every drug row comes first.
  for (const q of ['statin', 'pril', 'pam']) {
    const rows = await drugs.searchDrugs(pg, q, 50);
    const firstProduct = rows.findIndex((r) => r.kind === 'product');
    const lastDrug = rows.findLastIndex((r) => r.kind === 'drug');
    assert.ok(firstProduct !== -1 && lastDrug !== -1, `"${q}" should mix both kinds`);
    assert.ok(lastDrug < firstProduct, `"${q}": a drug hit follows a product hit`);
  }
});

test('an exact generic or alias match comes first', async (t) => {
  if (!guard(t)) return;
  const [generic] = await drugs.searchDrugs(pg, 'Ibuprofen', 5);
  assert.equal(generic.drug_name, 'Ibuprofen', 'not a drug that merely contains the word');
});

// Audit, 2026-11-24: one typed name reaching several route variants paired them with each other.
test('a medicine is never paired with its own route variant, in a check or in its list', async (t) => {
  if (!guard(t)) return;
  const pairs = (r) => r.interactions.map((i) => [i.drug_1, i.drug_2].join(' + '));
  const typedOnce = await interactions.checkInteractions(pg, ['Timolol', 'Warfarin']);
  assert.ok(typedOnce.entries.length >= 3, 'Timolol reaches its route variants');
  assert.ok(!pairs(typedOnce).some((p) => /^Timolol.* \+ Timolol/.test(p)), pairs(typedOnce).join('; '));
  assert.ok(pairs(typedOnce).some((p) => /Warfarin/.test(p)), 'the real pair is kept');
  const alone = await interactions.checkInteractions(pg, ['Timolol']);
  assert.deepEqual(alone.interactions, []);
  const typedBoth = await interactions.checkInteractions(pg, ['Timolol', 'Timolol (ophthalmic)']);
  assert.ok(pairs(typedBoth).some((p) => /^Timolol.* \+ Timolol/.test(p)), 'both typed: the user combined them');
  const list = await interactions.listForDrug(pg, 'Timolol', { limit: 200, offset: 0 });
  const all = [];
  for (let offset = 0; offset < list.total; offset += 200) {
    all.push(...(await interactions.listForDrug(pg, 'Timolol', { limit: 200, offset })).interactions);
  }
  assert.ok(!all.some((r) => /^Timolol/.test(r.drug)), 'Timolol is not one of its own interactions');
});

// Audit, 2026-11-24: `%` and `_` were LIKE wildcards, so typing "_" listed medicines as matches.
test('a search reads % and _ as the characters typed, not as wildcards', async (t) => {
  if (!guard(t)) return;
  // One Philippine brand really is written with an underscore ("Efe_are 550"): that one may match.
  for (const q of ['_', '%', '\\']) {
    const names = (await drugs.searchDrugs(pg, q, 5)).map((r) => r.brand ?? r.name ?? r.drug_name);
    assert.ok(names.every((n) => n.includes(q)), `${q}: ${names.join(', ')}`);
  }
  assert.deepEqual(await drugs.searchDrugs(pg, 'Ibu_rofen', 5), []);
  const { searchHeldBack } = await import('../src/services/heldBack.js');
  assert.ok((await searchHeldBack(pg, '%', 50)).every((r) => r.brand.includes('%')));
});

// ---------- therapeutic duplication ----------

test('two drugs of the same class are reported as a duplication', async (t) => {
  if (!guard(t)) return;
  const { duplications } = await interactions.checkInteractions(pg, ['Simvastatin', 'Atorvastatin']);
  assert.equal(duplications.length, 1);
  assert.equal(duplications[0].atc_code, 'C10AA');
  assert.deepEqual(duplications[0].drugs.sort(), ['Atorvastatin', 'Simvastatin']);
});

test('duplication finds two NSAIDs, and reports only the therapeutic class', async (t) => {
  if (!guard(t)) return;
  // Both drugs also share M02AA (topical) and G02CC (vaginal). Reporting those would
  // bury the one finding that matters, so route-specific ATC groups are excluded.
  const { duplications } = await interactions.checkInteractions(pg, ['Ibuprofen', 'Naproxen']);
  assert.equal(duplications.length, 1);
  assert.equal(duplications[0].atc_code, 'M01AE');
});

test('a class lists what it holds, and a country keeps those with a product there', async (t) => {
  if (!guard(t)) return;
  const all = await classes.getClass(pg, 'M01AE', { limit: 200 });
  assert.ok(all.drugs.some((d) => d.drug_name === 'Ibuprofen'));
  assert.ok(all.drugs.some((d) => d.drug_name === 'Naproxen'));
  assert.equal(all.total, all.drugs.length);
  assert.ok(all.drugs.every((d) => d.class_name === 'Propionic acid derivatives'));

  const ph = await classes.getClass(pg, 'M01AE', { country: 'PH', limit: 200 });
  assert.ok(ph.total > 0 && ph.total < all.total, 'Fenoprofen and the like have no Philippine product');
  assert.ok(ph.drugs.some((d) => d.drug_name === 'Ibuprofen'));

  const page = await classes.getClass(pg, 'M01AE', { limit: 2, offset: 1 });
  assert.deepEqual(page.drugs.map((d) => d.drug_name), all.drugs.slice(1, 3).map((d) => d.drug_name));
  assert.equal(page.total, all.total);

  assert.equal(await classes.getClass(pg, 'ZZ99'), null);
});

test('drugs of unrelated classes produce no duplication', async (t) => {
  if (!guard(t)) return;
  const { duplications } = await interactions.checkInteractions(pg, ['Warfarin', 'Metformin']);
  assert.deepEqual(duplications, []);
});

test('a duplication carries no severity of any kind', async (t) => {
  if (!guard(t)) return;
  // Sharing a class is a classification, not a graded finding. If a severity ever
  // appears on one of these rows, something has started rating them.
  const { duplications } = await interactions.checkInteractions(pg, ['Omeprazole', 'Pantoprazole']);
  assert.ok(duplications.length > 0);
  for (const d of duplications) {
    assert.ok(!('severity' in d) && !('level' in d));
  }
});

// ---------- prescription parsing ----------

test('prescription text yields the drugs it names', async (t) => {
  if (!guard(t)) return;
  const found = await drugs.parsePrescription(
    pg, 'Warfarin 5mg OD\nSimvastatin 40mg nocte\nomeprazole 20mg BD'
  );
  assert.deepEqual(found.map((d) => d.drug_name), ['Warfarin', 'Simvastatin', 'Omeprazole']);
});

test('parsing resolves brands and aliases, not just canonical names', async (t) => {
  if (!guard(t)) return;
  const found = await drugs.parsePrescription(pg, 'pt takes coumadin and paracetamol daily');
  // Coumadin is a product whose one ingredient is warfarin; paracetamol is a drug alias.
  const named = found.flatMap((r) => (r.kind === 'product' ? r.ingredients : [r.drug_name]));
  assert.deepEqual(named.sort(), ['Acetaminophen', 'Warfarin']);
});

test('parsing prefers the longest name and does not also return the one inside it', async (t) => {
  if (!guard(t)) return;
  const found = await drugs.parsePrescription(pg, 'ACETYLSALICYLIC ACID 75MG');
  assert.deepEqual(found.map((d) => d.drug_name), ['Acetylsalicylic acid']);
});

test('text with no medicine in it returns nothing rather than guessing', async (t) => {
  if (!guard(t)) return;
  assert.deepEqual(await drugs.parsePrescription(pg, 'Take 2 tablets twice daily with food'), []);
  assert.deepEqual(await drugs.parsePrescription(pg, '   '), []);
});

test('a common drug resolves by brand name', async (t) => {
  if (!guard(t)) return;
  // Regression guard. Enrichment used to anchor on whatever concept a name search
  // returned, and for Amoxicillin that is a PIN ("amoxicillin trihydrate") which has no
  // brand relations at all, so the drug was stored with zero brands while its ingredient
  // concept has twelve. The defect was invisible: every count was self-consistent and no
  // test looked. This asserts the outcome rather than the mechanism.
  const drug = await drugs.getDrug(pg, 'Amoxicillin');
  assert.ok(drug, 'Amoxicillin must be in the dataset');
  assert.ok(
    (drug.brand_names || []).length > 0,
    'Amoxicillin has brand names in RxNorm; zero here means enrichment anchored on the wrong concept'
  );
});

test('a drug is enriched as itself, not as a neighbouring RxNorm concept', async (t) => {
  if (!guard(t)) return;
  // Each of these was stored as a different drug. Enrichment searched RxNorm with a
  // normalized match and took the first hit, which was often a neighbour, then stored that
  // neighbour's first ingredient as the generic. Found by the 2026-10-10 rebuild rehearsal
  // and a rescan of all 1,939 drugs; fixed by trusting exact matches only.
  const expected = {
    Hydrocortisone: 'hydrocortisone', // was "lactate", from "hydrocortisone / lactate"
    Iodine: 'iodine', // was "lactate"
    Chlorpheniramine: 'chlorpheniramine', // was "chlorine"
    Omeprazole: 'omeprazole', // was "esomeprazole"
    Sulfamethoxazole: 'sulfamethoxazole', // was "sulfamethazine"
    Hyoscyamine: 'hyoscyamine', // was "atropine"
    Scopolamine: 'scopolamine', // was "methscopolamine"
    Fenfluramine: 'fenfluramine', // was "dexfenfluramine"
    Amphetamine: 'amphetamine', // was "dextroamphetamine"
    Galantamine: 'galantamine', // was "benzgalantamine"
    // A precise ingredient DDInter lists in its own right keeps its own name rather than
    // its parent's, which belongs to another DDInter drug.
    'Hydrocortisone butyrate': 'hydrocortisone butyrate', // was "lactate"
    'Isosorbide mononitrate': 'isosorbide mononitrate', // was "isosorbide"
    'Trastuzumab deruxtecan': 'trastuzumab deruxtecan', // was "trastuzumab"
    'Choline salicylate': 'choline salicylate', // was "choline"
  };
  const { rows } = await pool.query(
    'SELECT drug_name, generic_name FROM medguard.drugs WHERE drug_name = ANY($1)',
    [Object.keys(expected)]
  );
  assert.equal(rows.length, Object.keys(expected).length, 'each name is a DDInter drug');
  for (const r of rows) assert.equal(r.generic_name, expected[r.drug_name], r.drug_name);
});

test('a brand resolves to the drug it belongs to, and to no neighbour', async (t) => {
  if (!guard(t)) return;
  // While Omeprazole's generic was stored as esomeprazole it also carried Nexium, so a
  // regimen with Nexium was checked as omeprazole too; trastuzumab deruxtecan carried
  // Herceptin. A brand is a product now, so it names exactly the drugs it contains.
  const products = async (q) => (await drugs.searchDrugs(pg, q, 20))
    .filter((r) => r.kind === 'product' && r.brand.toLowerCase() === q.toLowerCase());
  const nexium = await products('Nexium');
  assert.ok(nexium.length && nexium.every((r) => r.ingredients.join() === 'Esomeprazole'), JSON.stringify(nexium));
  const herceptin = await drugs.searchDrugs(pg, 'Herceptin', 20);
  assert.ok(!herceptin.some((r) => (r.ingredients ?? [r.drug_name]).some((n) => /deruxtecan|emtansine/i.test(n))));
  const [augmentin] = await products('Augmentin');
  assert.deepStrictEqual(augmentin.ingredients, ['Amoxicillin', 'Clavulanic acid']);
});

test('searching a brand returns one row per product', async (t) => {
  if (!guard(t)) return;
  // One row for a brand with one ingredient set, whichever countries list it, so a
  // combination is picked once and never as one of its ingredients.
  const rows = (await drugs.searchDrugs(pg, 'Augmentin', 20))
    .filter((r) => r.kind === 'product' && r.brand.toLowerCase() === 'augmentin');
  assert.strictEqual(rows.length, 1);
  assert.ok(Array.isArray(rows[0].country_codes) && rows[0].country_codes.includes('US'));
});

test('an exact generic hit hides products that merely contain it', async (t) => {
  if (!guard(t)) return;
  // Singapore registers "Axcel Paracetamol-120": someone who typed the INN must not be
  // shown a trade name that merely contains it.
  const rows = await drugs.searchDrugs(pg, 'Paracetamol', 50);
  assert.ok(rows.some((r) => r.kind === 'drug' && r.drug_name === 'Acetaminophen'));
  assert.deepStrictEqual(rows.filter((r) => r.kind === 'product' && r.brand.toLowerCase() !== 'paracetamol'), []);
});

test('a combination profile lists each ingredient with its class', async (t) => {
  if (!guard(t)) return;
  const profile = await drugs.getPublicProfile(pg, { name: 'Augmentin' });
  assert.strictEqual(profile.kind, 'product');
  assert.strictEqual(profile.brand, 'Augmentin');
  assert.deepStrictEqual(profile.ingredients.map((i) => i.genericName), ['amoxicillin', 'clavulanic acid']);
  // Each ingredient carries its class; clavulanic acid has none on file (its only ATC code
  // is the combination's, J01CR02), so its class is null rather than borrowed.
  assert.ok(profile.ingredients.every((i) => 'className' in i && 'classAtc' in i));
  assert.ok(profile.ingredients.find((i) => i.genericName === 'amoxicillin').className);
  assert.ok(profile.formularies.includes('pndf'), 'the PNDF lists co-amoxiclav');
});

test('parsing a combination brand returns the product, not one ingredient', async (t) => {
  if (!guard(t)) return;
  const found = await drugs.parsePrescription(pg, 'Augmentin 625 mg BID');
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].kind, 'product');
  assert.deepStrictEqual(found[0].ingredients, ['Amoxicillin', 'Clavulanic acid']);
});

// The stand-in in validation.test.js throws these codes; this is the database really raising them.
test('text and numbers the database cannot hold are refused as 400s, through the routes', async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const nul = await app.inject({ url: '/api/public/drugs?q=a%00b' });
  const huge = await app.inject({
    method: 'POST', url: '/api/interactions/check', headers: AUTH, payload: { drugs: [], products: [99999999999] },
  });
  await app.close();
  assert.strictEqual(nul.statusCode, 400, nul.payload);
  assert.strictEqual(huge.statusCode, 400, huge.payload);
});

test('a parsed product carries its countries and presentations, through the route', async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({
    method: 'POST', url: '/api/drugs/parse', headers: AUTH, payload: { text: 'Alaxan 1 tab TID' },
  });
  await app.close();
  const [row] = JSON.parse(res.payload).data;
  assert.strictEqual(row.kind, 'product');
  assert.deepStrictEqual(row.country_codes, ['PH']);
  assert.ok(row.presentations.length >= 1, JSON.stringify(row));
  assert.ok(row.presentations.every((p) => p.country === 'PH' && 'label' in p && 'strengths' in p));
});

// The website picks among an ambiguous name's products by the dose written beside it
// (owner, 2026-10-26: "Voltaren 25mg"), so each candidate carries what it comes as.
test('each candidate of a pasted ambiguous name carries its presentations, through the route', async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({
    method: 'POST', url: '/api/drugs/parse', headers: AUTH, payload: { text: 'Voltaren 25mg BD' },
  });
  await app.close();
  const [row] = JSON.parse(res.payload).data;
  assert.strictEqual(row.kind, 'ambiguous', JSON.stringify(row));
  assert.ok(row.candidates.length >= 2);
  for (const c of row.candidates) {
    assert.ok(Array.isArray(c.presentations) && c.presentations.length >= 1, JSON.stringify(c));
    assert.ok(c.presentations.every((p) => c.countryCodes.includes(p.country)), JSON.stringify(c));
  }
  const strengths = (c) => c.presentations.flatMap((p) => (p.strengths ?? []).map((s) => s.strength));
  assert.deepStrictEqual(row.candidates.filter((c) => strengths(c).includes('25 mg')).length, 1);
});

// Products, rebuilt from RxNorm's own product records
// (docs/audit/2026-10-21-combination-products-spec.md).
const productIngredients = (where, params = []) => pool.query(
  `SELECT p.product_id, array_agg(d.drug_name ORDER BY d.drug_name) AS ingredients
     FROM medguard.products p
     JOIN medguard.product_ingredients pi USING (product_id)
     JOIN medguard.drugs d USING (drug_id)
    WHERE ${where}
    GROUP BY p.product_id ORDER BY p.product_id`, params);

test('Augmentin is one US product: amoxicillin and clavulanic acid', async (t) => {
  if (!guard(t)) return;
  const { rows } = await productIngredients("p.country_code = 'US' AND lower(p.brand) = 'augmentin'");
  assert.deepStrictEqual(rows.map((r) => r.ingredients), [['Amoxicillin', 'Clavulanic acid']]);
});

test('Amoxicillin is the single ingredient of a US product', async (t) => {
  if (!guard(t)) return;
  assert.ok(await count(
    `SELECT count(*) AS n FROM medguard.products p
      WHERE p.country_code = 'US'
        AND p.ingredient_key = (SELECT drug_id::text FROM medguard.drugs WHERE drug_name = 'Amoxicillin')`) > 0,
  'RxNorm sells amoxicillin alone under brands; none here means the US import lost them');
});

test('Excedrin is a US product containing acetaminophen', async (t) => {
  if (!guard(t)) return;
  // Later tests rely on a US combination containing acetaminophen.
  const { rows } = await productIngredients("p.country_code = 'US' AND lower(p.brand) = 'excedrin'");
  assert.ok(rows.some((r) => r.ingredients.includes('Acetaminophen') && r.ingredients.length > 1),
    JSON.stringify(rows));
});

test('Singapore combination products are imported, each with all its ingredients', async (t) => {
  if (!guard(t)) return;
  const { rows: [r] } = await pool.query(
    `SELECT count(*)::int AS n,
            count(*) FILTER (WHERE (SELECT count(*) FROM medguard.product_ingredients pi
                                     WHERE pi.product_id = p.product_id)
                             <> cardinality(string_to_array(p.ingredient_key, '+')))::int AS bad
       FROM medguard.products p
      WHERE p.country_code = 'SG' AND p.ingredient_key LIKE '%+%'`
  );
  assert.ok(r.n > 0, 'Singapore registers combination products; none here means they are still skipped');
  assert.strictEqual(r.bad, 0);
});

// ---------- Philippine products, from the FDA register ----------
// (docs/audit/2026-10-22-ph-fda-brands-spec.md)

async function phProducts(brand) {
  const { rows } = await pool.query(
    `SELECT string_agg(d.drug_name, ' + ' ORDER BY d.drug_name) AS drugs
       FROM medguard.products p
       JOIN medguard.product_ingredients pi ON pi.product_id = p.product_id
       JOIN medguard.drugs d ON d.drug_id = pi.drug_id
      WHERE p.country_code = 'PH' AND p.retired_at IS NULL AND lower(p.brand) = lower($1)
      GROUP BY p.product_id ORDER BY p.product_id`,
    [brand]
  );
  return rows.map((r) => r.drugs);
}

test('Philippine products come from the FDA register, combinations included', async (t) => {
  if (!guard(t)) return;
  const { rows: [r] } = await pool.query(
    `SELECT count(*)::int AS n,
            count(*) FILTER (WHERE p.ingredient_key LIKE '%+%')::int AS combos,
            count(*) FILTER (WHERE (SELECT count(*) FROM medguard.product_ingredients pi
                                     WHERE pi.product_id = p.product_id)
                             <> cardinality(string_to_array(p.ingredient_key, '+')))::int AS bad
       FROM medguard.products p
      WHERE p.country_code = 'PH' AND p.source = 'phfda' AND p.retired_at IS NULL`
  );
  assert.ok(r.n > 0, 'no Philippine products');
  assert.ok(r.combos > 0, 'no Philippine combinations');
  assert.strictEqual(r.bad, 0);
});

test("the owner's test brands are Philippine products with their DDInter ingredients", async (t) => {
  if (!guard(t)) return;
  assert.ok((await phProducts('Biogesic')).includes('Acetaminophen'));
  for (const [query, set] of [
    ['Bioflu', 'Acetaminophen + Chlorpheniramine + Phenylephrine'],
    ['Alaxan', 'Acetaminophen + Ibuprofen'],
    ['Medicol', 'Ibuprofen'],
  ]) {
    const rows = await drugs.searchDrugs(pg, query, 50);
    const hit = rows.find((r) => r.kind === 'product' && r.country_codes.includes('PH')
      && r.ingredients.join(' + ') === set);
    assert.ok(hit, `${query}: ${JSON.stringify(rows.filter((r) => r.kind === 'product'))}`);
  }
});

test('Neozep is two products, and its name is ambiguous between them', async (t) => {
  if (!guard(t)) return;
  const sets = await phProducts('Neozep');
  assert.ok(sets.includes('Acetaminophen + Chlorpheniramine + Phenylephrine'), JSON.stringify(sets));
  assert.ok(sets.includes('Chlorpheniramine + Phenylephrine'), JSON.stringify(sets));
  const { entries, ambiguous } = await resolveEntries(pg, { names: ['Neozep'] });
  assert.deepStrictEqual(entries, []);
  assert.strictEqual(ambiguous.length, 1);
  const candidateSets = ambiguous[0].candidates.map((c) => [...c.ingredients].sort().join(' + '));
  assert.ok(candidateSets.includes('Acetaminophen + Chlorpheniramine + Phenylephrine'), JSON.stringify(candidateSets));
  assert.ok(candidateSets.includes('Chlorpheniramine + Phenylephrine'), JSON.stringify(candidateSets));
});

test("Solmux's carbocisteine is held back and listed", async (t) => {
  if (!guard(t)) return;
  // Plain Solmux is carbocisteine alone, so no name MedGuard searches finds it; its
  // ingredient reaches the list through Solmux Broncho, found through salbutamol (spec
  // §6.1). The list names only the first ten brands, so the count is what is checked.
  const list = JSON.parse(fs.readFileSync(new URL('../db/data/ingredients-not-in-ddinter.json', import.meta.url), 'utf8'));
  assert.ok(list.phfda?.carbocisteine?.products > 0, JSON.stringify(list.phfda?.carbocisteine));
  assert.deepStrictEqual(await phProducts('Solmux Broncho'), []);
  assert.deepStrictEqual(await phProducts('Solmux'), []);
});

test("Philippine supply classes are the FDA's three", async (t) => {
  if (!guard(t)) return;
  const distinct = async (country) => (await pool.query(
    'SELECT DISTINCT status FROM medguard.drug_legal_status WHERE country_code = $1', [country])).rows.map((r) => r.status);
  const ph = await distinct('PH');
  assert.ok(ph.length > 0 && ph.every((s) => ['rx', 'otc', 'hr'].includes(s)), JSON.stringify(ph));
  const { rows } = await pool.query(
    `SELECT s.status FROM medguard.drug_legal_status s JOIN medguard.drugs d ON d.drug_id = s.drug_id
      WHERE d.drug_name = 'Acetaminophen' AND s.country_code = 'PH'`);
  assert.ok(rows.some((r) => r.status === 'otc'), JSON.stringify(rows));
  assert.ok((await distinct('SG')).every((s) => ['rx', 'pharmacy', 'general'].includes(s)));
});

test('every Philippine correction lands on exactly one drug', async (t) => {
  if (!guard(t)) return;
  for (const value of Object.values(PHFDA_CORRECTIONS)) {
    for (const part of value.split(' + ')) {
      const id = pickDrug((await ingredientMatches(pool, [part])).get(part) ?? []);
      assert.notStrictEqual(id, null, part);
    }
  }
});

test('a contrast agent counted as iodine is never stored as Iodine, so it is never an all-clear', async (t) => {
  if (!guard(t)) return;
  // The register writes iohexol as "Iodine (as Iohexol)"; Iohexol + Metformin is Major.
  assert.ok(!(await phProducts('Unihexol 350')).includes('Iodine'));
  const r = await interactions.checkInteractions(pg, ['Unihexol 350', 'Metformin']);
  assert.ok(r.interactions.length > 0 || r.unresolved.includes('Unihexol 350'), JSON.stringify(r.unresolved));
});

test('no placeholder is stored as a Philippine brand', async (t) => {
  if (!guard(t)) return;
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.products
      WHERE country_code = 'PH' AND lower(brand) IN ('', 'none', 'unbranded')`), 0);
});

test("every product's country matches its source", async (t) => {
  if (!guard(t)) return;
  // RxNorm is a US vocabulary and HSA registers for Singapore. A product under any other
  // country is the mislabelling the old brand-loss guard existed to stop.
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.products
      WHERE (source = 'rxnorm' AND country_code <> 'US') OR (source = 'hsa' AND country_code <> 'SG')
         OR (source = 'phfda' AND country_code <> 'PH')`), 0);
});

test('a drug profile names at most 20 brands, and says how many there are', async (t) => {
  if (!guard(t)) return;
  const drug = await drugs.getDrug(pg, 'Acetaminophen');
  assert.strictEqual(drug.brand_names.length, 20);
  assert.ok(drug.brand_count > 20, `brand_count ${drug.brand_count}`);
});

test('a drug profile gives each country its own brands, count and supply classes', async (t) => {
  if (!guard(t)) return;
  // The tools see which country a brand is registered in, never a pooled list of hundreds.
  const { markets } = await drugs.getDrug(pg, 'Acetaminophen');
  assert.deepStrictEqual(markets.map((m) => m.country), ['PH', 'SG', 'US']);
  const ph = markets.find((m) => m.country === 'PH');
  assert.strictEqual(ph.brands.length, 10);
  assert.ok(ph.brand_count > 10, `PH brand_count ${ph.brand_count}`);
  assert.ok(ph.legal_statuses.includes('otc'), JSON.stringify(ph.legal_statuses));
  assert.ok(ph.legal_statuses.every((s) => ['rx', 'otc', 'hr'].includes(s)));
  const sg = markets.find((m) => m.country === 'SG');
  assert.ok(sg.legal_statuses.every((s) => ['rx', 'pharmacy', 'general'].includes(s)));
});

test("GET /api/drugs/:name sends each country's brands and supply classes, not just the pooled list", async (t) => {
  if (!guard(t)) return;
  // A response schema that does not declare a field drops it silently: this goes through the
  // real route and its schema, on the real database.
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: '/api/drugs/Acetaminophen', headers: AUTH });
  await app.close();
  assert.strictEqual(res.statusCode, 200);
  const ph = JSON.parse(res.payload).data.markets?.find((m) => m.country === 'PH');
  assert.ok(ph && ph.brands.length === 10 && ph.brand_count > 10 && ph.legal_statuses.includes('otc'), JSON.stringify(ph));
});

test("each country's supply codes are its own", async (t) => {
  if (!guard(t)) return;
  // Nothing is translated between countries (spec §5.5): a Philippine "otc" is not a
  // Singapore class, and Singapore's "pharmacy" is not a Philippine one.
  const cases = [
    ['PH', 'otc', true], ['PH', 'hr', true], ['PH', 'rx', true],
    ['PH', 'pharmacy', false], ['PH', 'general', false],
    ['SG', 'otc', false], ['SG', 'hr', false], ['US', 'rx', false],
  ];
  const admin = new Pool(adminPoolConfig());
  const client = await admin.connect();
  try {
    for (const [country, status, accepted] of cases) {
      await client.query('BEGIN');
      try {
        await client.query(
          `INSERT INTO medguard.drug_legal_status (drug_id, country_code, status, source)
           SELECT drug_id, $1, $2, 'test' FROM medguard.drugs WHERE drug_name = 'Acetaminophen'
           ON CONFLICT DO NOTHING`, [country, status]);
        assert.ok(accepted, `${country} ${status} should be refused`);
      } catch (err) {
        if (err.code !== '23514') throw err;
        assert.ok(!accepted, `${country} ${status} should be accepted`);
      } finally {
        await client.query('ROLLBACK');
      }
    }
  } finally {
    client.release();
    await admin.end();
  }
});

// Resolution to entries: what was entered, as a drug, a product, or an ambiguity
// (docs/audit/2026-10-21-combination-products-spec.md §6.10).
test('a generic name resolves to its drug before any brand', async (t) => {
  if (!guard(t)) return;
  const { entries, unresolved, ambiguous } = await resolveEntries(pg, { names: ['Paracetamol'] });
  assert.deepStrictEqual(unresolved, []);
  assert.deepStrictEqual(ambiguous, []);
  assert.deepStrictEqual(entries.map((e) => [e.kind, e.name]), [['drug', 'Acetaminophen']]);
});

test('a brand resolves to its product and its ingredients', async (t) => {
  if (!guard(t)) return;
  const { entries } = await resolveEntries(pg, { names: ['augmentin'] });
  assert.strictEqual(entries.length, 1);
  assert.strictEqual(entries[0].kind, 'product');
  assert.strictEqual(entries[0].name, 'Augmentin');
  assert.deepStrictEqual(entries[0].ingredients.map((i) => i.drugName).sort(), ['Amoxicillin', 'Clavulanic acid']);
});

test('a brand with two ingredient sets is ambiguous, never a union', async (t) => {
  if (!guard(t)) return;
  const admin = new Pool(adminPoolConfig());
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const { rows: ids } = await client.query(
      "SELECT drug_id FROM medguard.drugs WHERE drug_name IN ('Acetaminophen', 'Ibuprofen') ORDER BY drug_id"
    );
    const [a, b] = ids.map((r) => r.drug_id);
    const { rows: made } = await client.query(
      `INSERT INTO medguard.products (brand, country_code, source, ingredient_key)
       VALUES ('Zz Test', 'US', 'test', $1), ('Zz Test', 'SG', 'test', $2) RETURNING product_id`,
      [String(a), `${a}+${b}`]
    );
    await client.query(
      `INSERT INTO medguard.product_ingredients (product_id, drug_id) VALUES ($1, $3), ($2, $3), ($2, $4)`,
      [made[0].product_id, made[1].product_id, a, b]
    );
    const { entries, ambiguous } = await resolveEntries(client, { names: ['Zz Test'] });
    assert.deepStrictEqual(entries, []);
    assert.strictEqual(ambiguous.length, 1);
    assert.strictEqual(ambiguous[0].candidates.length, 2);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await admin.end();
  }
});

test('a product id resolves to that product', async (t) => {
  if (!guard(t)) return;
  const { rows: [p] } = await pool.query(
    "SELECT product_id FROM medguard.products WHERE country_code = 'US' AND lower(brand) = 'augmentin'"
  );
  const { entries, unresolved } = await resolveEntries(pg, { productIds: [p.product_id, 999999999] });
  assert.deepStrictEqual(entries.map((e) => [e.kind, e.productId, e.name]), [['product', p.product_id, 'Augmentin']]);
  assert.deepStrictEqual(unresolved, ['#999999999']);
});

test('one ingredient through two products is reported, with both products', async (t) => {
  if (!guard(t)) return;
  const r = await interactions.checkInteractions(pg, ['Tylenol', 'Excedrin']);
  assert.deepStrictEqual(r.unresolved, []);
  assert.deepStrictEqual(r.ambiguous, []);
  const acetaminophen = r.sameIngredient.find((s) => s.drug === 'Acetaminophen');
  assert.ok(acetaminophen, JSON.stringify(r.sameIngredient));
  assert.deepStrictEqual([...acetaminophen.entries].sort(), ['Excedrin', 'Tylenol']);
});

test('the same product entered twice is one entry', async (t) => {
  if (!guard(t)) return;
  const r = await interactions.checkInteractions(pg, ['Excedrin', 'EXCEDRIN']);
  assert.strictEqual(r.entries.length, 1);
  assert.deepStrictEqual(r.sameIngredient, []);
});

// The drugs a US brand's live products contain, one string per product.
async function usProducts(brand) {
  const { rows } = await pool.query(
    `SELECT string_agg(d.drug_name, ' + ' ORDER BY d.drug_name) AS drugs
       FROM medguard.products p
       JOIN medguard.product_ingredients pi ON pi.product_id = p.product_id
       JOIN medguard.drugs d ON d.drug_id = pi.drug_id
      WHERE p.country_code = 'US' AND p.retired_at IS NULL AND lower(p.brand) = lower($1)
      GROUP BY p.product_id ORDER BY p.product_id`,
    [brand]
  );
  return rows.map((r) => r.drugs);
}

test('a US brand is the plain drug, never a route variant beside it', async (t) => {
  if (!guard(t)) return;
  // Decadron and Hemady are oral dexamethasone, and Benadryl-D's phenylephrine is the
  // systemic decongestant. They were mapped to the nasal and otic variants, which carry
  // none of the Major interactions, so Hemady + thalidomide came back as an all-clear.
  assert.deepStrictEqual(await usProducts('Decadron'), ['Dexamethasone']);
  assert.deepStrictEqual(await usProducts('Hemady'), ['Dexamethasone']);
  assert.deepStrictEqual(await usProducts('Benadryl-D Allergy and Sinus'), ['Diphenhydramine + Phenylephrine']);
});

test('a US brand whose ingredient DDInter holds only as variants is held back, and listed', async (t) => {
  if (!guard(t)) return;
  // NovoLog's insulin aspart is two DDInter drugs, (aspart) and (aspart protamine), and
  // RxNorm's ingredient does not say which. Unknown beats wrong.
  assert.deepStrictEqual(await usProducts('NovoLog'), []);
  const list = JSON.parse(fs.readFileSync(new URL('../db/data/ingredients-not-in-ddinter.json', import.meta.url), 'utf8'));
  const aspart = Object.entries(list.rxnorm)
    .find(([ingredient, { brands }]) => ingredient.startsWith('insulin aspart, human') && brands.includes('NovoLog'));
  assert.ok(aspart, 'NovoLog is listed under insulin aspart');
  assert.match(aspart[0], /only as route or form variants/);
});

test('two products under one brand are two entries, named apart, and both sources count', async (t) => {
  if (!guard(t)) return;
  // The US Norgesic (aspirin, caffeine, orphenadrine) and the Singapore one (paracetamol,
  // orphenadrine), both picked from the list. As one entry, the orphenadrine taken twice
  // vanished and the paracetamol + aspirin pair read as one product's own.
  // The Philippine Norgesic holds Singapore's set, so the two with different sets are
  // picked by country.
  const { rows } = await pool.query(
    `SELECT product_id FROM medguard.products
      WHERE lower(brand) = 'norgesic' AND retired_at IS NULL AND country_code IN ('US', 'SG')
      ORDER BY product_id`
  );
  assert.strictEqual(rows.length, 2, 'two Norgesic products, with different ingredients');
  const r = await interactions.checkInteractions(pg, [], rows.map((p) => p.product_id));
  const names = r.entries.map((e) => e.name);
  assert.strictEqual(new Set(names).size, 2, `entries named apart: ${names}`);
  assert.ok(names.every((n) => n.startsWith('Norgesic (')), names.join(', '));
  const orphenadrine = r.sameIngredient.find((s) => s.drug === 'Orphenadrine');
  assert.deepStrictEqual([...(orphenadrine?.entries ?? [])].sort(), [...names].sort());
  const cross = [...r.interactions, ...r.unpublished]
    .find((p) => [p.drug_1, p.drug_2].sort().join() === ['Acetaminophen', 'Acetylsalicylic acid'].join());
  if (cross) assert.ok(cross.between.length > 0, 'a pair across the two boxes is the reader\'s own');
});

test('a list asked for an ambiguous brand reports the ambiguity, not a missing drug', async (t) => {
  if (!guard(t)) return;
  const r = await interactions.listForDrug(pg, 'Norgesic');
  assert.deepStrictEqual(r.unresolved, []);
  assert.strictEqual(r.ambiguous.length, 1);
  const { candidates } = r.ambiguous[0];
  assert.strictEqual(candidates.length, 2);
  assert.ok(candidates.every((c) => c.brand === 'Norgesic' && c.ingredients.length > 1));
});

test('more than 60 ingredients is refused', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query('SELECT drug_name FROM medguard.drugs ORDER BY drug_id LIMIT 61');
  await assert.rejects(
    interactions.checkInteractions(pg, rows.map((r) => r.drug_name)),
    (err) => err.statusCode === 400
  );
});

test('a combination the PNDF lists is recorded by its ingredient set', async (t) => {
  if (!guard(t)) return;
  assert.ok(await count(
    `SELECT count(*) AS n FROM medguard.products p
       JOIN medguard.formulary_combinations f ON f.ingredient_key = p.ingredient_key
      WHERE p.country_code = 'US' AND lower(p.brand) = 'augmentin'
        AND f.country_code = 'PH' AND f.source = 'pndf'`) > 0,
  "the PNDF lists co-amoxiclav, which is exactly Augmentin's ingredient set");
});

test('brand coverage across the dataset stays above the level it was fixed to', async (t) => {
  if (!guard(t)) return;
  // A floor, not a target. Most drugs without brands genuinely have none in RxNorm, so
  // this cannot reach 100%; it exists to catch a regression that silently drops a third
  // of them again. Coverage is the share of drugs in at least one live product: 70.5%
  // measured on 2026-10-22 after the product imports (combination-products plan, Task 4),
  // so the floor sits five points under it; 70.2% once variant-only ingredients were held
  // back the same day. It read 77.9% as per-ingredient brand lists,
  // which counted every ingredient of a combination, partial combinations too (spec §5.1).
  // DDInter's website added 337 drugs on 2026-10-24, mostly vaccines, contrast agents and
  // newer medicines with few registered products, so the denominator grew faster than the
  // products: 65.3% measured then (1,487 of 2,276), and the floor sits two points under it.
  const { rows } = await pool.query(
    `SELECT (SELECT count(DISTINCT pi.drug_id) FROM medguard.product_ingredients pi
               JOIN medguard.products p ON p.product_id = pi.product_id AND p.retired_at IS NULL)::int AS covered,
            (SELECT count(*) FROM medguard.drugs)::int AS total`
  );
  const share = rows[0].covered / rows[0].total;
  assert.ok(share > 0.633, `brand coverage ${(share * 100).toFixed(1)}% is below the 63.3% floor`);
});

// ---------------------------------------------------------------------------
// Data quality invariants.
//
// These assert properties of the LOADED DATA rather than of the code, which is a
// different job from the tests above: a transform can be correct and still produce a
// bad table if the source changes shape. They are the pipeline's validation stage and
// run with every `npm test` that has a database. Each corresponds to a rule stated in
// docs/report/appendices/data-provenance.md.
// ---------------------------------------------------------------------------

async function count(sql, params) {
  const { rows } = await pool.query(sql, params);
  return Number(rows[0].n);
}

test('every interaction references drugs that exist', async (t) => {
  if (!guard(t)) return;
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.interactions i
       LEFT JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       LEFT JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE d1.drug_id IS NULL OR d2.drug_id IS NULL`), 0);
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.drug_classes c
       LEFT JOIN medguard.drugs d ON c.drug_id = d.drug_id
      WHERE d.drug_id IS NULL`), 0);
});

test('pair direction is normalised, and no pair is stored twice', async (t) => {
  if (!guard(t)) return;
  // The import orders each pair by drug_id so A-B and B-A collapse. If either check
  // fails, a lookup can return two rows for one pair that disagree with each other.
  assert.equal(await count(
    'SELECT count(*) AS n FROM medguard.interactions WHERE drug_id_1 > drug_id_2'), 0);
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.interactions a
       JOIN medguard.interactions b
         ON a.drug_id_1 = b.drug_id_2 AND a.drug_id_2 = b.drug_id_1`), 0);
});

test('severity is a function of level, everywhere', async (t) => {
  if (!guard(t)) return;
  // severity is derived from level and stored beside it, which is a deliberate
  // denormalisation. This is the check that keeps the two consistent: one level must
  // never map to two severities anywhere in the table.
  assert.equal(await count(
    `SELECT count(*) AS n FROM (
       SELECT level FROM medguard.interactions
        GROUP BY level HAVING count(DISTINCT severity) > 1) v`), 0);
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.interactions
      WHERE level IS NULL OR severity IS NULL
         OR severity NOT IN ('critical', 'caution')`), 0);
});

test('an ATC code always carries the same class name', async (t) => {
  if (!guard(t)) return;
  // class_name is stored per row rather than in its own table, so the same code
  // appearing under two names would be a genuine inconsistency rather than a variant.
  assert.equal(await count(
    `SELECT count(*) AS n FROM (
       SELECT atc_code FROM medguard.drug_classes
        GROUP BY atc_code HAVING count(DISTINCT class_name) > 1) v`), 0);
});

test('the display class on a drug is one it actually has', async (t) => {
  if (!guard(t)) return;
  // drugs.class_atc duplicates one row of drug_classes for display. It must not drift
  // into naming a class the drug does not carry.
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.drugs d
      WHERE d.class_atc IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM medguard.drug_classes c
                         WHERE c.drug_id = d.drug_id AND c.atc_code = d.class_atc)`), 0);
});

test('a drug is shown under its main class, not whichever sorts first', async (t) => {
  if (!guard(t)) return;
  // The public Compare page called ibuprofen (Advil) "Other cardiac preparations", its use
  // in closing a newborn's ductus arteriosus. A route variant shared its parent's classes
  // and showed the systemic one: topical lidocaine was an antiarrhythmic.
  const expected = {
    Ibuprofen: 'M01AE', // was C01EB, Other cardiac preparations
    Indomethacin: 'M01AB', // was C01EB
    Celecoxib: 'M01AH', // was L01XX, Other antineoplastic agents
    Terbinafine: 'D01BA', // was D01AE, Other antifungals for topical use
    'Lidocaine (topical)': 'D04AB', // was C01BB, Antiarrhythmics, class Ib
    'Timolol (ophthalmic)': 'S01ED', // was C07AA, the systemic beta blockers
    'Chloramphenicol (ophthalmic)': 'S01AA', // was G01AA, the gynaecological antibiotics
    'Budesonide (nasal)': 'R01AD', // was A07EA, intestinal corticosteroids
    // WHO's other "for topical use" groups are route groups too (2026-10-28).
    Dexamethasone: 'H02AB', // was C05AA, haemorrhoid preparations
    Diltiazem: 'C08DB', // was C05AE, a haemorrhoid muscle relaxant
    Procaine: 'N01BA', // was C05AD
    // A nasal variant keeps its nasal class, not the systemic decongestants' R01B.
    'Phenylephrine (nasal)': 'R01AA',
    // Not a catch-all to skip: the other class, V10XA, is iodine-131's.
    'Iobenguane (I-123)': 'V09IX',
    // A07EA is the gut's locally acting corticosteroids: every other systemic class comes
    // first (2026-11-01). Prednisone read as a gut steroid because A sorts before H.
    Prednisone: 'H02AB',
    Prednisolone: 'H02AB',
    Hydrocortisone: 'H02AB',
    Betamethasone: 'H02AB',
    Budesonide: 'R03BA',
    'Beclomethasone dipropionate': 'R03BA',
  };
  const { rows } = await pool.query(
    'SELECT drug_name, class_atc FROM medguard.drugs WHERE drug_name = ANY($1)',
    [Object.keys(expected)]
  );
  assert.equal(rows.length, Object.keys(expected).length, 'each name is a DDInter drug');
  for (const r of rows) assert.equal(r.class_atc, expected[r.drug_name], r.drug_name);
});

test('moving A07EA down the display order leaves duplications alone', async (t) => {
  if (!guard(t)) return;
  // A shared A07EA is still a shared class: display order is not duplication.
  const { duplications } = await interactions.checkInteractions(pg, ['Hydrocortisone', 'Budesonide']);
  assert.ok(duplications.map((d) => d.atc_code).includes('A07EA'), JSON.stringify(duplications));
});

// The old pair, drug_brands and drugs.brand_names, was pinned in both directions: a brand
// that resolved but never displayed, and one that displayed but no search could find.
// Products are the one brand store now, so the same two promises are made of them.
test('every product has at least one ingredient', async (t) => {
  if (!guard(t)) return;
  // A product with no ingredient would display as a brand of nothing.
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.products p
      WHERE NOT EXISTS (SELECT 1 FROM medguard.product_ingredients pi WHERE pi.product_id = p.product_id)`), 0);
});

test('every product brand resolves to its product', async (t) => {
  if (!guard(t)) return;
  // A brand on file that no lookup reaches would be shown, then not found: the user is told
  // the name exists and then told it does not. A typed name is a drug's own name first, so
  // a brand that is also one must be that drug alone. One batch through lookupNames, the
  // half of resolveEntries that maps each name to what it means.
  const { rows } = await pool.query(
    'SELECT product_id, lower(brand) AS name, ingredient_key FROM medguard.products WHERE retired_at IS NULL'
  );
  const { drugHits, groups } = await lookupNames(pg, [...new Set(rows.map((r) => r.name))]);
  const lost = rows.filter((r) => (drugHits.has(r.name)
    ? !drugHits.get(r.name).some((d) => String(d.drug_id) === r.ingredient_key)
    : !(groups.get(r.name) ?? []).some((s) => s.key === r.ingredient_key)));
  assert.deepEqual(lost.slice(0, 5), [], `${lost.length} product(s) that no lookup of their brand reaches`);
});

test('the old brand columns are gone', async (t) => {
  if (!guard(t)) return;
  // Products are the only brand store (combination-products plan, Task 14). A second copy
  // would be a resolution cache that can disagree with what search and the check read.
  assert.equal(await count(
    `SELECT count(*) AS n FROM information_schema.tables
      WHERE table_schema = 'medguard' AND table_name = 'drug_brands'`), 0);
  assert.equal(await count(
    `SELECT count(*) AS n FROM information_schema.columns
      WHERE table_schema = 'medguard' AND table_name = 'drugs' AND column_name = 'brand_names'`), 0);
});

test('products and their ingredients agree on the ingredient key', async (t) => {
  if (!guard(t)) return;
  // products.ingredient_key duplicates product_ingredients so a product can be compared
  // and kept stable across imports without a join. A denormalisation needs its check.
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.products p
      WHERE p.ingredient_key IS DISTINCT FROM (
        SELECT string_agg(pi.drug_id::text, '+' ORDER BY pi.drug_id)
          FROM medguard.product_ingredients pi WHERE pi.product_id = p.product_id)`), 0);
});

test('drug names are unique even ignoring case', async (t) => {
  if (!guard(t)) return;
  // Resolution is case-insensitive, so two rows differing only in case would make a
  // lookup non-deterministic.
  assert.equal(await count(
    `SELECT count(*) AS n FROM (
       SELECT lower(drug_name) FROM medguard.drugs
        GROUP BY 1 HAVING count(*) > 1) v`), 0);
});

test('two different drugs never share a generic name', async (t) => {
  if (!guard(t)) return;
  // Resolution matches generic_name, so a generic two drugs share makes one typed name
  // resolve to both. That is how "esomeprazole" reached Omeprazole. A route variant shares
  // its parent's on purpose: "Acyclovir (topical)" is acyclovir. One known exception:
  // RxNorm has no concept for estrone sulfate, so it resolves to estrone, what the body
  // converts it to; typing "estrone" matching both is the cautious direction.
  // DDInter's website lists some substances under several ids of its own, and MedGuard keeps
  // each id as a drug (2026-10-24): two Ga-68 gozetotide entries, two Phuket influenza B
  // antigens, and tozinameran by age band beside Pfizer-BioNTech's. A name reaching each of
  // them checks every row DDInter holds for that substance.
  const allowed = new Set(['estrone', 'gallium ga-68 gozetotide', 'influenza b virus b/phuket/3073/2013 antigen',
    'sars-cov-2 (covid-19) vaccine, mrna-bnt162b2']);
  const { rows } = await pool.query(String.raw`
    SELECT lower(generic_name) AS generic, array_agg(drug_name ORDER BY drug_name) AS drugs
      FROM medguard.drugs
     WHERE generic_name IS NOT NULL
     GROUP BY 1
    HAVING count(DISTINCT lower(regexp_replace(drug_name, '\s*\([^()]*\)\s*$', ''))) > 1`);
  assert.deepEqual(rows.filter((r) => !allowed.has(r.generic)), []);
});

// ---------------------------------------------------------------------------
// The third negative: absence that carries no information.
//
// DDInter publishes no bulk file for ATC C, G, J, M, N or S. Its website answers for every
// drug, and since 2026-10-24 MedGuard holds what it says (drugs.interactions_complete), so
// a pair is "not checkable" only when both drugs sit wholly inside those six categories AND
// the website could not answer for either. Reporting that absence as an all-clear is the
// same class of error as reporting an unresolved name as compatible.
// ---------------------------------------------------------------------------

test('digoxin and amiodarone are a finding now, not a gap', async (t) => {
  if (!guard(t)) return;
  // Both cardiovascular (C01): once the worked example of the gap. The website holds the
  // pair, at Major.
  const check = await interactions.checkInteractions(pg, ['Digoxin', 'Amiodarone']);
  assert.deepEqual(check.unresolved, []);
  assert.equal(check.interactions.length, 1);
  assert.deepEqual(check.unpublished, []);
});

test('an absence the source COULD have published is left alone', async (t) => {
  if (!guard(t)) return;
  // Warfarin is B01 and aspirin A01/B01, both published, so their pair is a real
  // finding and must not acquire the caveat. Without this the flag would spread to
  // every empty result and mean nothing.
  const check = await interactions.checkInteractions(pg, ['Warfarin', 'Acetylsalicylic acid']);
  assert.equal(check.interactions.length, 1);
  assert.deepEqual(check.unpublished, [], 'a published pair with a row is not a gap');

  const published = await interactions.checkInteractions(pg, ['Warfarin', 'Theophylline']);
  assert.deepEqual(published.unresolved, []);
  assert.deepEqual(published.unpublished, [],
    'B01 + R03 are both published: an empty result here is a genuine finding');
});

// Two drugs whose every class is unpublished and with no row between them, made uncovered
// inside a transaction that is rolled back: the website answered for every drug, so the
// rule can only be exercised by pretending it had not.
async function withUncoveredPair(fn) {
  const admin = new Pool(adminPoolConfig());
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    const { rows: [pair] } = await client.query(
      `WITH gap AS (
         SELECT d.drug_id, d.drug_name FROM medguard.drugs d
           JOIN medguard.drug_classes dc ON dc.drug_id = d.drug_id
          WHERE dc.atc_code IS NOT NULL
          GROUP BY d.drug_id, d.drug_name
         HAVING bool_and(left(dc.atc_code, 1) = ANY($1)))
       SELECT a.drug_name AS a, b.drug_name AS b, a.drug_id AS ia, b.drug_id AS ib
         FROM gap a JOIN gap b ON a.drug_id < b.drug_id
        WHERE NOT EXISTS (SELECT 1 FROM medguard.interactions i
                           WHERE (i.drug_id_1, i.drug_id_2) IN ((a.drug_id, b.drug_id), (b.drug_id, a.drug_id)))
        ORDER BY a.drug_name, b.drug_name LIMIT 1`, [classes.UNPUBLISHED_ATC]);
    assert.ok(pair, 'expected two unpublished-category drugs with no row between them');
    await client.query('UPDATE medguard.drugs SET interactions_complete = false WHERE drug_id = ANY($1)', [[pair.ia, pair.ib]]);
    await fn({ query: (t2, p2) => client.query(t2, p2) }, pair);
  } finally {
    await client.query('ROLLBACK');
    client.release();
    await admin.end();
  }
}

test('a drug the site could not answer still flags its pairs', async (t) => {
  if (!guard(t)) return;
  let names;
  await withUncoveredPair(async (db, pair) => {
    names = [pair.a, pair.b];
    const check = await interactions.checkInteractions(db, names);
    assert.deepEqual(check.interactions, []);
    assert.equal(check.unpublished.length, 1, 'no source could have held this pair');
  });
  // The same pair, covered: the website answered for both, so the empty result is a finding.
  assert.deepEqual((await interactions.checkInteractions(pg, names)).unpublished, []);
  const none = (await pool.query('SELECT count(*)::int AS n FROM medguard.drugs WHERE NOT interactions_complete')).rows[0].n;
  assert.equal(none, 0, 'the website answered for every drug (2026-10-24)');
});

test('the third negative carries no severity, like a duplication', async (t) => {
  if (!guard(t)) return;
  // It is a statement about the SOURCE, not about the drugs. The moment it carries a
  // grade it becomes a severity this project did not look up.
  await withUncoveredPair(async (db, pair) => {
    const { unpublished } = await interactions.checkInteractions(db, [pair.a, pair.b]);
    assert.equal(unpublished.length, 1);
    // `between` and `inside` say which entered medicines brought the pair together; they
    // are attribution, not a grade (src/services/attribution.js).
    for (const row of unpublished) assert.deepEqual(Object.keys(row).sort(), ['between', 'drug_1', 'drug_2', 'inside']);
  });
});

test('the unpublished set is the complement of the eight files, not a remembered list', async (t) => {
  if (!guard(t)) return;
  // The list was once written as C, J, M, N, naming the categories that came to mind
  // instead of subtracting the eight file names from the fourteen ATC letters, and
  // ciprofloxacin + tizanidine (contraindicated) went unflagged. DDInter's website holds
  // that pair, at Major (db/data/ddinter/site-pairs.csv), so it is a finding now.
  const check = await interactions.checkInteractions(pg, ['Ciprofloxacin', 'Tizanidine']);
  assert.deepEqual(check.unresolved, []);
  assert.deepEqual(check.interactions.map((r) => r.level), ['Major']);
  assert.deepEqual(check.unpublished, []);

  // And the set itself, stated once so a future edit cannot quietly shrink it.
  assert.deepEqual([...classes.UNPUBLISHED_ATC].sort(), ['C', 'G', 'J', 'M', 'N', 'S']);
});

// ---------------------------------------------------------------------------
// The Philippine National Drug Formulary (db/import-pndf.js).
//
// A flag is a statement about a medicine, so a flag on the wrong drug is the failure
// that matters: a route variant, another salt form, or an ingredient the formulary
// lists only inside a combination.
// ---------------------------------------------------------------------------

async function flagged(names, source = 'pndf') {
  const { rows } = await pool.query(
    `SELECT d.drug_name FROM medguard.drug_formulary f JOIN medguard.drugs d USING (drug_id)
      WHERE f.country_code = 'PH' AND f.source = $2 AND d.drug_name = ANY($1)
      ORDER BY 1`,
    [names, source]
  );
  return rows.map((r) => r.drug_name);
}

test('a medicine the PNDF lists is flagged, whichever of its names the PNDF uses', async (t) => {
  if (!guard(t)) return;
  // Paracetamol is an alias of Acetaminophen, "Lithium (as Carbonate)" a salt form,
  // Suxamethonium reaches Succinylcholine through the PNDF's other-names column, and
  // "Propylthiouracyl" is the PNDF's own misspelling.
  const expected = ['Acetaminophen', 'Dexamethasone', 'Lithium carbonate', 'Propylthiouracil', 'Succinylcholine'];
  assert.deepEqual(await flagged(expected), expected);
});

test('the formulary flags what it lists, never a neighbour of it', async (t) => {
  if (!guard(t)) return;
  assert.deepEqual(await flagged([
    'Dexamethasone (nasal)', // a route variant that shares the generic
    'Isosorbide', // the parent nitrate; the PNDF lists isosorbide mononitrate
    'Clavulanic acid', // listed only inside co-amoxiclav
    'Trimethoprim', // only inside co-trimoxazole
    'Somatotropin', // the PNDF lists somatostatin
    'Sildenafil', // not listed at all
  ]), []);
});

test('a PNDF name in another spelling finds its medicine, and the medicine is flagged', async (t) => {
  if (!guard(t)) return;
  // The PNDF's names, confirmed by RxNorm and seeded from db/data/pndf-aliases.json.
  for (const [name, drug] of [['Calcium Folinate', 'Leucovorin'], ['Aciclovir', 'Acyclovir'], ['Sodium Valproate', 'Valproic acid']]) {
    const [hit] = await drugs.searchDrugs(pg, name, 5);
    assert.equal(hit.drug_name, drug, `${name} should find ${drug}`);
    assert.equal(hit.matched_alias, name);
  }
  const expected = ['Acyclovir', 'Leucovorin', 'Valproic acid'];
  assert.deepEqual(await flagged(expected), expected);
});

test('no misspelling from the release is a name anywhere', async (t) => {
  if (!guard(t)) return;
  for (const wrong of Object.keys(CORRECTIONS)) {
    const { unresolved } = await interactions.checkInteractions(pg, [wrong, 'Warfarin']);
    assert.ok(unresolved.includes(wrong), `"${wrong}" resolves to a drug`);
  }
});

test('a look-alike never takes another medicine\'s PNDF name', async (t) => {
  if (!guard(t)) return;
  // Butylscopolamine is not scopolamine, the enanthate is not the acetate, and the PNDF
  // does not say which asparaginase it means.
  for (const name of ['Hyoscine N-Butyl Bromide', 'Medroxyprogesterone Enanthate', 'Asparaginase']) {
    const { unresolved } = await interactions.checkInteractions(pg, [name, 'Warfarin']);
    assert.ok(unresolved.includes(name), `"${name}" resolves to a drug`);
  }
});

test('the public profile names the formularies that list a medicine, and only those', async (t) => {
  if (!guard(t)) return;
  // Looked up by a brand, as on Compare: Biogesic is acetaminophen, in both lists.
  assert.deepEqual((await drugs.getPublicProfile(pg, { name: 'Biogesic' })).formularies, ['pndf', 'pndf-2022-11']);
  assert.deepEqual((await drugs.getPublicProfile(pg, { name: 'Sildenafil' })).formularies, []);
});

// The November 2022 list, a second source read from its PDF (db/pndf-2022-extract.js).
test('the November 2022 list flags what it lists, by the same rules as the 2026 release', async (t) => {
  if (!guard(t)) return;
  // Paracetamol is in both lists; "Isosorbide-5-Mononitrate" is the mononitrate, never the
  // parent nitrate; Chlorphenamine reaches Chlorpheniramine as the 2026 name does.
  assert.deepEqual(await flagged(['Acetaminophen', 'Isosorbide mononitrate', 'Chlorpheniramine'], 'pndf-2022-11'), [
    'Acetaminophen', 'Chlorpheniramine', 'Isosorbide mononitrate',
  ]);
  assert.deepEqual(await flagged(['Acetaminophen'], 'pndf'), ['Acetaminophen']);
  assert.deepEqual(await flagged([
    'Isosorbide', // the parent nitrate
    'Scopolamine', // 2022 lists hyoscine butylbromide, another moiety
    'Clavulanic acid', // only inside co-amoxiclav
    'Dexamethasone (nasal)', // 2022 gives no routes, so no route variant is listed
    'Sildenafil', // not listed
  ], 'pndf-2022-11'), []);
  // A combination is listed by its whole ingredient set, as in 2026: co-amoxiclav.
  const { rows: sets } = await pool.query(
    "SELECT name FROM medguard.formulary_combinations WHERE source = 'pndf-2022-11' AND name = 'Co-Amoxiclav'"
  );
  assert.equal(sets.length, 1);
});

// Every drug the 2022 list matches is also in the 2026 release (measured 2026-10-30), so this
// guards a future change rather than a case the data holds today.
test('the November 2022 list adds no class: every class from the PNDF is on a drug the 2026 release lists', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT d.drug_name FROM medguard.drug_classes c JOIN medguard.drugs d USING (drug_id)
      WHERE c.source = 'PNDF'
        AND NOT EXISTS (SELECT 1 FROM medguard.drug_formulary f WHERE f.drug_id = c.drug_id AND f.source = 'pndf')`
  );
  assert.deepEqual(rows.map((r) => r.drug_name), []);
});

// Each edition's names and its source document, for the Formulary page
// (docs/audit/2026-10-31-formulary-record-spec.md §2-3).
test('the formulary keeps its editions, latest first, each naming its source document', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    "SELECT source, label, title, url FROM medguard.formulary_editions WHERE country_code = 'PH' ORDER BY as_of DESC"
  );
  assert.deepStrictEqual(rows, [
    { source: 'pndf', label: 'September 2026', title: 'PNDF Data Release (September 2026)', url: null },
    {
      source: 'pndf-2022-11', label: 'November 2022',
      title: 'Philippine National Formulary Essential Medicines List, 8th edition (as of November 02, 2022)',
      url: 'https://www.philhealth.gov.ph/partners/providers/pdf/PNF-EML_11022022.pdf',
    },
  ]);
});

test('each edition lists its names as written, each with the drug it matched', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT n.source, n.name, d.drug_name, n.parts FROM medguard.formulary_names n
       LEFT JOIN medguard.drugs d USING (drug_id) WHERE n.country_code = 'PH'`
  );
  const of = (source, name) => rows.find((r) => r.source === source && r.name === name);
  for (const source of ['pndf', 'pndf-2022-11']) assert.strictEqual(of(source, 'Paracetamol')?.drug_name, 'Acetaminophen', source);
  // A 2022 name that matched nothing is still listed, with no drug.
  assert.ok(of('pndf-2022-11', 'Calcium'), 'the 2022 list names Calcium');
  assert.strictEqual(of('pndf-2022-11', 'Calcium').drug_name, null);
  // A combination keeps each part's own drug: co-amoxiclav.
  const { rows: ids } = await pool.query(
    "SELECT drug_id FROM medguard.drugs WHERE drug_name IN ('Amoxicillin', 'Clavulanic acid')"
  );
  assert.ok(rows.some((r) => r.source === 'pndf' && r.parts
    && ids.every(({ drug_id }) => r.parts.some((p) => p.drugId === drug_id))), 'co-amoxiclav with both drugs');
  // As db:pndf prints them (2026-10-31).
  assert.strictEqual(rows.filter((r) => r.source === 'pndf').length, 722);
  assert.strictEqual(rows.filter((r) => r.source === 'pndf-2022-11').length, 641);
});

test('every drug an edition name matched is listed by that edition', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT n.source, n.name FROM medguard.formulary_names n
      WHERE n.drug_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM medguard.drug_formulary f WHERE f.drug_id = n.drug_id AND f.source = n.source)`
  );
  assert.deepStrictEqual(rows, []);
});

test('no stored formulary name holds a spelling CORRECTIONS replaces', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query('SELECT name FROM medguard.formulary_names');
  // A key its own correction contains ("Petroleum", "Lumefantrin") cannot be told from it.
  const typos = Object.entries(CORRECTIONS)
    .filter(([k, v]) => !v.toLowerCase().includes(k.toLowerCase())).map(([k]) => k.toLowerCase());
  assert.deepStrictEqual(rows.filter((r) => typos.some((k) => r.name.toLowerCase().includes(k))), []);
});

// The medicines DOH circulars added, read by hand (db/data/pndf-changes.json): each is a dated
// claim on a medicine's page, so the record and the two editions must agree.
test('every medicine a recorded circular added is a name in the September 2026 edition', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT a.circular, a.name FROM medguard.formulary_additions a
      WHERE NOT EXISTS (SELECT 1 FROM medguard.formulary_names n
                         WHERE n.source = 'pndf' AND n.name = a.name)`
  );
  assert.deepStrictEqual(rows, []);
  const { changes } = JSON.parse(fs.readFileSync(new URL('../db/data/pndf-changes.json', import.meta.url), 'utf8'));
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM medguard.formulary_additions');
  assert.strictEqual(n, changes.flatMap((c) => c.added).length);
});

test('a drug a recorded circular added is listed by pndf and not by pndf-2022-11', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT d.drug_name,
            EXISTS (SELECT 1 FROM medguard.drug_formulary f WHERE f.drug_id = n.drug_id AND f.source = 'pndf') AS now,
            EXISTS (SELECT 1 FROM medguard.drug_formulary f WHERE f.drug_id = n.drug_id AND f.source = 'pndf-2022-11') AS then
       FROM medguard.formulary_additions a
       JOIN medguard.formulary_names n USING (country_code, source, name)
       JOIN medguard.drugs d ON d.drug_id = n.drug_id`
  );
  assert.ok(rows.length >= 18, `${rows.length} recorded drugs`);
  assert.deepStrictEqual(rows.filter((r) => !r.now || r.then), []);
});

test('every recorded circular has a date, a link and at least one medicine', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT c.circular FROM medguard.formulary_changes c
      WHERE c.issued IS NULL OR c.url !~ '^https://'
         OR NOT EXISTS (SELECT 1 FROM medguard.formulary_additions a WHERE a.circular = c.circular)`
  );
  assert.deepStrictEqual(rows, []);
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM medguard.formulary_changes');
  assert.ok(n > 0, 'circulars are recorded');
});

// The formulary's public route and the medicine page's record, through the routes themselves:
// a field the response schema does not name is stripped silently, so the service alone proves
// nothing about what the website receives. On the API's own login.
const publicApp = () => {
  const app = Fastify();
  app.decorate('pg', { query: (text, params) => pool.query(text, params) });
  app.register(errorHandler);
  app.register(medicinesRoutes);
  app.register(formularyRoutes);
  return app;
};
const getData = async (app, url) => {
  const res = await app.inject({ url });
  assert.strictEqual(res.statusCode, 200, `${url}: ${res.payload}`);
  return JSON.parse(res.payload).data;
};
const recordedChanges = () => JSON.parse(fs.readFileSync(new URL('../db/data/pndf-changes.json', import.meta.url), 'utf8')).changes;

test('formulary.js never reads interactions', () => {
  const src = fs.readFileSync(new URL('../src/services/formulary.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /medguard\.interactions|(FROM|JOIN)\s+interactions\b/i);
});

test("the formulary route lists the editions latest first, the changes newest first, and the chosen edition's names", async (t) => {
  if (!guard(t)) return;
  const app = publicApp();
  const latest = await getData(app, '/api/public/formulary');
  assert.strictEqual(latest.edition, 'pndf');
  assert.deepStrictEqual(latest.editions.map((e) => e.label), ['September 2026', 'November 2022']);
  const issued = latest.changes.map((c) => c.issued);
  assert.deepStrictEqual(issued, [...issued].sort().reverse());
  assert.strictEqual(latest.changes.length, recordedChanges().length);
  assert.strictEqual(latest.names.find((n) => n.name === 'Paracetamol').drugName, 'Acetaminophen');
  assert.strictEqual(latest.names.find((n) => n.name === 'Dapagliflozin').added, '2023-04-11');
  assert.strictEqual(latest.names.find((n) => n.name === 'Paracetamol').added, null);
  const coAmoxiclav = latest.names.find((n) => n.parts?.some((p) => p.drugName === 'Clavulanic acid'));
  assert.ok(coAmoxiclav.parts.some((p) => p.drugName === 'Amoxicillin'), JSON.stringify(coAmoxiclav));
  const old = await getData(app, '/api/public/formulary?edition=pndf-2022-11');
  assert.strictEqual(old.edition, 'pndf-2022-11');
  assert.ok(old.names.some((n) => n.name === 'Calcium' && n.drugName === null && n.parts === null));
  assert.ok(old.names.every((n) => n.added === null));
  assert.deepStrictEqual(old.changes, latest.changes, 'the changes are the same whichever edition is picked');
  await app.close();
});

// node-postgres reads a DATE as a local-time Date: in Manila, 11 April would arrive as the 10th.
test("a circular's date reaches the website as printed", async (t) => {
  if (!guard(t)) return;
  const app = publicApp();
  const { changes } = await getData(app, '/api/public/formulary');
  for (const c of recordedChanges()) assert.strictEqual(changes.find((x) => x.circular === c.circular)?.issued, c.issued, c.circular);
  await app.close();
});

test('an unknown formulary edition is not found', async (t) => {
  if (!guard(t)) return;
  const app = publicApp();
  const res = await app.inject({ url: '/api/public/formulary?edition=pndf-1999' });
  assert.strictEqual(res.statusCode, 404);
  assert.strictEqual(JSON.parse(res.payload).error, 'No such formulary edition');
  await app.close();
});

test('a medicine page carries its formulary record through the route', async (t) => {
  if (!guard(t)) return;
  const app = publicApp();
  assert.deepStrictEqual((await getData(app, '/api/public/medicines/acetaminophen')).formularyRecord, {
    editions: [{ source: 'pndf-2022-11', label: 'November 2022' }, { source: 'pndf', label: 'September 2026' }],
    added: null,
  });
  const dc = recordedChanges().find((c) => c.circular === 'DC 2023-0169');
  assert.deepStrictEqual((await getData(app, '/api/public/medicines/dapagliflozin')).formularyRecord, {
    editions: [{ source: 'pndf', label: 'September 2026' }],
    added: { circular: 'DC 2023-0169', issued: dc.issued, url: dc.url },
  });
  assert.deepStrictEqual((await getData(app, '/api/public/medicines/sildenafil')).formularyRecord, { editions: [], added: null });
  await app.close();
});

test('db:pndf --dry-run reports the November 2022 list and writes nothing', async (t) => {
  if (!guard(t)) return;
  const count = async () => (await pool.query(
    `SELECT (SELECT count(*) FROM medguard.drug_formulary)::int AS f,
            (SELECT count(*) FROM medguard.formulary_combinations)::int AS c,
            (SELECT count(*) FROM medguard.drug_classes)::int AS k`
  )).rows[0];
  const before = await count();
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../db/import-pndf.js', import.meta.url)), '--dry-run'], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /November 2022: \d+ drugs, \d+ combination sets, \d+ unmatched/);
  assert.deepEqual(await count(), before);
});

test('the PNDF classes a drug that had no class, and never adds to one that had', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(
    `SELECT d.drug_name, c.atc_code, d.class_atc
       FROM medguard.drug_classes c JOIN medguard.drugs d USING (drug_id)
      WHERE c.source = 'PNDF' AND d.drug_name = ANY($1) ORDER BY 1`,
    [['Mycophenolate mofetil', 'Vasopressin']]
  );
  assert.deepEqual(rows, [
    { drug_name: 'Mycophenolate mofetil', atc_code: 'L04AA', class_atc: 'L04AA' },
    { drug_name: 'Vasopressin', atc_code: 'H01BA', class_atc: 'H01BA' },
  ]);
  assert.equal(await count(
    `SELECT count(*) AS n FROM medguard.drug_classes p
      WHERE p.source = 'PNDF'
        AND EXISTS (SELECT 1 FROM medguard.drug_classes r
                     WHERE r.drug_id = p.drug_id AND r.source <> 'PNDF')`), 0);
});

// ---------- presentations: strength, form and route (data-completion spec §6.4) ----------

test('Biogesic IV is an infusion, and Biogesic a tablet', async (t) => {
  if (!guard(t)) return;
  // Through the real public route and its schema, which would drop an undeclared field.
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: '/api/public/drugs?q=Biogesic&limit=20' });
  await app.close();
  assert.strictEqual(res.statusCode, 200);
  const rows = JSON.parse(res.payload).data;
  const iv = rows.find((r) => r.brand === 'Biogesic IV');
  assert.ok(iv?.presentations.some((p) => p.dosage_form === 'solution' && p.route === 'parenteral' && /infusion/i.test(p.label)), JSON.stringify(iv));
  const plain = rows.find((r) => r.brand === 'Biogesic');
  assert.ok(plain?.presentations.some((p) => p.dosage_form === 'tablet' && p.route === 'oral'), JSON.stringify(plain));
  const b325 = rows.find((r) => r.brand === 'Biogesic 325');
  assert.ok(b325?.presentations.some((p) => p.label === '325 mg Tablet'), JSON.stringify(b325));
});

test('Panadol by product id lists its Singapore and US forms', async (t) => {
  if (!guard(t)) return;
  const { rows: ids } = await pool.query(
    `SELECT product_id FROM medguard.products
      WHERE lower(brand) = 'panadol' AND ingredient_key = (SELECT drug_id::text FROM medguard.drugs WHERE drug_name = 'Acetaminophen')
        AND retired_at IS NULL ORDER BY country_code`);
  assert.strictEqual(ids.length, 2, 'one Panadol each in Singapore and the US');
  // Whichever country's product was picked, the profile speaks for the brand in both.
  for (const { product_id: productId } of ids) {
    const profile = await drugs.getPublicProfile(pg, { productId });
    assert.deepStrictEqual(profile.countryCodes, ['SG', 'US']);
    const sg = profile.presentations.find((p) => p.country === 'SG' && p.label === '500 mg tablet');
    assert.deepStrictEqual(sg?.strengths, [{ ingredient: 'acetaminophen', strength: '500 mg' }]);
    assert.ok(profile.presentations.some((p) => p.country === 'US' && p.dosage_form === 'solution' && p.route === 'oral'),
      JSON.stringify(profile.presentations));
  }
  // And through the route, whose response schema would drop a field it does not declare.
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: `/api/public/products/${ids[0].product_id}` });
  await app.close();
  const { data } = JSON.parse(res.payload);
  assert.deepStrictEqual(data.countryCodes, ['SG', 'US']);
  assert.ok(data.presentations.some((p) => p.country === 'SG' && p.strengths?.[0]?.strength === '500 mg'));
});

test('a one-ingredient product carries its brand, where Compare reads a release named only there', async (t) => {
  if (!guard(t)) return;
  const { rows: [{ product_id: id }] } = await pool.query(
    "SELECT product_id FROM medguard.products WHERE brand = 'Tegretol CR 200' AND country_code = 'SG' AND retired_at IS NULL");
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: `/api/public/products/${id}` });
  await app.close();
  const { data } = JSON.parse(res.payload);
  assert.deepStrictEqual([data.kind, data.brand], ['drug', 'Tegretol CR 200']);
});

test("a product's profile lists every registration of its brand, dated by the register", async (t) => {
  if (!guard(t)) return;
  const { rows: [{ product_id: id }] } = await pool.query(
    "SELECT product_id FROM medguard.products WHERE brand = 'Artol' AND country_code = 'PH' AND retired_at IS NULL");
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: `/api/public/products/${id}` });
  await app.close();
  const { data } = JSON.parse(res.payload);
  assert.ok(data.registrations.length >= 2, JSON.stringify(data.registrations));
  assert.deepStrictEqual(data.registrations.map((r) => r.ref), [...data.registrations.map((r) => r.ref)].sort());
  for (const r of data.registrations) {
    assert.strictEqual(r.kind, 'fda-ph');
    // Which box it is, as the register wrote it ("100 mg Tablet").
    assert.match(r.presentation, /\d.*(Tablet|Capsule)/i, r.ref);
    assert.match(r.issued, /^\d{4}-\d\d-\d\d$/, r.ref);
    assert.match(r.expires, /^\d{4}-\d\d-\d\d$/, r.ref);
    assert.ok('leaflets' in r && 'manufacturerCountry' in r, r.ref);
  }
  const { harvested } = JSON.parse(fs.readFileSync(new URL('../db/data/phfda-products.json', import.meta.url), 'utf8'));
  assert.strictEqual(data.registerDate, harvested);
});

test("a brand string shared by different medicines lists the others, each with its own ingredients", async (t) => {
  if (!guard(t)) return;
  // Levitra is levetiracetam in the Philippines and vardenafil in the US.
  const { rows: [ph] } = await pool.query(
    "SELECT product_id FROM medguard.products WHERE brand = 'Levitra' AND country_code = 'PH' AND retired_at IS NULL");
  const { rows: [us] } = await pool.query(
    "SELECT product_id FROM medguard.products WHERE brand = 'Levitra' AND country_code = 'US' AND retired_at IS NULL");
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: `/api/public/products/${ph.product_id}` });
  await app.close();
  const { data } = JSON.parse(res.payload);
  assert.deepStrictEqual(data.sameBrand, [{ productId: us.product_id, countryCodes: ['US'], ingredients: ['Vardenafil'] }]);
  // A US product has no register date: RxNorm is not a register.
  const usProfile = await drugs.getPublicProfile(pg, { productId: us.product_id });
  assert.strictEqual(usProfile.registerDate, null);
  assert.ok(usProfile.registrations.every((r) => r.kind === 'rxnorm'), JSON.stringify(usProfile.registrations));
});

// The US label facts (docs/audit/2026-10-29-us-labels-plan.md, Task 2), from the committed
// openFDA harvest: a US product's own label, and a medicine's boxed warning from its
// single-ingredient US products only.
const productOf = async (brand, country) => (await pool.query(
  'SELECT product_id FROM medguard.products WHERE brand = $1 AND country_code = $2 AND retired_at IS NULL',
  [brand, country])).rows[0].product_id;

test("a US product carries its own label's boxed warning and storage, through the public route", async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const { usLabel } = await getData(app, `/api/public/products/${await productOf('Jantoven', 'US')}`);
  await app.close();
  assert.ok(usLabel.boxedWarning.startsWith('WARNING: BLEEDING RISK'), usLabel.boxedWarning);
  assert.ok(usLabel.storage, 'Jantoven states its storage');
  assert.match(usLabel.effective, /^\d{4}-\d\d-\d\d$/);
  assert.match(usLabel.setId, /^[0-9a-f-]{36}$/);
});

test('a Philippine product never carries a US label, even under a brand the US also lists', async (t) => {
  if (!guard(t)) return;
  // Coumadin is registered in the Philippines and is a US product with the same ingredient.
  const app = buildApp((text, params) => pool.query(text, params));
  const data = await getData(app, `/api/public/products/${await productOf('Coumadin', 'PH')}`);
  await app.close();
  assert.ok(data.countryCodes.includes('US'), 'Coumadin is on record in the US too');
  assert.strictEqual(data.usLabel, null);
  assert.strictEqual((await drugs.getPublicProfile(pg, { productId: await productOf('Warik', 'PH') })).usLabel, null);
});

test("a medicine's US boxed warning is its single-ingredient US products' latest, through the public route", async (t) => {
  if (!guard(t)) return;
  const app = publicApp();
  const { usBoxedWarning } = await getData(app, '/api/public/medicines/warfarin');
  await app.close();
  assert.ok(usBoxedWarning.text.startsWith('WARNING: BLEEDING RISK'), usBoxedWarning.text);
  const { rows } = await pool.query(
    `SELECT l.set_id, l.effective::text AS effective FROM medguard.us_labels l
       JOIN medguard.product_labels pl USING (set_id) JOIN medguard.products p USING (product_id)
       JOIN medguard.drugs d ON d.drug_id::text = p.ingredient_key
      WHERE d.drug_name = 'Warfarin' AND p.country_code = 'US' AND p.retired_at IS NULL AND l.boxed_warning IS NOT NULL
      ORDER BY l.effective DESC, l.set_id LIMIT 1`);
  assert.deepStrictEqual([usBoxedWarning.setId, usBoxedWarning.effective], [rows[0].set_id, rows[0].effective]);
});

test("a combination's boxed warning never reaches a single ingredient's medicine page", async (t) => {
  if (!guard(t)) return;
  // Every drug whose US boxed warnings are all on combination labels: none may show one.
  const { rows } = await pool.query(
    `SELECT d.drug_name FROM medguard.drugs d
      WHERE EXISTS (SELECT 1 FROM medguard.product_ingredients pi JOIN medguard.products p USING (product_id)
                      JOIN medguard.product_labels pl USING (product_id) JOIN medguard.us_labels l USING (set_id)
                     WHERE pi.drug_id = d.drug_id AND p.ingredient_key <> d.drug_id::text AND l.boxed_warning IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM medguard.products p JOIN medguard.product_labels pl USING (product_id)
                          JOIN medguard.us_labels l USING (set_id)
                         WHERE p.ingredient_key = d.drug_id::text AND l.boxed_warning IS NOT NULL)
        AND d.drug_name NOT LIKE '%(%'
      ORDER BY d.drug_name LIMIT 5`);
  assert.ok(rows.length, 'some medicine has a boxed warning only on combination labels');
  for (const { drug_name: name } of rows) {
    const m = await getMedicine(pg, name);
    if (m) assert.strictEqual(m.usBoxedWarning, null, name);
  }
});

test("a product with several labels shows its latest, and each label's text is as the file has it", async (t) => {
  if (!guard(t)) return;
  const { rows: [many] } = await pool.query(
    `SELECT pl.product_id FROM medguard.product_labels pl GROUP BY 1 HAVING count(*) > 2 ORDER BY count(*) DESC, 1 LIMIT 1`);
  const { usLabel } = await drugs.getPublicProfile(pg, { productId: many.product_id });
  const { rows } = await pool.query(
    `SELECT l.set_id FROM medguard.product_labels pl JOIN medguard.us_labels l USING (set_id)
      WHERE pl.product_id = $1 ORDER BY l.effective DESC, l.set_id LIMIT 1`, [many.product_id]);
  assert.strictEqual(usLabel.setId, rows[0].set_id);
  const { labels } = JSON.parse(fs.readFileSync(new URL('../db/data/openfda-labels.json', import.meta.url), 'utf8'));
  const label = labels.find((l) => l.setId === usLabel.setId);
  assert.deepStrictEqual([usLabel.boxedWarning, usLabel.storage, usLabel.effective], [label.boxedWarning, label.storage, label.effective]);
});

test('drugs.js never reads interactions', () => {
  const src = fs.readFileSync(new URL('../src/services/drugs.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /medguard\.interactions|(FROM|JOIN)\s+interactions\b/i);
});

test("the public drug profile lists each country's products with their forms", async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: '/api/public/drugs/Acetaminophen' });
  await app.close();
  const ph = JSON.parse(res.payload).data.markets.find((m) => m.country === 'PH');
  const iv = ph.products.find((p) => p.brand === 'Biogesic IV');
  assert.deepStrictEqual([iv.dosage_forms, iv.routes], [['solution'], ['parenteral']]);
});

test('every presentation belongs to a live or retired product', async (t) => {
  if (!guard(t)) return;
  const count = async (sql) => (await pool.query(sql)).rows[0].n;
  // The foreign key holds by construction; what matters is that no source with
  // presentations left a live product without any.
  assert.strictEqual(await count(
    `SELECT count(*)::int AS n FROM medguard.products p
      WHERE p.retired_at IS NULL AND p.source IN ('hsa', 'phfda', 'rxnorm')
        AND NOT EXISTS (SELECT 1 FROM medguard.product_presentations pp WHERE pp.product_id = p.product_id)`), 0);
  assert.strictEqual(await count(
    `SELECT count(*)::int AS n FROM medguard.product_presentations pp
      WHERE NOT EXISTS (SELECT 1 FROM medguard.products p WHERE p.product_id = pp.product_id)`), 0);
});

test('every live Philippine and Singapore product has its register number, every US one its RxNorm codes', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query(`SELECT p.country_code,
      count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM medguard.product_registrations r
                                          WHERE r.product_id = p.product_id))::int AS missing,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM medguard.product_registrations r
                                      WHERE r.product_id = p.product_id
                                        AND r.kind <> CASE p.country_code WHEN 'PH' THEN 'fda-ph' WHEN 'SG' THEN 'hsa' ELSE 'rxnorm' END))::int AS wrong_kind
    FROM medguard.products p WHERE p.retired_at IS NULL GROUP BY 1 ORDER BY 1`);
  assert.deepStrictEqual(rows.map((r) => r.country_code), ['PH', 'SG', 'US']);
  for (const r of rows) assert.deepStrictEqual([r.missing, r.wrong_kind], [0, 0], r.country_code);
});

test('a Philippine brand registered several times keeps every registration', async (t) => {
  if (!guard(t)) return;
  // Artol (metoprolol) is registered once per strength.
  const { rows } = await pool.query(
    `SELECT r.ref, r.issued, r.expires FROM medguard.product_registrations r JOIN medguard.products p USING (product_id)
      WHERE p.brand = 'Artol' AND p.country_code = 'PH' AND p.retired_at IS NULL ORDER BY r.ref`);
  assert.ok(rows.length >= 2, `Artol has ${rows.length} registration(s)`);
  for (const r of rows) assert.ok(r.issued && r.expires, r.ref);
});

test("a Philippine registration keeps the register's own details and every document it links", async (t) => {
  if (!guard(t)) return;
  const reg = async (ref) => (await pool.query(
    `SELECT r.* FROM medguard.product_registrations r JOIN medguard.products p USING (product_id)
      WHERE r.ref = $1 AND p.country_code = 'PH' AND p.retired_at IS NULL`, [ref])).rows[0];
  // Coumadin as the register states it, and no leaflet, since the FDA publishes none for it.
  const coumadin = await reg('DR-3745');
  assert.deepStrictEqual(
    [coumadin.manufacturer, coumadin.manufacturer_country, coumadin.importer, coumadin.packaging, coumadin.leaflets],
    ['Taro Pharmaceutical Industries Ltd.', 'Israel', 'A. Menarini Philippines, Inc.', 'HDPE Bottle (with Polypropylene Cap) x 100’s', null]);
  // Valsar Plus 160 / 10 links three package inserts, all labelled PI_01: none is dropped.
  const valsar = await reg('DRP-8913-02');
  assert.strictEqual(valsar.leaflets.length, 3);
  assert.strictEqual(new Set(valsar.leaflets.map((l) => l.link)).size, 3);
  for (const l of valsar.leaflets) assert.match(l.link, /^https:\/\//);
});

test("every presentation's strengths name its own product's ingredients", async (t) => {
  if (!guard(t)) return;
  const { rows: [{ n }] } = await pool.query(
    `SELECT count(*)::int AS n
       FROM medguard.product_presentations pp, jsonb_array_elements(pp.strengths) s
      WHERE NOT EXISTS (SELECT 1 FROM medguard.product_ingredients pi
                         WHERE pi.product_id = pp.product_id AND pi.drug_id = (s->>'drugId')::int)`);
  assert.strictEqual(n, 0);
  // A pairing covers every ingredient of the product, once each.
  const { rows: [{ short }] } = await pool.query(
    `SELECT count(*)::int AS short
       FROM medguard.product_presentations pp
      WHERE pp.strengths IS NOT NULL
        AND jsonb_array_length(pp.strengths) <> (SELECT count(*) FROM medguard.product_ingredients pi WHERE pi.product_id = pp.product_id)`);
  assert.strictEqual(short, 0);
});

// A Philippine combination's strengths by drug name, one row per presentation of `brand`.
async function phPairings(brand, labelLike = '%') {
  const { rows } = await pool.query(
    `SELECT pp.label,
            (SELECT json_agg(json_build_array(d.drug_name, s->>'strength') ORDER BY d.drug_name)
               FROM jsonb_array_elements(pp.strengths) s
               JOIN medguard.drugs d ON d.drug_id = (s->>'drugId')::int) AS pairing
       FROM medguard.products p JOIN medguard.product_presentations pp USING (product_id)
      WHERE p.country_code = 'PH' AND p.brand = $1 AND pp.label LIKE $2
      ORDER BY pp.label`, [brand, labelLike]);
  return rows;
}

test("a Philippine combination's pairing is kept when Singapore confirms it: Decolgen's tablet", async (t) => {
  if (!guard(t)) return;
  // Singapore's Decolgen Cold & FLU gives each ingredient the same strength.
  const rows = await phPairings('Decolgen', '10 mg/2 mg/500 mg Tablet');
  assert.deepStrictEqual(rows.map((r) => r.pairing),
    [[['Acetaminophen', '500 mg'], ['Chlorpheniramine', '2 mg'], ['Phenylephrine', '10 mg']]]);
});

test('a Philippine combination whose strengths are all equal stays paired: Clopel-A', async (t) => {
  if (!guard(t)) return;
  const rows = await phPairings('Clopel-A', '75 mg/75 mg Capsule');
  assert.deepStrictEqual(rows.map((r) => r.pairing), [[['Acetylsalicylic acid', '75 mg'], ['Clopidogrel', '75 mg']]]);
});

test('unconfirmed Philippine combinations whose register order is wrong are left as written', async (t) => {
  if (!guard(t)) return;
  // Final review, 2026-10-26: by position each of these put a strength on the wrong ingredient.
  // Saphrefen-Plus DRP-11238 "Ibuprofen + Paracetamol" at "325 mg/200 mg" (ibuprofen 325 mg);
  // Diaduo-GE510 DRP-18507 "Dapagliflozin + Metformin" at "500 mg/10 mg" (dapagliflozin 500 mg);
  // Acneclear-C, Biozep Plus, and Saphyra-DM against 13 brands of the same text.
  for (const brand of ['Saphrefen-Plus', 'Diaduo-GE510', 'Acneclear-C', 'Biozep Plus', 'Saphyra-DM']) {
    const rows = await phPairings(brand);
    assert.ok(rows.length > 0, `${brand} should be a Philippine product`);
    assert.deepStrictEqual(rows.map((r) => r.pairing), rows.map(() => null), `${brand}: ${JSON.stringify(rows)}`);
  }
});

test("Saphdecon's tablet is left unpaired, because the register lists its strengths in the reverse order", async (t) => {
  if (!guard(t)) return;
  // DRP-13874: "Phenylpropanolamine + Paracetamol", "500mg/25 mg". Paired by position it would
  // say paracetamol 25 mg and phenylpropanolamine 500 mg, a dose the register never states.
  const { rows } = await pool.query(
    `SELECT pp.label, pp.strengths
       FROM medguard.products p JOIN medguard.product_presentations pp USING (product_id)
      WHERE p.country_code = 'PH' AND p.brand = 'Saphdecon'`);
  assert.ok(rows.length > 0, 'Saphdecon should be a Philippine product');
  assert.deepStrictEqual(rows.map((r) => r.strengths), rows.map(() => null), JSON.stringify(rows));
});

// ---------- held-back products (data-completion spec §6.3) ----------

import { readReviewedAbsent } from '../db/held-back.js';
import { searchHeldBack } from '../src/services/heldBack.js';

test('Solmux is served as held back, with its reason', async (t) => {
  if (!guard(t)) return;
  // Plain Solmux (carbocisteine alone) is in neither register file: the PH harvest finds a
  // product only through a name MedGuard knows. Solmux Broncho is salbutamol + carbocisteine.
  const [row] = (await searchHeldBack(pg, 'Solmux', 20)).filter((r) => r.brand === 'Solmux Broncho' && r.country_code === 'PH');
  assert.ok(row, 'Solmux Broncho should be held back in the Philippines');
  assert.deepStrictEqual(row.ingredients_known, ['Salbutamol']);
  const carbo = row.ingredients_missing.find((m) => m.name === 'carbocisteine');
  assert.ok(carbo, JSON.stringify(row));
  // Its reason is "not in DDInter" only if db:review-missing found it absent.
  assert.strictEqual(carbo.reason, readReviewedAbsent().has('carbocisteine') ? 'not-in-ddinter' : 'unmatched-text');
});

test('a held-back name in a check stays unresolved and never compatible', async (t) => {
  if (!guard(t)) return;
  const r = await interactions.checkInteractions(pg, ['Solmux Broncho', 'Salbutamol']);
  assert.deepStrictEqual(r.unresolved, ['Solmux Broncho']);
  assert.deepStrictEqual(r.heldBack.map((h) => h.name), ['Solmux Broncho']);
  assert.ok(r.heldBack[0].products.length > 0);
  assert.deepStrictEqual(r.interactions, []);
  assert.deepStrictEqual(r.unpublished, []);
});

test('an unreviewed key never claims the drug is missing from DDInter', async (t) => {
  if (!guard(t)) return;
  const reviewed = readReviewedAbsent();
  const { rows } = await pool.query(
    `SELECT m->>'key' AS key, m->>'reason' AS reason FROM medguard.held_back_products h, jsonb_array_elements(h.missing) m`);
  assert.ok(rows.some((r) => r.reason === 'unmatched-text'));
  const false_ = rows.filter((r) => r.reason === 'not-in-ddinter' && !reviewed.has(r.key));
  assert.deepStrictEqual(false_, []);
});

test('a live brand is never answered as held back', async (t) => {
  if (!guard(t)) return;
  // Neozep Z+ Forte is held back (zinc); Neozep itself is live, as two products.
  const r = await interactions.checkInteractions(pg, ['Neozep']);
  assert.deepStrictEqual(r.ambiguous.map((a) => a.name), ['Neozep']);
  assert.deepStrictEqual(r.heldBack, []);
  assert.deepStrictEqual(r.unresolved, []);
});

test('GET /api/public/held-back serves its fields, and a 404 names the held-back products', async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const res = await app.inject({ method: 'GET', url: '/api/public/held-back?q=Solmux' });
  const notFound = await app.inject({ method: 'GET', url: '/api/drugs/Solmux%20Broncho', headers: AUTH });
  await app.close();
  assert.strictEqual(res.statusCode, 200);
  const row = JSON.parse(res.payload).data.find((r) => r.brand === 'Solmux Broncho');
  assert.deepStrictEqual(Object.keys(row).sort(), ['brand', 'country_code', 'ingredients_known', 'ingredients_missing', 'source']);
  assert.strictEqual(notFound.statusCode, 404);
  assert.ok(JSON.parse(notFound.payload).held_back.some((h) => h.brand === 'Solmux Broncho'));
});

// ---------- DDInter's website, imported beside its files (data-completion spec §6.1) ----------

test("digoxin and amiodarone carry DDInter's own level, from its website", async (t) => {
  if (!guard(t)) return;
  const r = await interactions.checkInteractions(pg, ['Digoxin', 'Amiodarone']);
  assert.strictEqual(r.interactions.length, 1);
  assert.strictEqual(r.interactions[0].level, 'Major');
  assert.strictEqual(r.interactions[0].severity, 'critical');
  const { rows } = await pool.query(
    `SELECT i.source FROM medguard.interactions i
       JOIN medguard.drugs a ON a.drug_id = i.drug_id_1 JOIN medguard.drugs b ON b.drug_id = i.drug_id_2
      WHERE ARRAY[a.drug_name, b.drug_name] <@ ARRAY['Digoxin', 'Amiodarone']::varchar[]`);
  assert.deepStrictEqual(rows, [{ source: 'site' }]);
});

test("the files' rows are kept whole", async (t) => {
  if (!guard(t)) return;
  assert.strictEqual(await count(`SELECT count(*) AS n FROM medguard.interactions WHERE source = 'file'`), 160235);
});

test('every site row is a DDInter level', async (t) => {
  if (!guard(t)) return;
  assert.ok(await count(`SELECT count(*) AS n FROM medguard.interactions WHERE source = 'site'`) > 100000);
  assert.strictEqual(await count(
    `SELECT count(*) AS n FROM medguard.interactions
      WHERE source = 'site' AND level NOT IN ('Major', 'Moderate', 'Minor', 'Unknown')`), 0);
});

test('a site drug never takes over another drug of the same name', async (t) => {
  if (!guard(t)) return;
  assert.strictEqual(await count(
    `SELECT count(*) AS n FROM (SELECT ddinter_id FROM medguard.drugs WHERE ddinter_id IS NOT NULL
                                 GROUP BY 1 HAVING count(*) > 1) d`), 0);
  // Every id the site answered for is one drug: none was dropped as a name collision.
  const ids = fs.readFileSync(new URL('../db/data/ddinter/site-drugs.csv', import.meta.url), 'utf8')
    .split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(',')[0]);
  const { rows } = await pool.query('SELECT ddinter_id FROM medguard.drugs WHERE ddinter_id = ANY($1)', [ids]);
  assert.strictEqual(rows.length, ids.length);
});

test('Enhertu is trastuzumab deruxtecan in every country', async (t) => {
  if (!guard(t)) return;
  // RxNorm names the US product's precise ingredient fam-trastuzumab deruxtecan-nxki
  // (2267574), the cache holds the conjugate as trastuzumab deruxtecan (2267582), and falling
  // back to the ingredient landed on plain Trastuzumab, a different medicine.
  const { rows } = await pool.query(
    `SELECT DISTINCT p.country_code::text AS country, d.drug_name
       FROM medguard.products p JOIN medguard.product_ingredients pi USING (product_id) JOIN medguard.drugs d USING (drug_id)
      WHERE p.brand ILIKE 'enhertu%' AND p.retired_at IS NULL ORDER BY 1`);
  assert.deepStrictEqual(rows.map((r) => r.drug_name), rows.map(() => 'Trastuzumab deruxtecan'));
  assert.ok(rows.some((r) => r.country === 'US'));
});

test("a pair the site lists at two levels keeps DDInter's worse level, never an all-clear", async (t) => {
  if (!guard(t)) return;
  // Bromocriptine + netupitant is Moderate from one side of DDInter's site and Major from the
  // other, and the files hold no row. Dropped, it read as "no known interaction".
  const r = await interactions.checkInteractions(pg, ['Bromocriptine', 'Netupitant']);
  assert.deepStrictEqual(r.interactions.map((i) => [i.level, i.severity]), [['Major', 'critical']]);
  // Every listed conflict is now a row, from the files or kept from the site.
  const ids = fs.readFileSync(new URL('../db/data/ddinter/site-conflicts.csv', import.meta.url), 'utf8')
    .split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(',').slice(0, 2));
  const { rows: [{ n }] } = await pool.query(
    `SELECT count(*)::int AS n FROM unnest($1::text[], $2::text[]) AS c(a, b)
      WHERE NOT EXISTS (SELECT 1 FROM medguard.interactions i
                          JOIN medguard.drugs x ON x.drug_id = i.drug_id_1 JOIN medguard.drugs y ON y.drug_id = i.drug_id_2
                         WHERE (x.ddinter_id, y.ddinter_id) IN ((c.a, c.b), (c.b, c.a)))`,
    [ids.map((p) => p[0]), ids.map((p) => p[1])]);
  assert.strictEqual(n, 0);
});

test('Propess with oxytocin is still Major, and salicylic acid is matched by route or held back', async (t) => {
  if (!guard(t)) return;
  // A plain drug DDInter's website added must not take products from a variant the files
  // named (db/products.js preferFileNamed): Propess moved to it and read as an all-clear.
  const propess = await interactions.checkInteractions(pg, ['Propess', 'Oxytocin']);
  assert.deepStrictEqual(propess.interactions.map((i) => i.level), ['Major']);
  // DDInter holds salicylic acid only as "(sodium)" and "(topical)". A topical gel names the
  // variant (routeVariant); a "Medicated Liquid Soap" states no route, so it stays held back.
  const acne = await interactions.checkInteractions(pg, ['AcneWorx', 'Acnevir']);
  assert.deepStrictEqual(acne.entries.map((e) => e.ingredients.map((i) => i.drugName)), [['Salicylic acid (topical)']]);
  assert.deepStrictEqual(acne.unresolved, ['Acnevir']);
});

test('route-aware matching: a cream is the topical variant, an oral gel the plain drug', async (t) => {
  if (!guard(t)) return;
  // A product whose every presentation states one route maps to DDInter's variant for that
  // route (db/products.js routeVariant), and keeps that variant's own warnings.
  // Philippine Daktarin is two products: the oral gel is miconazole, the cream the topical form.
  const { rows } = await pool.query(
    `SELECT DISTINCT pp.route || ': ' || d.drug_name AS r FROM medguard.products p
       JOIN medguard.product_ingredients USING (product_id) JOIN medguard.drugs d USING (drug_id)
       JOIN medguard.product_presentations pp USING (product_id)
      WHERE p.brand = 'Daktarin' AND p.country_code = 'PH' AND p.retired_at IS NULL ORDER BY 1`);
  assert.deepStrictEqual(rows.map((x) => x.r), ['oral: Miconazole', 'topical: Miconazole (topical)']);
  const warfarin = await interactions.checkInteractions(pg, ['Miconazole (topical)', 'Warfarin']);
  assert.deepStrictEqual(warfarin.interactions.map((i) => i.level), ['Major']);
});

test("the US importer reaches the drugs DDInter's website added", async (t) => {
  if (!guard(t)) return;
  // rxnorm-ingredient-of.json predates the website's drugs, so an ingredient-type drug such
  // as Tazobactam was unreachable and US Zerbaxa stayed held back while SG and PH were live.
  const { rows } = await pool.query(
    `SELECT DISTINCT p.country_code::text AS c FROM medguard.products p
      WHERE p.brand ILIKE 'zerbaxa%' AND p.retired_at IS NULL ORDER BY 1`);
  assert.ok(rows.some((r) => r.c === 'US'), JSON.stringify(rows));
});

// Medicines: one row per base medicine, DDInter's route entries folded in as sections of its
// page (spec §7.2, route option A).
const ALL_ROWS = { limit: 100000 };

test('every base medicine has its own slug', async (t) => {
  if (!guard(t)) return;
  const { rows, total } = await listMedicines(pg, ALL_ROWS);
  assert.strictEqual(rows.length, total);
  const seen = new Map();
  for (const r of rows) {
    assert.ok(!seen.has(r.slug), `${r.name} and ${seen.get(r.slug)} share the slug ${r.slug}`);
    seen.set(r.slug, r.name);
  }
});

test('Hydrocortisone is one row, its creams counted with it', async (t) => {
  if (!guard(t)) return;
  const { rows } = await listMedicines(pg, { country: 'PH', letter: 'H', limit: 100000 });
  const hc = rows.filter((r) => r.name.startsWith('Hydrocortisone'));
  assert.deepStrictEqual(hc.map((r) => r.name).filter((n) => n.includes('(topical)')), []);
  const [row] = hc.filter((r) => r.name === 'Hydrocortisone');
  assert.ok(row, JSON.stringify(hc.map((r) => r.name)));
  const { rows: [own] } = await pool.query(
    `SELECT count(*)::int AS n FROM medguard.products p
      WHERE p.country_code = 'PH' AND p.retired_at IS NULL
        AND p.ingredient_key = (SELECT drug_id::text FROM medguard.drugs WHERE drug_name = 'Hydrocortisone')`);
  assert.ok(row.singles > own.n, `${row.singles} should exceed plain Hydrocortisone's own ${own.n}`);
});

test('Calcipotriol appears under its base name', async (t) => {
  if (!guard(t)) return;
  const { rows } = await listMedicines(pg, { letter: 'C', limit: 100000 });
  const names = rows.map((r) => r.name);
  assert.ok(names.includes('Calcipotriol'), 'no Calcipotriol row');
  assert.ok(!names.includes('Calcipotriol (topical)'));
  assert.strictEqual(rows.find((r) => r.name === 'Calcipotriol').slug, 'calcipotriol');
});

test('counts.ALL is the number of bases', async (t) => {
  if (!guard(t)) return;
  const { rows, counts } = await listMedicines(pg, ALL_ROWS);
  assert.strictEqual(counts.ALL, rows.length);
  for (const c of ['PH', 'SG', 'US']) {
    const { total } = await listMedicines(pg, { country: c, limit: 1 });
    assert.strictEqual(counts[c], total, c);
    assert.ok(total > 0 && total < counts.ALL, `${c}: ${total}`);
  }
});

// Philippine names (docs/audit/2026-11-01-deferred-items-plan.md, Task 2): a medicine the
// Philippine formulary names otherwise is titled by that name, from a hand-checked list.
test('a medicine the Philippine formulary names otherwise carries that name, through the routes', async (t) => {
  if (!guard(t)) return;
  const app = publicApp();
  assert.strictEqual((await getData(app, '/api/public/medicines/acetaminophen')).phName, 'Paracetamol');
  assert.strictEqual((await getData(app, '/api/public/medicines/warfarin')).phName, null);
  const rows = await getData(app, '/api/public/medicines?letter=P');
  await app.close();
  // Listed, and filed, under the name it is titled by.
  assert.deepStrictEqual(rows.filter((r) => r.name === 'Acetaminophen').map((r) => r.phName), ['Paracetamol']);
  const api = buildApp((text, params) => pool.query(text, params));
  const { data: biogesic } = JSON.parse((await api.inject({ url: '/api/public/drugs/Biogesic' })).payload);
  const { data: decolgen } = JSON.parse((await api.inject({ url: '/api/public/drugs/Decolgen' })).payload);
  await api.close();
  assert.strictEqual(biogesic.phName, 'Paracetamol');
  assert.strictEqual(biogesic.ingredients[0].phName, 'Paracetamol');
  const byDrug = Object.fromEntries(decolgen.ingredients.map((i) => [i.drugName, i.phName]));
  assert.deepStrictEqual([byDrug.Acetaminophen, byDrug.Chlorpheniramine, byDrug.Phenylephrine], ['Paracetamol', 'Chlorphenamine', null]);
});

test('a brand looked up by name names the product it resolved to, so Compare can link its page', async (t) => {
  if (!guard(t)) return;
  const api = buildApp((text, params) => pool.query(text, params));
  const { data: biogesic } = JSON.parse((await api.inject({ url: '/api/public/drugs/Biogesic' })).payload);
  const { data: warfarin } = JSON.parse((await api.inject({ url: '/api/public/drugs/Warfarin' })).payload);
  await api.close();
  const { rows } = await pool.query(
    "SELECT brand FROM medguard.products WHERE product_id = $1 AND retired_at IS NULL", [biogesic.productId]);
  assert.deepStrictEqual(rows, [{ brand: 'Biogesic' }]);
  assert.strictEqual(warfarin.productId, undefined, 'a drug by its own name is no one product');
});

test('every Philippine name is one of its own drug\'s names, and the list is all on file', async (t) => {
  if (!guard(t)) return;
  const list = JSON.parse(fs.readFileSync(new URL('../db/data/philippine-names.json', import.meta.url), 'utf8'));
  delete list._comment;
  const { rows } = await pool.query(
    `SELECT drug_name, ph_name FROM medguard.drugs WHERE ph_name IS NOT NULL
        AND lower(ph_name) = ANY (SELECT lower(a) FROM unnest(alt_names) a) ORDER BY drug_name`);
  assert.deepStrictEqual(Object.fromEntries(rows.map((r) => [r.drug_name, r.ph_name])),
    Object.fromEntries(Object.entries(list).sort(([a], [b]) => (a < b ? -1 : 1))));
});

test('medicines.js never reads interactions', () => {
  const src = fs.readFileSync(new URL('../src/services/medicines.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /medguard\.interactions|(FROM|JOIN)\s+interactions\b/i);
});

test('a medicine page: its names, formulary and, per country, products, supply, forms and brands', async (t) => {
  if (!guard(t)) return;
  const m = await getMedicine(pg, 'acetaminophen');
  assert.strictEqual(m.name, 'Acetaminophen');
  assert.strictEqual(m.slug, 'acetaminophen');
  assert.ok(m.aliases.includes('Paracetamol'));
  assert.strictEqual(m.formulary, true);
  assert.strictEqual(m.requested, null);
  assert.ok(m.classes.length >= 1 && m.classes.every((c) => c.class_name));
  const [plain] = m.sections;
  assert.strictEqual(plain.section, null);
  const ph = plain.countries.find((c) => c.country === 'PH');
  assert.strictEqual(ph.singles, 414);
  assert.strictEqual(ph.combinations, 371);
  assert.deepStrictEqual(ph.supply, ['hr', 'otc', 'rx']);
  // No forms table from the server: the page builds it from the brands, by the website's
  // modified-release rule (a 100 mg sustained-release tablet is not a 100 mg tablet).
  assert.ok(!('forms' in ph));
  assert.ok(ph.brands.some((b) => b.presentations.some((p) => p.dosage_form === 'tablet' && p.strengths?.[0]?.strength === '500 mg')));
  assert.strictEqual(ph.brands.length, 414);
  assert.ok(ph.brands.some((b) => b.product_id === 28928 && b.brand === 'Biogesic' && b.presentations.length));
  assert.strictEqual(ph.combos.length, 371);
  assert.ok(ph.combos.every((c) => c.others.length >= 1 && !c.others.includes('Acetaminophen')));
});

test('a route entry opens its base medicine, at its section', async (t) => {
  if (!guard(t)) return;
  const m = await getMedicine(pg, 'Hydrocortisone (topical)');
  assert.strictEqual(m.slug, 'hydrocortisone');
  assert.strictEqual(m.name, 'Hydrocortisone');
  assert.strictEqual(m.requested, 'topical');
  assert.deepStrictEqual(m.sections.map((s) => s.section), [null, 'topical', 'ophthalmic']);
  assert.strictEqual(m.sections[1].drugName, 'Hydrocortisone (topical)');
  assert.ok(m.sections[1].countries.find((c) => c.country === 'PH').singles > 0);
  assert.strictEqual((await getMedicine(pg, 'HYDROCORTISONE')).requested, null);
});

test('a medicine with no product anywhere still has a page, every country empty', async (t) => {
  if (!guard(t)) return;
  const m = await getMedicine(pg, 'typhoid-vaccine-live-ddinter2138');
  assert.strictEqual(m.name, 'Typhoid vaccine live');
  assert.deepStrictEqual(m.sections[0].countries.map((c) => [c.country, c.singles, c.combinations]),
    [['PH', 0, 0], ['SG', 0, 0], ['US', 0, 0]]);
  assert.strictEqual((await getMedicine(pg, 'typhoid-vaccine-live')).name, 'Typhoid vaccine (live)');
});

test('a medicine page is found by its other names', async (t) => {
  if (!guard(t)) return;
  assert.strictEqual((await getMedicine(pg, 'paracetamol')).name, 'Acetaminophen');
  assert.strictEqual((await getMedicine(pg, 'Paracetamol')).name, 'Acetaminophen');
});

test('an unknown medicine is null', async (t) => {
  if (!guard(t)) return;
  assert.strictEqual(await getMedicine(pg, 'no-such-medicine'), null);
});

// The medicine page is keyed by DDInter's drug name, and a generic name can differ from it, so
// Compare's ingredient links need the name itself (Medicines, spec §7.4).
test('a profile\'s ingredients carry the DDInter name their medicine page is keyed by', async (t) => {
  if (!guard(t)) return;
  const single = await drugs.getPublicProfile(pg, { name: 'Panadol' });
  assert.deepStrictEqual(single.ingredients.map((i) => i.drugName), ['Acetaminophen']);
  const combo = await drugs.getPublicProfile(pg, { name: 'Augmentin' });
  assert.ok(combo.ingredients.length >= 2);
  for (const i of combo.ingredients) {
    assert.ok(i.drugName && (await medicines.getMedicine(pg, i.drugName)), `no page for ${i.drugName}`);
  }
});

// Compare's "same drug class" reads `classes`, not the one class a card shows: dexamethasone and
// prednisolone are shown under different classes and are both H02AB glucocorticoids. Route
// groups stay out, so two NSAIDs never share a class for being creams too.
test('a public profile carries every therapeutic class, route groups left out', async (t) => {
  if (!guard(t)) return;
  const codes = async (name) => (await drugs.getPublicProfile(pg, { name })).classes.map((c) => c.atc);
  assert.ok((await codes('Dexamethasone')).includes('H02AB'));
  assert.ok((await codes('Prednisolone')).includes('H02AB'));
  const ibuprofen = await codes('Ibuprofen');
  assert.ok(ibuprofen.includes('M01AE'));
  assert.deepStrictEqual(ibuprofen.filter((c) => /^(D|S|M02|G02C|R02|A01)/.test(c)), []);
});

// Review, 2026-10-27: Calcipotriol has a plain entry now, so this is the route-only base: DDInter
// lists Human immunoglobulin G only by its injection routes.
test('a medicine DDInter lists only by route is one row and one page, its routes as sections', async (t) => {
  if (!guard(t)) return;
  const { rows } = await listMedicines(pg, { letter: 'H', limit: 100000 });
  const higg = rows.filter((r) => r.name.startsWith('Human immunoglobulin G'));
  assert.deepStrictEqual(higg.map((r) => [r.name, r.slug]), [['Human immunoglobulin G', 'human-immunoglobulin-g']]);
  const m = await getMedicine(pg, 'human-immunoglobulin-g');
  assert.deepStrictEqual(m.sections.map((s) => s.section),
    ['intramuscular', 'intravenous', 'subcutaneous', 'intravenous-and-subcutaneous']);
  assert.strictEqual((await getMedicine(pg, 'Human immunoglobulin G (intravenous)')).requested, 'intravenous');
});

// Owner, 2026-10-27: a dose stuck to the name ("Paracetamol500mg") read nothing. The parser also
// tries a word's letters alone, but only where the whole word is no name: 26 real brands end
// in digits (Para500, Atorvax20) and must stay themselves.
test('a pasted name with its dose stuck to it is read, and a brand ending in digits stays whole', async (t) => {
  if (!guard(t)) return;
  const glued = await drugs.parsePrescription(pg, 'Paracetamol500mg TID');
  assert.deepStrictEqual(glued.map((r) => [r.kind, r.drug_name, r.matched_text]), [['drug', 'Acetaminophen', 'paracetamol']]);
  const brand = await drugs.parsePrescription(pg, 'Para500 1 tab');
  assert.deepStrictEqual(brand.map((r) => [r.kind, r.brand, r.matched_text]), [['product', 'Para500', 'para500']]);
  const both = await drugs.parsePrescription(pg, 'Warfarin5mg OD, Losartan50mg OD');
  assert.deepStrictEqual(both.map((r) => r.drug_name), ['Warfarin', 'Losartan']);
});


// Combination names (docs/audit/2026-10-27-combination-names-spec.md §3): the eleven approved
// names, each stored with the ingredient set of its DDInter drugs, in the products' own key.
test('every combination name is stored, with its ingredients', async (t) => {
  if (!guard(t)) return;
  const { rows } = await pool.query('SELECT name, ingredient_key FROM medguard.combination_names ORDER BY name');
  assert.deepStrictEqual(rows.map((r) => r.name), [
    'Co-amilofruse', 'Co-amilozide', 'Co-amoxiclav', 'Co-careldopa', 'Co-codamol', 'Co-codaprin',
    'Co-dydramol', 'Co-tenidone', 'Co-triamterzide', 'Co-trimoxazole', 'Co-zidocapt',
  ]);
  const { rows: ids } = await pool.query(
    `SELECT drug_id FROM medguard.drugs WHERE drug_name IN ('Amoxicillin', 'Clavulanic acid') ORDER BY drug_id`);
  assert.strictEqual(ids.length, 2);
  assert.strictEqual(rows.find((r) => r.name === 'Co-amoxiclav').ingredient_key, ids.map((r) => r.drug_id).join('+'));
});

test('a combination name resolves to one entry holding its ingredients, however it is spelt', async (t) => {
  if (!guard(t)) return;
  for (const spelt of ['Co-amoxiclav', 'co amoxiclav', 'Coamoxiclav', 'CO-AMOXICLAV']) {
    const { entries, unresolved, ambiguous } = await resolveEntries(pg, { names: [spelt] });
    assert.deepStrictEqual([unresolved, ambiguous], [[], []], spelt);
    assert.strictEqual(entries.length, 1, spelt);
    assert.deepStrictEqual([entries[0].kind, entries[0].name, entries[0].productId], ['combination', 'Co-amoxiclav', null], spelt);
    assert.deepStrictEqual(entries[0].ingredients.map((i) => i.drugName).sort(), ['Amoxicillin', 'Clavulanic acid'], spelt);
  }
});

test('a combination name with one of its own ingredients is the same ingredient twice, not doubled pairs', async (t) => {
  if (!guard(t)) return;
  const res = await interactions.checkInteractions(pg, ['Co-amoxiclav', 'Amoxicillin'], []);
  assert.deepStrictEqual(res.unresolved, []);
  assert.deepStrictEqual(res.sameIngredient, [{ drug: 'Amoxicillin', entries: ['Co-amoxiclav', 'Amoxicillin'] }]);
  const keys = res.interactions.map((r) => [r.drug_1, r.drug_2].sort().join('+'));
  assert.strictEqual(new Set(keys).size, keys.length, 'a pair listed twice');
});

test('a combination name with no product anywhere still resolves and checks', async (t) => {
  if (!guard(t)) return;
  const res = await interactions.checkInteractions(pg, ['Co-dydramol', 'Warfarin'], []);
  assert.deepStrictEqual([res.unresolved, res.ambiguous], [[], []]);
  assert.deepStrictEqual(res.entries.map((e) => e.name).sort(), ['Co-dydramol', 'Warfarin']);
});

test('a combination name asked about as one drug answers with its ingredients', async (t) => {
  if (!guard(t)) return;
  const res = await interactions.listForDrug(pg, 'Co-trimoxazole');
  assert.deepStrictEqual(res.combination.ingredients.sort(), ['Sulfamethoxazole', 'Trimethoprim']);
  assert.deepStrictEqual(res.interactions, []);
});

test('a combination name has a combination profile, public and private, with no forms', async (t) => {
  if (!guard(t)) return;
  const pub = await drugs.getPublicProfile(pg, { name: 'Co-amoxiclav' });
  assert.strictEqual(pub.kind, 'combination');
  assert.deepStrictEqual(pub.ingredients.map((i) => i.drugName).sort(), ['Amoxicillin', 'Clavulanic acid']);
  assert.strictEqual('presentations' in pub, false);
  assert.strictEqual('countryCodes' in pub, false);
  const priv = await drugs.getDrug(pg, 'co-amoxiclav');
  assert.deepStrictEqual([priv.kind, priv.name], ['combination', 'Co-amoxiclav']);
  assert.deepStrictEqual(priv.ingredients.map((i) => i.drug_name).sort(), ['Amoxicillin', 'Clavulanic acid']);
  assert.deepStrictEqual(priv.country_codes, ['PH', 'US']);
});

test('the profile routes and the check say a combination name is one, by its name', async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const priv = JSON.parse((await app.inject({ url: '/api/drugs/Co-amoxiclav', headers: AUTH })).payload).data;
  const pub = JSON.parse((await app.inject({ url: '/api/public/drugs/co-amoxiclav' })).payload).data;
  const check = JSON.parse((await app.inject({
    method: 'POST', url: '/api/interactions/check', headers: AUTH, payload: { drugs: ['Co-amoxiclav', 'Warfarin'] },
  })).payload);
  await app.close();
  assert.deepStrictEqual([priv.kind, priv.name, priv.country_codes], ['combination', 'Co-amoxiclav', ['PH', 'US']]);
  assert.deepStrictEqual([pub.kind, pub.name], ['combination', 'Co-amoxiclav']);
  const entry = check.entries.find((e) => e.name === 'Co-amoxiclav');
  assert.deepStrictEqual([entry.kind, entry.productId, entry.ingredients.sort()], ['combination', null, ['Amoxicillin', 'Clavulanic acid']]);
});

test('search finds a combination name after the drugs and before the products, with its countries', async (t) => {
  if (!guard(t)) return;
  const rows = await drugs.searchDrugs(pg, 'co-amox');
  const at = rows.findIndex((r) => r.kind === 'combination');
  assert.ok(at >= 0, JSON.stringify(rows.slice(0, 3)));
  const firstProduct = rows.findIndex((r) => r.kind === 'product');
  assert.ok(firstProduct === -1 || at < firstProduct);
  assert.ok(rows.slice(0, at).every((r) => r.kind === 'drug'));
  assert.deepStrictEqual(rows[at], {
    kind: 'combination', name: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'], country_codes: ['PH', 'US'],
  });
  const none = (await drugs.searchDrugs(pg, 'co dydramol')).find((r) => r.kind === 'combination');
  assert.deepStrictEqual([none.name, none.country_codes], ['Co-dydramol', []]);
});

test('a pasted combination name is read as one entry; the dose beside it picks nothing', async (t) => {
  if (!guard(t)) return;
  const rows = await drugs.parsePrescription(pg, 'Co-amoxiclav 625mg TID');
  assert.deepStrictEqual(rows, [{
    kind: 'combination', name: 'Co-amoxiclav', ingredients: ['Amoxicillin', 'Clavulanic acid'],
    country_codes: ['PH', 'US'], matched_text: 'co-amoxiclav',
  }]);
});

test('the search and paste routes carry a combination row whole', async (t) => {
  if (!guard(t)) return;
  const app = buildApp((text, params) => pool.query(text, params));
  const pub = JSON.parse((await app.inject({ url: '/api/public/drugs?q=co-trimox' })).payload).data;
  const priv = JSON.parse((await app.inject({ url: '/api/drugs?q=co-trimox', headers: AUTH })).payload).data;
  const parsed = JSON.parse((await app.inject({
    method: 'POST', url: '/api/drugs/parse', headers: AUTH, payload: { text: 'Co-trimoxazole 960mg BD' },
  })).payload).data;
  await app.close();
  const want = { kind: 'combination', name: 'Co-trimoxazole', ingredients: ['Sulfamethoxazole', 'Trimethoprim'], country_codes: ['SG', 'US'] };
  assert.deepStrictEqual(pub.find((r) => r.kind === 'combination'), want);
  assert.deepStrictEqual(priv.find((r) => r.kind === 'combination'), want);
  assert.deepStrictEqual(parsed, [{ ...want, matched_text: 'co-trimoxazole' }]);
});

// Owner, 2026-10-28: text copied from the BNF writes the name with an en dash.
test('a combination name typed with an en or em dash resolves and is found', async (t) => {
  if (!guard(t)) return;
  for (const spelt of ['Co–amoxiclav', 'Co—amoxiclav']) {
    const { entries, unresolved } = await resolveEntries(pg, { names: [spelt] });
    assert.deepStrictEqual([unresolved, entries.map((e) => e.name)], [[], ['Co-amoxiclav']], spelt);
  }
  const rows = await drugs.searchDrugs(pg, 'co–amox');
  assert.ok(rows.some((r) => r.kind === 'combination' && r.name === 'Co-amoxiclav'), JSON.stringify(rows.slice(0, 3)));
});
