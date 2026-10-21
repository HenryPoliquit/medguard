#!/usr/bin/env node
// RxNorm's own products for every US brand MedGuard knows: writes
// db/data/rxnorm-products.json, which db/import-rxnorm-products.js turns into US products.
//
// Enrichment records, for each DDInter drug, every brand RxNorm relates to its ingredient,
// combination brands included, so Augmentin sat on amoxicillin and on clavulanic acid as
// if it were a brand of each. This asks RxNorm what each brand actually is: the branded
// drugs and packs sold under it (SBD, BPCK) and the ingredients of each. One brand with
// two ingredient sets is two products (docs/audit/2026-10-21-combination-products-spec.md).
//
// Run when the RxNorm cache changes, and read the diff before committing. It calls RxNav
// (some 20,000 requests), so it is NOT part of db:rebuild: the committed file keeps the
// rebuild offline and reproducible. Nothing is written unless every lookup succeeded.
//
// It also writes db/data/rxnorm-ingredient-of.json: the ingredient each DDInter drug's
// cached concept belongs to. Branded drugs name the plain ingredient (clavulanate), while
// enrichment often matched a DDInter drug to a precise one (Clavulanic acid to "clavulanic
// acid", Amoxicillin to "amoxicillin trihydrate"), so the offline import needs the link.
//
// Usage: node db/rxnorm-products.js                       (npm run db:rxnorm-products)
//        node db/rxnorm-products.js --only Augmentin,Tylenol   prints, writes nothing
//        node db/rxnorm-products.js --ingredients          rxnorm-ingredient-of.json only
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

// The branded drugs and packs sold under exactly this brand. getDrugs also answers for
// ingredient names, so a concept counts only if its name ends with "[<brand>]".
async function brandedDrugs(brand) {
  const res = await rxnav(`/drugs.json?name=${encodeURIComponent(brand)}`);
  const tag = `[${brand.toLowerCase()}]`;
  return concepts(res, 'drugGroup')
    .filter((c) => (c.tty === 'SBD' || c.tty === 'BPCK') && c.name.toLowerCase().endsWith(tag));
}

// A branded drug's ingredients, each paired with the precise ingredient it was formulated
// as, when RxNorm records one.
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

// The ingredient each cached concept belongs to: itself for an ingredient, its parent for
// a precise ingredient. A concept with no single ingredient (a combination) is left out.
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
