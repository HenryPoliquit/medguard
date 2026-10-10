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

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';

const { Pool } = pg; // pg is CommonJS — no named ESM exports
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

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
  let brands = byTty('BN');

  // A name search does not always land on the INGREDIENT concept. "Amoxicillin"
  // resolves to 133008, a PIN ("amoxicillin trihydrate"), and a PIN has no brand
  // relations at all, so the drug came back with zero brands while the ingredient
  // concept (723) has twelve. Re-anchor to the ingredient before asking for brands
  // and classes. The IN concept is already in the response above, so this costs a
  // request only when the first lookup actually missed.
  const inConcept = (groups.find((g) => g.tty === 'IN')?.conceptProperties || [])[0];
  let anchor = rxcui;
  if (inConcept?.rxcui && inConcept.rxcui !== String(rxcui)) {
    anchor = inConcept.rxcui;
    await sleep(DELAY_MS);
    const viaIngredient = await getJson(`${RXNAV}/rxcui/${anchor}/related.json?tty=BN`);
    const found = (viaIngredient?.relatedGroup?.conceptGroup || [])
      .find((g) => g.tty === 'BN')?.conceptProperties || [];
    if (found.length) brands = found.map((c) => c.name);
  }

  await sleep(DELAY_MS);
  const atcAll = await resolveAtc(anchor);

  return {
    rxcui,
    ingredient_rxcui: anchor,
    generic: generics[0] || null,
    brands: [...new Set(brands)],
    // One class for display, and ALL of them for anything that reasons over classes.
    // A drug commonly carries several: ibuprofen is M01AE (propionic acid derivatives),
    // M02AA (topical), G02CC, R02AX and C01EB (ductus arteriosus). Storing only one
    // made therapeutic-duplication detection miss two NSAIDs together, which is the
    // textbook case it exists to catch.
    atc_code: atcAll[0]?.code || null,
    atc_name: atcAll[0]?.name || null,
    atc_all: atcAll,
  };
}

// Every ATC class RxClass assigns to the INGREDIENT itself. Entries whose minConcept is
// a combination product are dropped: simvastatin appears under DPP-4 inhibitors only
// because "simvastatin / sitagliptin" exists, and it is not a DPP-4 inhibitor.
async function resolveAtc(rxcui) {
  const cls = await getJson(`${RXNAV}/rxclass/class/byRxcui.json?rxcui=${rxcui}&relaSource=ATC`);
  const infos = cls?.rxclassDrugInfoList?.rxclassDrugInfo || [];
  const own = infos.filter((i) => i.minConcept?.rxcui === String(rxcui));
  const use = own.length ? own : infos.filter((i) => !i.minConcept?.name?.includes('/'));
  const seen = new Map();
  for (const i of use) {
    const item = i.rxclassMinConceptItem;
    if (item?.classId && !seen.has(item.classId)) {
      seen.set(item.classId, { code: item.classId, name: item.className });
    }
  }
  // Order only decides which one gets displayed; every entry is stored either way.
  // ATC groups that describe a ROUTE rather than a therapeutic role sort last, so a
  // systemic classification is preferred for display: naproxen shows as a propionic
  // acid derivative rather than as a vaginal anti-inflammatory. Where a drug has
  // several genuinely systemic classes the choice stays arbitrary, which is why
  // nothing that makes a decision reads this field.
  const routeSpecific = (code) => /^(D|S)/.test(code) || /^(M02|G02C|R02|A01)/.test(code);
  return [...seen.values()].sort((a, b) => {
    const byRoute = Number(routeSpecific(a.code)) - Number(routeSpecific(b.code));
    return byRoute || a.code.localeCompare(b.code);
  });
}

async function main() {
  const pool = new Pool(adminPoolConfig());

  const cache = loadCache();
  // --classes re-runs over drugs that already resolved, to backfill the full ATC list
  // for cache entries written before atc_all existed. It reuses the cached rxcui, so it
  // costs one request per drug instead of three.
  const classesOnly = process.argv.includes('--classes');
  // --brands re-resolves drugs that came back with no brand names, ignoring what the
  // cache holds for them. Needed once, after the ingredient re-anchoring fix: those
  // entries were cached from a PIN concept that has no brand relations, so the cached
  // empty list is wrong rather than merely absent.
  const rebrand = process.argv.includes('--brands');
  const query = classesOnly
    ? 'SELECT drug_id, drug_name FROM medguard.drugs WHERE class_atc IS NOT NULL ORDER BY drug_id'
    : rebrand
      ? 'SELECT drug_id, drug_name FROM medguard.drugs WHERE brand_names IS NULL AND generic_name IS NOT NULL ORDER BY drug_id'
      : 'SELECT drug_id, drug_name FROM medguard.drugs WHERE class_atc IS NULL AND generic_name IS NULL ORDER BY drug_id';
  const { rows } = await pool.query(query);
  console.log(`${rows.length} drug(s) to enrich (cache has ${Object.keys(cache).length}).`);

  let done = 0;
  let hits = 0;
  for (const { drug_id, drug_name } of rows) {
    if (done >= LIMIT) break;
    let info = rebrand ? null : cache[drug_name];
    // A cache entry written before atc_all existed is incomplete, not absent. Top it up
    // from the rxcui it already holds rather than resolving the drug from scratch.
    if (info?.rxcui && !Array.isArray(info.atc_all)) {
      const atcAll = await resolveAtc(info.ingredient_rxcui || info.rxcui);
      if (atcAll.length) {
        info = { ...info, atc_all: atcAll, atc_code: atcAll[0].code, atc_name: atcAll[0].name };
        cache[drug_name] = info;
        if ((done + 1) % 25 === 0) saveCache(cache);
      }
      await sleep(DELAY_MS);
    }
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
      // All of them, not just the display one. Anything that reasons over drug class
      // (therapeutic duplication, the public same-class verdict) reads this table.
      for (const cls of info.atc_all?.length ? info.atc_all : [{ code: info.atc_code, name: info.atc_name }]) {
        if (!cls.code) continue;
        await pool.query(
          `INSERT INTO medguard.drug_classes (drug_id, atc_code, class_name, source)
           SELECT $1::int, $2::varchar, $3::varchar, 'RxClass'
           WHERE NOT EXISTS (
             SELECT 1 FROM medguard.drug_classes WHERE drug_id = $1::int AND atc_code = $2::varchar
           )`,
          [drug_id, cls.code, cls.name]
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
