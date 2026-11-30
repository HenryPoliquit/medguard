#!/usr/bin/env node
// Writes db/data/ingredients-reviewed-absent.json: keys RxNorm knows whose concept is no DDInter
// drug. Not in db:rebuild.
// npm run db:review-missing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { get, each } from './rxnav.js';
import { MISSING_FILE } from './missing-ingredients.js';
import { REVIEWED_FILE, mayBeAbsent } from './held-back.js';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '..', '.env'));

const list = JSON.parse(fs.readFileSync(MISSING_FILE, 'utf8'));
const keys = [...new Set(['hsa', 'phfda', 'rxnorm'].flatMap((s) => Object.keys(list[s] ?? {})))]
  .filter((k) => !k.includes(', held back:'))
  .sort();

const pool = new pg.Pool(adminPoolConfig());
const { rows: drugs } = await pool.query('SELECT drug_name, generic_name, alt_names FROM medguard.drugs');
await pool.end();
const drugNames = drugs.map((d) => d.drug_name.toLowerCase());
const names = new Set(drugs.flatMap((d) => [d.drug_name, d.generic_name, ...(d.alt_names ?? [])])
  .filter(Boolean).map((n) => n.toLowerCase()));
const read = (file) => JSON.parse(fs.readFileSync(path.join(here, 'data', file), 'utf8'));
const cache = read('rxnorm-cache.json');
const ingredientOf = read('rxnorm-ingredient-of.json');
const enriched = new Set(Object.values(cache)
  .flatMap((e) => [e.rxcui, e.ingredient_rxcui, ingredientOf[e.rxcui]]).filter(Boolean));

console.log(`${keys.length} held-back keys to review, against ${names.size} drug names.`);
const absent = [];
let done = 0;
await each(keys, async (key) => {
  const name = key.replace(/ \(precise form \d+\)$/, '');
  const ids = (await get(`/rxcui.json?name=${encodeURIComponent(name)}&search=0`))?.idGroup?.rxnormId ?? [];
  if (ids.length) {
    const related = await get(`/rxcui/${ids[0]}/related.json?tty=IN`);
    const ingredients = (related?.relatedGroup?.conceptGroup ?? []).flatMap((g) => g.conceptProperties ?? []);
    const props = (await get(`/rxcui/${ids[0]}/properties.json`))?.properties;
    const concepts = [{ rxcui: ids[0], name: props?.name }, ...ingredients];
    const inDdinter = concepts.some((c) => enriched.has(c.rxcui) || names.has(String(c.name ?? '').toLowerCase()));
    if (!inDdinter && mayBeAbsent(name, drugNames)) absent.push(key);
  }
  if (++done % 200 === 0) console.log(`${done}/${keys.length}`);
});

absent.sort();
fs.writeFileSync(`${REVIEWED_FILE}.tmp`, `${JSON.stringify({
  method: 'RxNorm exact match (search=0) exists, and neither it nor its ingredient is a DDInter drug by enriched rxcui or by name',
  reviewed: new Date().toISOString().slice(0, 10),
  keys: absent,
}, null, 1)}\n`);
fs.renameSync(`${REVIEWED_FILE}.tmp`, REVIEWED_FILE);
console.log(`Wrote ${REVIEWED_FILE}: ${absent.length} of ${keys.length} keys reviewed absent.`);
