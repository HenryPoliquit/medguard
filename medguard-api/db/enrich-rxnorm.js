#!/usr/bin/env node
// Optional enrichment (generic names, ATC classes) from RxNorm/RxClass, cached in
// db/data/rxnorm-cache.json.
// node db/enrich-rxnorm.js [--limit N]

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { SET_DISPLAY_CLASS } from './class-columns.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const CACHE_FILE = path.join(__dirname, 'data', 'rxnorm-cache.json');
const RXNAV = 'https://rxnav.nlm.nih.gov/REST';
const DELAY_MS = 60;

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
  const tmp = `${CACHE_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache), 'utf8');
  fs.renameSync(tmp, CACHE_FILE);
}

// undefined on a transient failure, so it is not cached as a miss.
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

// In order of preference, so "Heparin" is heparin, not "heparin, porcine".
const IDENTITY_TTYS = ['IN', 'PIN', 'MIN'];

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

// EXACT matches only: the first normalized match was often a neighbour ("Omeprazole" came back as
// esomeprazole).
// Unknown beats wrong.
async function resolveDrug(name, ddinterNames) {
  const idData = await getJson(`${RXNAV}/rxcui.json?name=${encodeURIComponent(name)}&search=0`);
  if (idData === undefined) return null;
  const ids = idData?.idGroup?.rxnormId || [];

  if (!ids.length) {
    // A route variant shares its parent's identity.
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
  if (!identity) return { ...UNRESOLVED, rejected: ids[0] };

  await sleep(DELAY_MS);
  let brands = await brandsOf(identity.rxcui);
  if (brands === undefined) return null;

  // A precise ingredient with no brands borrows its parent's, unless another DDInter drug is named
  // after the parent.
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
  // A drug with no class is treated as published, so an empty list is not a safe default.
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
    // ALL classes: storing one made duplication detection miss two NSAIDs.
    atc_code: atcAll[0]?.code || null,
    atc_name: atcAll[0]?.name || null,
    atc_all: atcAll,
  };
}

// Combination-only classes are dropped while the drug has its own (simvastatin is no DPP-4
// inhibitor).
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
  return [...seen.values()];
}

async function main() {
  const pool = new Pool(adminPoolConfig());

  const cache = loadCache();
  const classesOnly = process.argv.includes('--classes');
  const rebrand = process.argv.includes('--brands');
  const query = classesOnly
    ? 'SELECT drug_id, drug_name FROM medguard.drugs WHERE class_atc IS NOT NULL ORDER BY drug_id'
    : rebrand
      ? 'SELECT drug_id, drug_name FROM medguard.drugs WHERE generic_name IS NOT NULL ORDER BY drug_id'
      : 'SELECT drug_id, drug_name FROM medguard.drugs WHERE generic_name IS NULL ORDER BY drug_id';
  const { rows: selected } = await pool.query(query);
  const rows = rebrand ? selected.filter((r) => !cache[r.drug_name]?.brands?.length) : selected;
  console.log(`${rows.length} drug(s) to enrich (cache has ${Object.keys(cache).length}).`);
  const { rows: all } = await pool.query('SELECT lower(drug_name) AS name FROM medguard.drugs');
  const ddinterNames = new Set(all.map((r) => r.name));

  let done = 0;
  let hits = 0;
  const misses = [];
  for (const { drug_id, drug_name } of rows) {
    if (done >= LIMIT) break;
    let info = rebrand ? null : cache[drug_name];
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
        cache[drug_name] = info;
        if ((done + 1) % 25 === 0) saveCache(cache);
      }
      await sleep(DELAY_MS);
    }
    if (info && !info.rxcui) misses.push(drug_name);

    if (info && info.rxcui) {
      hits++;
      await pool.query(
        'UPDATE medguard.drugs SET generic_name = $2 WHERE drug_id = $1',
        [drug_id, info.generic]
      );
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
  // Over every drug, so a rule change reaches an already enriched database.
  const shown = await pool.query(SET_DISPLAY_CLASS);
  await pool.end();
  console.log(`Enrichment pass complete: ${done} processed, ${hits} resolved.`);
  console.log(`Display class changed on ${shown.rowCount} drug(s).`);
  if (misses.length) console.log(`No exact RxNorm match for ${misses.length}: ${misses.join(', ')}`);
}

main().catch((err) => {
  console.error('Enrichment failed:', err.message);
  process.exit(1);
});
