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

const UNRESOLVED = { rxcui: null, generic: null, brands: [], atc_code: null, atc_name: null };

// What a DDInter drug name can stand for: an ingredient (IN), a precise ingredient DDInter
// lists in its own right (PIN: hydrocortisone butyrate, isosorbide mononitrate,
// trastuzumab deruxtecan), or a fixed combination (MIN: pancrelipase). In that order of
// preference, so "Heparin" is heparin and not its "heparin, porcine" form.
const IDENTITY_TTYS = ['IN', 'PIN', 'MIN'];

// A route or formulation variant DDInter lists separately: "Acyclovir (topical)".
const QUALIFIED = /^(.*\S)\s*\([^()]*\)\s*$/;

const brandsOf = async (rxcui) => {
  const res = await getJson(`${RXNAV}/rxcui/${rxcui}/related.json?tty=BN`);
  if (res === undefined) return undefined;
  return (res?.relatedGroup?.conceptGroup || []).flatMap((g) => g.conceptProperties || []).map((c) => c.name);
};
const conceptsRelated = async (rxcui, tty) => {
  const res = await getJson(`${RXNAV}/rxcui/${rxcui}/related.json?tty=${tty}`);
  if (res === undefined) return undefined;
  return (res?.relatedGroup?.conceptGroup || []).flatMap((g) => g.conceptProperties || []);
};

// Resolve one drug name -> enrichment object, or null on a transient fetch failure
// (signals "don't cache, retry next run"). A name with no exact match returns an
// all-null object, which IS cached.
//
// EXACT matches only, and the name, brands and classes all come from the concept that was
// matched. RxNorm's exact match already includes its synonyms, which is how Salbutamol
// finds albuterol and Rifampicin finds rifampin. This used to search with the normalized
// match and take the first result, which is often a NEIGHBOUR of the drug: "Hydrocortisone"
// came back as the combination "hydrocortisone / lactate", "Omeprazole" as esomeprazole,
// "Chlorpheniramine" as chlorine. The first ingredient related to that neighbour was then
// stored as the generic, with its brands and classes, so Nexium resolved to Omeprazole
// and Compare told the public that hydrocortisone is lactate. Unknown beats wrong: a name
// with no exact match stays unenriched, and the run reports it.
//
// `ddinterNames` is every DDInter drug name, lower-cased: see the parent-brand rule below.
async function resolveDrug(name, ddinterNames) {
  const idData = await getJson(`${RXNAV}/rxcui.json?name=${encodeURIComponent(name)}&search=0`);
  if (idData === undefined) return null; // fetch failed — do not cache
  const ids = idData?.idGroup?.rxnormId || [];

  if (!ids.length) {
    // A route variant is the same molecule as its parent, so it takes the parent's
    // identity and shares its generic; test/integration.test.js allows exactly that.
    const base = name.match(QUALIFIED)?.[1];
    if (!base) return { ...UNRESOLVED };
    const info = await resolveDrug(base, ddinterNames);
    return info && { ...info, via: base };
  }

  let identity = null;
  for (const rxcui of ids.slice(0, 3)) {
    await sleep(DELAY_MS);
    const props = await getJson(`${RXNAV}/rxcui/${rxcui}/properties.json`);
    if (props === undefined) return null;
    const p = props?.properties;
    const rank = IDENTITY_TTYS.indexOf(p?.tty);
    if (rank > -1 && (!identity || rank < identity.rank)) identity = { rxcui, tty: p.tty, name: p.name, rank };
  }
  // A brand or a clinical drug is not what a DDInter drug name stands for.
  if (!identity) return { ...UNRESOLVED, rejected: ids[0] };

  await sleep(DELAY_MS);
  let brands = await brandsOf(identity.rxcui);
  if (brands === undefined) return null;

  // A precise ingredient often carries its own brands (Locoid for hydrocortisone
  // butyrate). Where it has none, its parent's are borrowed: valproic acid is sold as
  // valproate, and clavulanic acid must keep Augmentin or that box silently resolves to
  // amoxicillin alone. Never when another DDInter drug is named after the parent or one of
  // its precise forms, because the parent's boxes are that drug's: trastuzumab
  // deruxtecan must not acquire Herceptin, nor iodide I-131 the iodine antiseptics.
  if (identity.tty === 'PIN' && !brands.length) {
    await sleep(DELAY_MS);
    const parents = await conceptsRelated(identity.rxcui, 'IN');
    if (parents === undefined) return null;
    if (parents.length === 1) {
      await sleep(DELAY_MS);
      const forms = await conceptsRelated(parents[0].rxcui, 'PIN');
      if (forms === undefined) return null;
      const self = name.toLowerCase();
      const taken = [parents[0], ...forms].some((c) => c.name.toLowerCase() !== self
        && ddinterNames.has(c.name.toLowerCase()));
      if (!taken) {
        await sleep(DELAY_MS);
        brands = await brandsOf(parents[0].rxcui);
        if (brands === undefined) return null;
      }
    }
  }

  await sleep(DELAY_MS);
  let atcAll = await resolveAtc(identity.rxcui);
  if (atcAll === null) return null;
  // A precise ingredient with no class of its own takes its parent's: clorazepic acid is
  // classed as clorazepate (N05BA). Classes decide the "not checkable" flag, and a drug with
  // none is silently treated as published, so an empty list is not a safe default here.
  if (identity.tty === 'PIN' && !atcAll.length) {
    await sleep(DELAY_MS);
    const parents = await conceptsRelated(identity.rxcui, 'IN');
    if (parents === undefined) return null;
    if (parents.length === 1) {
      await sleep(DELAY_MS);
      atcAll = await resolveAtc(parents[0].rxcui);
      if (atcAll === null) return null;
    }
  }

  return {
    rxcui: identity.rxcui,
    tty: identity.tty,
    generic: identity.name,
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

// Every ATC class RxClass assigns to this concept itself, or null on a transient failure.
// Entries whose minConcept is a combination product are dropped while the drug has a class
// of its own: simvastatin appears under DPP-4 inhibitors only because "simvastatin /
// sitagliptin" exists, and it is not a DPP-4 inhibitor. A drug that exists ONLY in
// combinations keeps theirs, since that is its therapeutic class: dalfopristin is J01FG,
// norgestimate G03AA, paritaprevir J05AP.
async function resolveAtc(rxcui) {
  const cls = await getJson(`${RXNAV}/rxclass/class/byRxcui.json?rxcui=${rxcui}&relaSource=ATC`);
  if (cls === undefined) return null;
  const infos = cls?.rxclassDrugInfoList?.rxclassDrugInfo || [];
  const own = infos.filter((i) => i.minConcept?.rxcui === String(rxcui));
  const single = infos.filter((i) => !i.minConcept?.name?.includes('/'));
  const use = own.length ? own : single.length ? single : infos;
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
  const { rows: all } = await pool.query('SELECT lower(drug_name) AS name FROM medguard.drugs');
  const ddinterNames = new Set(all.map((r) => r.name));

  let done = 0;
  let hits = 0;
  const misses = [];
  for (const { drug_id, drug_name } of rows) {
    if (done >= LIMIT) break;
    let info = rebrand ? null : cache[drug_name];
    // A cache entry written before atc_all existed is incomplete, not absent. Top it up
    // from the rxcui it already holds rather than resolving the drug from scratch.
    if (info?.rxcui && !Array.isArray(info.atc_all)) {
      const atcAll = await resolveAtc(info.ingredient_rxcui || info.rxcui);
      if (atcAll?.length) {
        info = { ...info, atc_all: atcAll, atc_code: atcAll[0].code, atc_name: atcAll[0].name };
        cache[drug_name] = info;
        if ((done + 1) % 25 === 0) saveCache(cache);
      }
      await sleep(DELAY_MS);
    }
    if (!info) {
      info = await resolveDrug(drug_name, ddinterNames);
      if (info) {
        cache[drug_name] = info; // only cache a real result, never a transient failure
        if ((done + 1) % 25 === 0) saveCache(cache);
      }
      await sleep(DELAY_MS);
    }
    if (info && !info.rxcui) misses.push(drug_name);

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
  // Reported, never dropped silently: each of these keeps NULL enrichment, so it resolves
  // only by its DDInter name and carries no class.
  if (misses.length) console.log(`No exact RxNorm match for ${misses.length}: ${misses.join(', ')}`);
}

main().catch((err) => {
  console.error('Enrichment failed:', err.message);
  process.exit(1);
});
