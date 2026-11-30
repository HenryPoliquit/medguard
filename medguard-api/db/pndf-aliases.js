#!/usr/bin/env node
// Writes db/data/pndf-aliases.json once per DOH release (calls RxNav, so not in db:rebuild); rules
// in db/pndf-names.js.
// Prints names RxNorm does not know, for CORRECTIONS. Writes only if every lookup succeeded and the
// self-check passed.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { readWorkbook } from './xlsx.js';
import {
  PNDF_FILE, CORRECTIONS, pndfTables, singleGenerics, matcher,
} from './pndf-normalise.js';
import {
  fullName, rxnormIdentity, searchNames, misdirected,
} from './pndf-names.js';
import { get, each } from './rxnav.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const data = (file) => path.join(__dirname, 'data', file);
const OUT = data('pndf-aliases.json');

const memo = new Map();
const rxnav = (p) => memo.get(p) ?? memo.set(p, get(p)).get(p);

const q = (s) => encodeURIComponent(s.toLowerCase());
const related = async (rxcui, tty) => ((await rxnav(`/rxcui/${rxcui}/related.json?tty=${tty}`))
  .relatedGroup?.conceptGroup ?? []).flatMap((g) => g.conceptProperties ?? []).map((c) => c.rxcui);

async function conceptsOf(name) {
  const ids = (await rxnav(`/rxcui.json?name=${q(name)}&search=0`)).idGroup?.rxnormId ?? [];
  return Promise.all(ids.map(async (rxcui) => {
    const { tty } = (await rxnav(`/rxcui/${rxcui}/properties.json`)).properties ?? {};
    return { rxcui, tty, ingredient: tty === 'PIN' ? (await related(rxcui, 'IN'))[0] ?? null : null };
  }));
}

const split = (s) => String(s ?? '').split(/\s*[,/]\s*/).filter(Boolean);
const fix = (s) => CORRECTIONS[s] ?? s;
const label = (e) => (e.salt ? `${e.name} (as ${e.salt})` : e.name);

async function main() {
  const tables = pndfTables(readWorkbook(data(PNDF_FILE)));
  const singles = singleGenerics(tables);
  const curated = JSON.parse(fs.readFileSync(data('inn-aliases.json'), 'utf8'));
  delete curated._comment;
  const rxcache = JSON.parse(fs.readFileSync(data('rxnorm-cache.json'), 'utf8'));

  const pool = new Pool(adminPoolConfig());
  let drugs;
  let brandRows;
  let classRows;
  try {
    ({ rows: drugs } = await pool.query(
      'SELECT drug_id, drug_name, generic_name FROM medguard.drugs'
    ));
    // A name already in use, which a new search name must not take over.
    ({ rows: brandRows } = await pool.query(
      `SELECT pi.drug_id, p.brand FROM medguard.products p
         JOIN medguard.product_ingredients pi ON pi.product_id = p.product_id
        WHERE p.retired_at IS NULL`
    ));
    ({ rows: classRows } = await pool.query(
      'SELECT drug_id, atc_code FROM medguard.drug_classes WHERE atc_code IS NOT NULL'
    ));
  } finally {
    await pool.end();
  }
  const nameOf = new Map(drugs.map((d) => [d.drug_id, d.drug_name]));

  // From the file, never alt_names, which also holds this script's last output.
  const withCurated = drugs.map((d) => ({ ...d, alt_names: curated[d.drug_name] ?? null }));

  const spelling = new Set([
    ...tables.ingredients.flatMap((r) => [fix(r.s_genname), ...split(r.s_othname).map(fix)]),
    ...singles.filter((e) => e.salt).map(fullName),
    ...tables.generics.flatMap((g) => split(g.c_othname)),
  ]);
  const lookups = new Set([...spelling, ...singles.flatMap((e) => [fullName(e), ...e.otherNames])]);
  const concepts = new Map();
  await each(lookups, async (n) => { concepts.set(n.toLowerCase(), await conceptsOf(n)); });
  const ingredients = new Set([...concepts.values()].flat()
    .map((k) => (k.tty === 'IN' ? k.rxcui : k.ingredient)).filter(Boolean));
  const families = new Map();
  await each(ingredients, async (id) => { families.set(id, new Set([id, ...(await related(id, 'PIN'))])); });
  const unknown = [...spelling].filter((n) => !concepts.get(n.toLowerCase()).length).sort();
  const suggestions = new Map();
  await each(unknown, async (n) => {
    const s = (await rxnav(`/spellingsuggestions.json?name=${q(n)}`)).suggestionGroup?.suggestionList?.suggestion;
    suggestions.set(n, (s ?? []).slice(0, 3));
  });

  const classes = new Map();
  for (const c of classRows) {
    if (!classes.has(c.drug_id)) classes.set(c.drug_id, []);
    classes.get(c.drug_id).push(c.atc_code.slice(0, 5));
  }
  const rx = rxnormIdentity({
    drugs: drugs.map((d) => ({
      drug_id: d.drug_id,
      drug_name: d.drug_name,
      rxcui: rxcache[d.drug_name]?.rxcui ? String(rxcache[d.drug_name].rxcui) : null,
      classes: classes.get(d.drug_id) ?? [],
    })),
    concepts,
    families,
  });

  const exact = matcher(withCurated);
  const intended = new Map();
  const matches = [];
  const bridged = [];
  const unmatched = [];
  for (const e of singles) {
    let drugId = exact(e);
    if (!drugId) {
      const found = rx.identify(e);
      drugId = found.drugId;
      if (drugId) bridged.push(`${label(e)} -> ${nameOf.get(drugId)} (via "${found.via}")`);
      else unmatched.push(`${label(e)}: ${found.reason}`);
    }
    intended.set(e.id, drugId ?? null);
    if (drugId) matches.push({ entry: e, drugId });
  }

  const known = new Map();
  const note = (name, id) => {
    if (!name) return;
    const key = name.toLowerCase();
    if (!known.has(key)) known.set(key, new Set());
    known.get(key).add(id);
  };
  for (const d of drugs) {
    note(d.drug_name, d.drug_id);
    note(d.generic_name, d.drug_id);
    for (const a of curated[d.drug_name] ?? []) note(a, d.drug_id);
  }
  for (const r of brandRows) note(r.brand, r.drug_id);
  const { names, collisions } = searchNames(matches, { resolves: rx.resolves, known });

  console.log(`PNDF: ${singles.length} single-ingredient generics; ${matches.length - bridged.length} by name, `
    + `${bridged.length} through RxNorm, ${unmatched.length} unmatched.`);
  console.log(`\nThrough RxNorm (${bridged.length}):\n  ${bridged.join('\n  ')}`);
  console.log(`\nUnmatched (${unmatched.length}):\n  ${unmatched.sort().join('\n  ')}`);
  console.log(`\nCollisions, not added (${collisions.length}):`
    + `${collisions.map((c) => `\n  ${c.name} for ${nameOf.get(c.drugId)}`).join('')}`);
  console.log(`\nNames RxNorm does not know (${unknown.length}); a misspelling goes into CORRECTIONS:`);
  for (const n of unknown) console.log(`  ${n}${suggestions.get(n).length ? ` => ${suggestions.get(n).join(', ')}` : ''}`);

  const after = matcher(withCurated.map((d) => ({
    ...d, alt_names: [...(d.alt_names ?? []), ...(names.get(d.drug_id) ?? [])],
  })));
  const wrong = misdirected(singles, intended, after);
  if (wrong.length) {
    console.error(`\nSelf-check failed: the new names would move ${wrong.length} generic(s). Nothing written.`);
    for (const e of wrong) {
      console.error(`  ${label(e)}: meant ${nameOf.get(intended.get(e.id)) ?? 'unmatched'}, `
        + `would be ${nameOf.get(after(e)) ?? 'unmatched'}`);
    }
    process.exit(1);
  }

  const comment = [
    `Generated by db/pndf-aliases.js from db/data/${PNDF_FILE}. Do not edit by hand: change the`,
    'rules or CORRECTIONS and regenerate, then read the diff before committing.',
    '',
    "Each name is the PNDF's own, misspellings corrected (CORRECTIONS in db/pndf-normalise.js),",
    "added only where RxNorm's exact match lands it on that drug and the PNDF's ATC class agrees",
    "with the drug's. Rules: db/pndf-names.js. Why: docs/audit/2026-10-21-pndf-names-spec.md.",
    '',
    'db/seed-aliases.js loads this file beside inn-aliases.json.',
  ];
  const lines = [...names]
    .map(([id, list]) => [nameOf.get(id), list])
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([drug, list]) => `  ${JSON.stringify(drug)}: ${JSON.stringify(list).replaceAll('","', '", "')}`);
  const text = `{\n  "_comment": [\n${comment.map((c) => `    ${JSON.stringify(c)}`).join(',\n')}\n  ],\n\n`
    + `${lines.join(',\n')}\n}\n`;
  JSON.parse(text);
  fs.writeFileSync(`${OUT}.tmp`, text);
  fs.renameSync(`${OUT}.tmp`, OUT);
  const total = [...names.values()].reduce((n, list) => n + list.length, 0);
  console.log(`\nWrote ${total} names on ${names.size} drugs to db/data/pndf-aliases.json. Self-check passed.`);
}

main().catch((err) => {
  console.error(`PNDF aliases failed: ${err.message}`);
  process.exit(1);
});
