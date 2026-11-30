#!/usr/bin/env node
// Singapore brands, from data.gov.sg (attribution on the About page is a licence obligation).
// node db/import-hsa.js [--refresh] [--dry-run]

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import {
  isCombination, isVeterinary, ingredientsOf, normaliseIngredient, brandFrom, legalStatus,
  productCandidates,
} from './hsa-normalise.js';
import { titleCaseBrand } from './brand-case.js';
import { ingredientMatches, partitionProducts, syncProducts, syncPresentations, syncRegistrations, withRouteVariants } from './products.js';
import { writeMissingIngredients } from './missing-ingredients.js';
import { classifyMissing, readReviewedAbsent, syncHeldBack } from './held-back.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const CACHE_FILE = path.join(__dirname, 'data', 'hsa-products.csv');
const DATASET_ID = 'd_767279312753558cbf19d48344577084';
const POLL_URL = `https://api-open.data.gov.sg/v1/public/api/datasets/${DATASET_ID}/poll-download`;

const REFRESH = process.argv.includes('--refresh');
const DRY_RUN = process.argv.includes('--dry-run');

async function download() {
  const poll = await fetch(POLL_URL);
  if (!poll.ok) throw new Error(`data.gov.sg poll failed: HTTP ${poll.status}`);
  const body = await poll.json();
  const url = body?.data?.url;
  if (!url) throw new Error(`data.gov.sg returned no download URL (status ${body?.data?.status})`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`CSV download failed: HTTP ${res.status}`);
  return res.text();
}

async function loadCsv() {
  if (!REFRESH && fs.existsSync(CACHE_FILE)) {
    return fs.readFileSync(CACHE_FILE, 'utf8');
  }
  const text = await download();
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  const tmp = `${CACHE_FILE}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, CACHE_FILE);
  return text;
}

function parseCsv(text) {
  const rows = [];
  let field = '';
  let row = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else if (c !== '\r') field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim());
  return rows.slice(1)
    .filter((r) => r.length === header.length)
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

async function main() {
  const csv = await loadCsv();
  const rows = parseCsv(csv);
  console.log(`HSA register: ${rows.length} products`);

  // One query, through the shared name fragment, so it cannot disagree with the API.
  const candidates = new Map();
  // An unbranded generic still has a legal status.
  const statuses = new Map();
  const counts = {
    veterinary: 0, combination: 0, noBrand: 0, noIngredient: 0, candidate: 0, noStatus: 0,
  };

  for (const row of rows) {
    if (isVeterinary(row)) { counts.veterinary++; continue; }
    if (isCombination(row)) { counts.combination++; continue; }
    const [raw] = ingredientsOf(row);
    const ingredient = normaliseIngredient(raw);
    if (!ingredient) { counts.noIngredient++; continue; }

    const status = legalStatus(row);
    if (status) {
      if (!statuses.has(ingredient)) statuses.set(ingredient, new Set());
      statuses.get(ingredient).add(status);
    } else {
      // Never default to "general".
      counts.noStatus++;
    }

    const brand = titleCaseBrand(brandFrom(row));
    if (!brand) { counts.noBrand++; continue; }
    counts.candidate++;
    if (!candidates.has(ingredient)) candidates.set(ingredient, []);
    candidates.get(ingredient).push({ brand, raw });
  }
  if (counts.noStatus) {
    console.log(`  WARNING: ${counts.noStatus} products carry a classification this importer `
      + 'does not recognise. They are stored with no status rather than a guessed one; '
      + 'add the spelling to legalStatus() in db/hsa-normalise.js.');
  }

  console.log(
    `  veterinary ${counts.veterinary} · combination ${counts.combination} · `
    + `no usable ingredient ${counts.noIngredient} · no brand recovered ${counts.noBrand} · `
    + `brand candidates ${counts.candidate} across ${candidates.size} ingredients`
  );

  const products = productCandidates(rows);

  const pool = new Pool(adminPoolConfig());
  try {
    const names = [...new Set([...candidates.keys(), ...statuses.keys()])];
    const allNames = [...new Set([...names, ...products.candidates.flatMap((c) => c.ingredients)])];
    // A drug's own names, never a brand. Each list's first drug: exact name, then alias, then
    // lowest id.
    const drugFor = new Map();
    const matches = await ingredientMatches(pool, allNames);
    for (const [ingredient, list] of matches) drugFor.set(ingredient, list[0].id);

    const unresolved = names
      .filter((n) => !drugFor.has(n))
      .map((n) => [n, (candidates.get(n) || []).length])
      .sort((a, b) => b[1] - a[1]);

    const resolvedSingles = names.filter((n) => drugFor.has(n)).length;
    const pct = names.length ? ((100 * resolvedSingles) / names.length).toFixed(1) : '0.0';
    console.log(`  resolved ${resolvedSingles}/${names.length} ingredients (${pct}%)`);
    const comboOnly = allNames.length - names.length;
    console.log(`  combination-only ingredients: ${allNames.filter((n) => !names.includes(n) && drugFor.has(n)).length}/${comboOnly} resolved`);
    console.log(`  unresolved (top 10, by product count):`);
    for (const [n, c] of unresolved.slice(0, 10)) console.log(`    ${String(c).padStart(4)}  ${n}`);

    // A brand that is a drug's own name is not a trade name.
    const brandHits = await ingredientMatches(pool, [...new Set(products.candidates.map((c) => c.brand.toLowerCase()))]);
    const branded = products.candidates.filter((c) => !brandHits.has(c.brand.toLowerCase()));
    console.log(`  brand is a drug name: ${products.candidates.length - branded.length} skipped`);
    const { rows: drugs } = await pool.query('SELECT drug_id AS id, drug_name AS name FROM medguard.drugs');
    const partition = partitionProducts(branded, drugFor, withRouteVariants(matches, drugs));
    const { complete, missing } = partition;
    const reviewedAbsent = readReviewedAbsent();
    const heldBack = partition.heldBack.map((h) => ({
      brand: h.brand,
      presentDrugIds: h.presentDrugIds,
      missing: h.missingKeys.map((k) => classifyMissing(k, { reviewedAbsent, variants: new Map() })),
    }));
    const combos = complete.filter((p) => p.drugIds.length > 1).length;
    console.log(`  products: ${complete.length} complete, ${combos} of them combinations `
      + `(from ${products.counts.combination} combination rows, all skipped before); `
      + `${products.candidates.length - complete.length} held back with an ingredient DDInter lacks.`);

    if (DRY_RUN) {
      console.log('--dry-run: nothing written.');
      return;
    }

    const statusRows = [];
    for (const [ingredient, set] of statuses) {
      const drugId = drugFor.get(ingredient);
      if (!drugId) continue;
      for (const s of set) statusRows.push([drugId, s]);
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Replaced, never added to: a moved status must leave the old drug.
      await client.query(`DELETE FROM medguard.drug_legal_status WHERE country_code = 'SG' AND source = 'hsa'`);
      const statusRes = await client.query(
        `INSERT INTO medguard.drug_legal_status (drug_id, country_code, status, source)
         SELECT v.drug_id, 'SG', v.status, 'hsa'
           FROM unnest($1::int[], $2::text[]) AS v(drug_id, status)
         ON CONFLICT DO NOTHING`,
        [statusRows.map((r) => r[0]), statusRows.map((r) => r[1])]
      );
      console.log(`Stored ${statusRes.rowCount} SG legal-status rows on `
        + `${new Set(statusRows.map((r) => r[0])).size} drugs.`);
      const r = await syncProducts(client, { countryCode: 'SG', source: 'hsa', products: complete });
      r.presentations = (await syncPresentations(client, { countryCode: 'SG', source: 'hsa', products: complete })).stored;
      r.registrations = (await syncRegistrations(client, { countryCode: 'SG', source: 'hsa', products: complete })).rows;
      r.heldBack = (await syncHeldBack(client, { countryCode: 'SG', source: 'hsa', heldBack })).stored;
      await client.query('COMMIT');
      console.log(`SG products: inserted ${r.inserted}, unchanged ${r.unchanged}, `
        + `removed ${r.removed}, kept for shelves ${r.keptForShelves}; presentations ${r.presentations}; registrations ${r.registrations}; held back ${r.heldBack}.`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    writeMissingIngredients('hsa', missing);

    const { rows: [tally] } = await pool.query(
      `SELECT count(DISTINCT p.product_id) AS products, count(DISTINCT lower(p.brand)) AS brands,
              count(DISTINCT pi.drug_id) AS drugs
         FROM medguard.products p
         JOIN medguard.product_ingredients pi ON pi.product_id = p.product_id
        WHERE p.country_code = 'SG' AND p.retired_at IS NULL`
    );
    console.log(`SG total: ${tally.products} products under ${tally.brands} brands, on ${tally.drugs} drugs.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`HSA import failed: ${err.message}`);
  process.exit(1);
});
