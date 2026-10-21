#!/usr/bin/env node
// Singapore brand names, from HSA's "Listing of Registered Therapeutic Products".
//
// Source:  https://data.gov.sg/datasets/d_767279312753558cbf19d48344577084/view
// Licence: open, via data.gov.sg. Attributed on the SPA About page — that is a licence
//          obligation, not a courtesy.
//
// Why this exists: drugs.brand_names comes from RxNorm and is therefore American. A
// Singaporean searching "Panadol" got nothing and was offered "Tylenol". Brand identity
// is jurisdictional; drug_brands records the jurisdiction.
//
// Like db/enrich-rxnorm.js this is BEST-EFFORT and non-blocking: the interaction data is
// fully usable without it, unmatched products are reported rather than guessed, and the
// download is cached so a re-run needs no network.
//
// Usage:
//   node db/import-hsa.js              download (or reuse cache), normalise, store
//   node db/import-hsa.js --refresh    ignore the cache and re-download
//   node db/import-hsa.js --dry-run    report what would be stored, write nothing
//
// Requires: DB_* in .env. Network only on the first run or with --refresh.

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
import { REBUILD_BRAND_NAMES } from './brand-columns.js';
import { titleCaseBrand } from './brand-case.js';
import { partitionProducts, syncProducts } from './products.js';
import { writeMissingIngredients } from './missing-ingredients.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const CACHE_FILE = path.join(__dirname, 'data', 'hsa-products.csv');
const DATASET_ID = 'd_767279312753558cbf19d48344577084';
const POLL_URL = `https://api-open.data.gov.sg/v1/public/api/datasets/${DATASET_ID}/poll-download`;

const REFRESH = process.argv.includes('--refresh');
const DRY_RUN = process.argv.includes('--dry-run');

// data.gov.sg hands back a short-lived signed URL rather than the file itself.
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
  fs.renameSync(tmp, CACHE_FILE); // write-then-rename: a crash can't truncate the cache
  return text;
}

// RFC 4180 enough for this file: quoted fields, doubled quotes, embedded newlines.
// A dependency for this would be a dependency for 20 lines — the same reasoning that
// keeps db/import-ddinter.js on Postgres \copy rather than a CSV library.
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

  // Resolve every candidate ingredient in ONE query rather than per row. The four name
  // columns are matched by the shared fragment, so this cannot disagree with how the
  // rest of MedGuard resolves a name.
  const candidates = new Map(); // normalised ingredient -> [{ brand, raw }]
  // Legal status is collected for EVERY resolvable product, including the ones with no
  // recoverable brand: an unbranded generic still needs a prescription or does not.
  const statuses = new Map(); // normalised ingredient -> Set<status>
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
      // An unmapped classification is REPORTED, never defaulted. Guessing "general"
      // would tell the public a prescription medicine is off-the-shelf.
      counts.noStatus++;
    }

    // House casing applied here, where the brand string is created. The register is
    // 88% ALL CAPS and RxNorm is title case; one convention downstream.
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

  // Every row as a product, combinations included (spec: one product model).
  const products = productCandidates(rows);

  const pool = new Pool(adminPoolConfig());
  try {
    // Union: an ingredient can carry a legal status with no brand recovered.
    const names = [...new Set([...candidates.keys(), ...statuses.keys()])];
    // Resolved in the same one query: the ingredients of every product, combinations too.
    const allNames = [...new Set([...names, ...products.candidates.flatMap((c) => c.ingredients)])];
    // Deliberately NOT the shared four-column match: brand_names is excluded.
    //
    // An HSA active-ingredient string is a generic name, so matching it against brand
    // names is wrong on its own terms — and because this importer WRITES to
    // brand_names, including it would make the import feed itself: each run would
    // resolve ingredients against brands the previous run stored, and the result would
    // depend on how many times it had been run. It does not converge in a way anyone
    // should have to reason about. Three columns, and the import is deterministic.
    //
    // An ingredient can match more than one drug: a route variant shares its parent's
    // generic ("Miconazole (topical)"), and a wrong RxNorm generic once made "trastuzumab"
    // match Trastuzumab deruxtecan as well as Trastuzumab. It goes to ONE drug, chosen by
    // rule rather than by whichever row the join returned last, so a rebuild reproduces
    // it: the drug of exactly that name, then an alias match, then the lowest id.
    const { rows: matched } = await pool.query(
      `SELECT q.name AS ingredient, d.drug_id
         FROM unnest($1::text[]) AS q(name)
         JOIN medguard.drugs d
           ON lower(d.drug_name)    = q.name
           OR lower(d.generic_name) = q.name
           OR EXISTS (SELECT 1 FROM unnest(d.alt_names) a WHERE lower(a) = q.name)
        ORDER BY q.name,
                 (lower(d.drug_name) = q.name) DESC,
                 EXISTS (SELECT 1 FROM unnest(d.alt_names) a WHERE lower(a) = q.name) DESC,
                 d.drug_id`,
      [allNames]
    );
    const drugFor = new Map();
    for (const r of matched) if (!drugFor.has(r.ingredient)) drugFor.set(r.ingredient, r.drug_id);

    // Unresolved ingredients are REPORTED, never dropped silently. Most are genuine
    // coverage gaps rather than normalisation failures — DDInter publishes no bulk file
    // for ATC C, G, J, M, N or S, so etoricoxib and gliclazide are simply absent.
    const unresolved = names
      .filter((n) => !drugFor.has(n))
      .map((n) => [n, (candidates.get(n) || []).length])
      .sort((a, b) => b[1] - a[1]);

    let pairs = 0;
    const toStore = [];
    for (const [ingredient, list] of candidates) {
      const drugId = drugFor.get(ingredient);
      if (!drugId) continue;
      for (const { brand } of list) { toStore.push([drugId, brand]); pairs++; }
    }

    // Over the single-ingredient names, so the figure stays comparable with earlier runs;
    // combination-only ingredients are counted on their own line.
    const resolvedSingles = names.filter((n) => drugFor.has(n)).length;
    const pct = names.length ? ((100 * resolvedSingles) / names.length).toFixed(1) : '0.0';
    console.log(`  resolved ${resolvedSingles}/${names.length} ingredients (${pct}%)`);
    const comboOnly = allNames.length - names.length;
    console.log(`  combination-only ingredients: ${allNames.filter((n) => !names.includes(n) && drugFor.has(n)).length}/${comboOnly} resolved`);
    console.log(`  unresolved (top 10, by product count):`);
    for (const [n, c] of unresolved.slice(0, 10)) console.log(`    ${String(c).padStart(4)}  ${n}`);
    console.log(`  ${pairs} brand rows to store, on ${drugFor.size} drugs`);

    const { complete, missing } = partitionProducts(products.candidates, drugFor);
    const combos = complete.filter((p) => p.drugIds.length > 1).length;
    console.log(`  products: ${complete.length} complete, ${combos} of them combinations `
      + `(from ${products.counts.combination} combination rows, all skipped before); `
      + `${products.candidates.length - complete.length} held back with an ingredient DDInter lacks.`);

    if (DRY_RUN) {
      console.log('--dry-run: nothing written.');
      return;
    }

    // One statement, ON CONFLICT DO NOTHING against the (drug_id, country_code,
    // lower(brand)) unique index — so a re-run is free and case variants collapse.
    const res = await pool.query(
      `INSERT INTO medguard.drug_brands (drug_id, brand, country_code, source)
       SELECT v.drug_id, v.brand, 'SG', 'hsa'
         FROM unnest($1::int[], $2::text[]) AS v(drug_id, brand)
       ON CONFLICT DO NOTHING`,
      [toStore.map((p) => p[0]), toStore.map((p) => p[1])]
    );
    console.log(`Stored ${res.rowCount} new SG brand rows.`);

    // One row per DISTINCT status: an ingredient sold both on prescription and over the
    // counter, in different preparations, produces two rows and the UI reports that it
    // varies rather than picking one and being wrong about the other.
    const statusRows = [];
    for (const [ingredient, set] of statuses) {
      const drugId = drugFor.get(ingredient);
      if (!drugId) continue;
      for (const s of set) statusRows.push([drugId, s]);
    }
    const statusRes = await pool.query(
      `INSERT INTO medguard.drug_legal_status (drug_id, country_code, status, source)
       SELECT v.drug_id, 'SG', v.status, 'hsa'
         FROM unnest($1::int[], $2::text[]) AS v(drug_id, status)
       ON CONFLICT DO NOTHING`,
      [statusRows.map((r) => r[0]), statusRows.map((r) => r[1])]
    );
    console.log(`Stored ${statusRes.rowCount} new SG legal-status rows `
      + `(${statusRows.length} total, on ${new Set(statusRows.map((r) => r[0])).size} drugs).`);

    // The product model: the same brands as products, plus the combinations. Written in
    // one transaction through the shared writer, which touches no other source's rows.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const r = await syncProducts(client, { countryCode: 'SG', source: 'hsa', products: complete });
      await client.query('COMMIT');
      console.log(`SG products: inserted ${r.inserted}, unchanged ${r.unchanged}, `
        + `removed ${r.removed}, kept for shelves ${r.keptForShelves}.`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    writeMissingIngredients('hsa', missing);

    // drug_brands is the source of truth; drugs.brand_names is the derived resolution
    // cache every lookup reads. Without this the SG brands would be recorded and still
    // not findable, which is the opposite of the point.
    await pool.query(REBUILD_BRAND_NAMES);
    const { rows: [tally] } = await pool.query(
      `SELECT count(*) AS brands, count(DISTINCT drug_id) AS drugs
         FROM medguard.drug_brands WHERE country_code = 'SG'`
    );
    console.log(`SG total: ${tally.brands} brands on ${tally.drugs} drugs. Resolution column rebuilt.`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`HSA import failed: ${err.message}`);
  process.exit(1);
});
