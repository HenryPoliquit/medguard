#!/usr/bin/env node
// Writes db/data/rxnorm-presentations.json (~7,300 RxNav requests, so not in db:rebuild).
// npm run db:rxnorm-presentations
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, each } from './rxnav.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const IN = path.join(here, 'data', 'rxnorm-products.json');
const OUT = path.join(here, 'data', 'rxnorm-presentations.json');

const brands = JSON.parse(fs.readFileSync(IN, 'utf8'));
const codes = [...new Set(Object.values(brands).flat().flatMap((p) => p.sbds))].sort();
console.log(`${codes.length} branded drugs and packs to name.`);

const names = {};
let done = 0;
await each(codes, async (rxcui) => {
  const name = (await get(`/rxcui/${rxcui}/properties.json`))?.properties?.name;
  if (!name) throw new Error(`RxNav has no name for ${rxcui}`);
  names[rxcui] = name;
  if (++done % 500 === 0) console.log(`${done}/${codes.length}`);
});

const sorted = Object.fromEntries(codes.map((c) => [c, names[c]]));
fs.writeFileSync(`${OUT}.tmp`, `${JSON.stringify(sorted, null, 1)}\n`);
fs.renameSync(`${OUT}.tmp`, OUT);
console.log(`Wrote ${OUT}: ${codes.length} names.`);
