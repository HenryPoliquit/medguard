#!/usr/bin/env node
// Best-effort enrichment of imported drugs with brand<->generic names and ATC
// drug-class tags, from the still-live RxNorm / RxClass public APIs (no key).
//
// This is OPTIONAL and NON-BLOCKING: the interaction data is fully usable
// without it. Drugs that RxNorm can't resolve keep NULL enrichment columns.
// Results are cached to db/data/rxnorm-cache.json so re-runs resume cheaply.
//
// Usage:  node db/enrich-rxnorm.js [--limit N]
// Requires: DB_* in .env, network access. Node 18+ (global fetch).

const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const CACHE_FILE = path.join(__dirname, 'data', 'rxnorm-cache.json');
const RXNAV = 'https://rxnav.nlm.nih.gov/REST';
const DELAY_MS = 60; // ~16 req/s, within RxNav's limits

const limitArg = process.argv.indexOf('--limit');
const LIMIT = limitArg > -1 ? parseInt(process.argv[limitArg + 1], 10) : Infinity;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}
function saveCache(cache) {
  // Write-then-rename so a crash mid-write can't truncate the live cache.
  const tmp = `${CACHE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache), 'utf8');
  fs.renameSync(tmp, CACHE_FILE);
}

// Returns parsed JSON on HTTP 2xx, or undefined on a transient failure
// (network error / non-2xx) so callers can avoid caching a failure as a miss.
async function getJson(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

// Resolve one drug name -> enrichment object, or null on a transient fetch
// failure (signals "don't cache, retry next run"). A successful lookup that
// simply finds no RxNorm match returns an all-null object, which IS cached.
async function resolveDrug(name) {
  const idData = await getJson(`${RXNAV}/rxcui.json?name=${encodeURIComponent(name)}&search=1`);
  if (idData === undefined) return null; // fetch failed — do not cache
  const rxcui = idData?.idGroup?.rxnormId?.[0];
  if (!rxcui) return { rxcui: null, generic: null, brands: [], atc_code: null, atc_name: null };

  await sleep(DELAY_MS);
  const related = await getJson(`${RXNAV}/rxcui/${rxcui}/related.json?tty=IN+BN`);
  const groups = related?.relatedGroup?.conceptGroup || [];
  const byTty = (tty) => (groups.find((g) => g.tty === tty)?.conceptProperties || []).map((c) => c.name);
  const generics = byTty('IN');
  const brands = byTty('BN');

  await sleep(DELAY_MS);
  const cls = await getJson(`${RXNAV}/rxclass/class/byRxcui.json?rxcui=${rxcui}&relaSource=ATC`);
  const infos = cls?.rxclassDrugInfoList?.rxclassDrugInfo || [];
  // RxClass returns every ATC class touching this concept, including ones from
  // combination products (e.g. simvastatin also appears under "simvastatin /
  // sitagliptin" = DPP-4). Pick the class assigned to the queried ingredient
  // itself: prefer the entry whose minConcept IS this rxcui, else a single-
  // ingredient (no "/") name match, else the first entry.
  const pick =
    infos.find((i) => i.minConcept?.rxcui === String(rxcui)) ||
    infos.find((i) => i.minConcept?.name && !i.minConcept.name.includes('/')) ||
    infos[0];
  const atc = pick?.rxclassMinConceptItem;

  return {
    rxcui,
    generic: generics[0] || null,
    brands: [...new Set(brands)],
    atc_code: atc?.classId || null,
    atc_name: atc?.className || null,
  };
}

async function main() {
  const pool = new Pool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    ssl: process.env.DB_SSL === 'true'
      ? { rejectUnauthorized: process.env.DB_SSL_INSECURE !== 'true' }
      : false,
  });

  const cache = loadCache();
  const { rows } = await pool.query(
    'SELECT drug_id, drug_name FROM medguard.drugs WHERE class_atc IS NULL AND generic_name IS NULL ORDER BY drug_id'
  );
  console.log(`${rows.length} drug(s) to enrich (cache has ${Object.keys(cache).length}).`);

  let done = 0;
  let hits = 0;
  for (const { drug_id, drug_name } of rows) {
    if (done >= LIMIT) break;
    let info = cache[drug_name];
    if (!info) {
      info = await resolveDrug(drug_name);
      if (info) {
        cache[drug_name] = info; // only cache a real result, never a transient failure
        if ((done + 1) % 25 === 0) saveCache(cache);
      }
      await sleep(DELAY_MS);
    }

    if (info && info.rxcui) {
      hits++;
      await pool.query(
        `UPDATE medguard.drugs
           SET generic_name = $2, brand_names = $3, class_atc = $4, class_name = $5
         WHERE drug_id = $1`,
        [drug_id, info.generic, info.brands.length ? info.brands : null, info.atc_code, info.atc_name]
      );
      if (info.atc_code) {
        await pool.query(
          `INSERT INTO medguard.drug_classes (drug_id, atc_code, class_name, source)
           SELECT $1::int, $2::varchar, $3::varchar, 'RxClass'
           WHERE NOT EXISTS (
             SELECT 1 FROM medguard.drug_classes WHERE drug_id = $1::int AND atc_code = $2::varchar
           )`,
          [drug_id, info.atc_code, info.atc_name]
        );
      }
    }
    done++;
    if (done % 50 === 0) console.log(`  ${done}/${rows.length} processed, ${hits} resolved`);
  }

  saveCache(cache);
  await pool.end();
  console.log(`Enrichment pass complete: ${done} processed, ${hits} resolved.`);
}

main().catch((err) => {
  console.error('Enrichment failed:', err.message);
  process.exit(1);
});
