#!/usr/bin/env node
// Which held-back ingredient keys are genuinely absent from DDInter: writes
// db/data/ingredients-reviewed-absent.json, which the product importers read so a held-back
// product may say "contains carbocisteine, which DDInter has no data for". Every key not in
// that file says only that MedGuard could not match the register's text, because most are
// parse failures and calling losartan "not in DDInter" would be false (spec §6.3).
//
// A key is reviewed absent when RxNorm's exact match (search=0) finds a concept for it, and
// neither that concept nor its ingredient (for a salt or precise form) is a DDInter drug:
// not by the rxcui any drug was enriched as (rxnorm-cache.json), and not by name. A key
// RxNorm does not know stays unreviewed. Keys DDInter holds only as variants are skipped:
// they have their own reason.
//
// It calls RxNav (about two requests a key), so it is NOT part of db:rebuild. Run it after
// the importers, and again whenever the drug list or the held-back list changes; read the
// diff before committing. It writes only when every lookup answered.
//
// Usage: node db/review-missing.js     (npm run db:review-missing)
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
// Every concept a drug was enriched as, and the ingredient each belongs to: Megestrol acetate
// is cached as its precise form, so "megestrol" reaches it only through the ingredient
// (rxnorm-ingredient-of.json, as db/import-rxnorm-products.js reads it).
const read = (file) => JSON.parse(fs.readFileSync(path.join(here, 'data', file), 'utf8'));
const cache = read('rxnorm-cache.json');
const ingredientOf = read('rxnorm-ingredient-of.json');
const enriched = new Set(Object.values(cache)
  .flatMap((e) => [e.rxcui, e.ingredient_rxcui, ingredientOf[e.rxcui]]).filter(Boolean));

console.log(`${keys.length} held-back keys to review, against ${names.size} drug names.`);
const absent = [];
let done = 0;
await each(keys, async (key) => {
  // RxNorm keys carry their precise form: "lactate (precise form 28393)".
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
