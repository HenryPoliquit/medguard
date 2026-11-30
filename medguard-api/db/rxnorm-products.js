#!/usr/bin/env node
// Asks RxNorm what each US brand is (SBD, BPCK); one brand with two ingredient sets is two
// products. Not in db:rebuild.
// npm run db:rxnorm-products [--only A,B] [--ingredients]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, each } from './rxnav.js';
import { productSets } from './products.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const CACHE = path.join(here, 'data', 'rxnorm-cache.json');
const OUT = path.join(here, 'data', 'rxnorm-products.json');
const INGREDIENT_OF = path.join(here, 'data', 'rxnorm-ingredient-of.json');

const onlyArg = process.argv.indexOf('--only');
const ONLY = onlyArg > -1 ? process.argv[onlyArg + 1].split(',').map((s) => s.trim()) : null;
const INGREDIENTS_ONLY = process.argv.includes('--ingredients');

const memo = new Map();
const rxnav = (p) => memo.get(p) ?? memo.set(p, get(p)).get(p);
const concepts = (res, group) => (res?.[group]?.conceptGroup ?? []).flatMap((g) => g.conceptProperties ?? []);
const byCodePoint = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// getDrugs also answers for ingredient names, so the name must end with "[<brand>]".
async function brandedDrugs(brand) {
  const res = await rxnav(`/drugs.json?name=${encodeURIComponent(brand)}`);
  const tag = `[${brand.toLowerCase()}]`;
  return concepts(res, 'drugGroup')
    .filter((c) => (c.tty === 'SBD' || c.tty === 'BPCK') && c.name.toLowerCase().endsWith(tag));
}

async function ingredientsOf(rxcui) {
  const res = await rxnav(`/rxcui/${rxcui}/related.json?tty=IN+PIN`);
  const all = concepts(res, 'relatedGroup');
  const pins = all.filter((c) => c.tty === 'PIN');
  const parentOf = new Map();
  for (const pin of pins) {
    const parent = concepts(await rxnav(`/rxcui/${pin.rxcui}/related.json?tty=IN`), 'relatedGroup')[0];
    if (parent) parentOf.set(parent.rxcui, pin.rxcui);
  }
  return all.filter((c) => c.tty === 'IN')
    .map((c) => ({ in: c.rxcui, pin: parentOf.get(c.rxcui) ?? null, name: c.name }));
}

async function writeIngredientOf(cache) {
  const ids = [...new Set(Object.values(cache).flatMap((e) => [e.rxcui, e.ingredient_rxcui]).filter(Boolean))]
    .sort(byCodePoint);
  const out = {};
  await each(ids, async (rxcui) => {
    const ins = concepts(await rxnav(`/rxcui/${rxcui}/related.json?tty=IN`), 'relatedGroup');
    if (ins.length === 1) out[rxcui] = ins[0].rxcui;
  });
  const sorted = Object.fromEntries(Object.keys(out).sort(byCodePoint).map((k) => [k, out[k]]));
  fs.writeFileSync(`${INGREDIENT_OF}.tmp`, `${JSON.stringify(sorted, null, 1)}\n`);
  fs.renameSync(`${INGREDIENT_OF}.tmp`, INGREDIENT_OF);
  console.log(`Wrote ${path.basename(INGREDIENT_OF)}: the ingredient of ${Object.keys(sorted).length} of ${ids.length} cached concept(s).`);
}

async function main() {
  const cache = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
  if (INGREDIENTS_ONLY) return writeIngredientOf(cache);
  const all = [...new Set(Object.values(cache).flatMap((e) => e.brands ?? []))].sort(byCodePoint);
  const brands = ONLY ?? all;
  console.log(`${brands.length} brand(s) to look up${ONLY ? '' : ` (every brand in ${path.basename(CACHE)})`}.`);

  const out = {};
  let done = 0;
  await each(brands, async (brand) => {
    const sbds = [];
    for (const c of await brandedDrugs(brand)) sbds.push({ rxcui: c.rxcui, ingredients: await ingredientsOf(c.rxcui) });
    out[brand] = productSets(sbds.filter((s) => s.ingredients.length));
    done += 1;
    if (!ONLY && done % 250 === 0) console.log(`  ${done}/${brands.length}`);
  });

  const sorted = Object.fromEntries(Object.keys(out).sort(byCodePoint).map((k) => [k, out[k]]));
  if (ONLY) {
    for (const [brand, sets] of Object.entries(sorted)) {
      console.log(`${brand}:`);
      if (!sets.length) console.log('  (no branded drugs)');
      for (const s of sets) {
        console.log(`  ${s.ingredients.map((i) => (i.pin ? `${i.name} [PIN ${i.pin}]` : i.name)).join(' + ')}  (${s.sbds.length} SBD)`);
      }
    }
    return;
  }

  const products = Object.values(sorted).reduce((n, sets) => n + sets.length, 0);
  const none = Object.values(sorted).filter((sets) => !sets.length).length;
  fs.writeFileSync(`${OUT}.tmp`, `${JSON.stringify(sorted, null, 1)}\n`);
  fs.renameSync(`${OUT}.tmp`, OUT);
  console.log(`Wrote ${path.basename(OUT)}: ${products} product(s) under ${brands.length - none} brand(s); ${none} brand(s) with no branded drug.`);
  await writeIngredientOf(cache);
}

main().catch((err) => {
  console.error(`RxNorm product harvest failed, nothing written: ${err.message}`);
  process.exit(1);
});
