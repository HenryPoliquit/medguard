#!/usr/bin/env node
// Philippine National Drug Formulary (PNDF) listings, from the Department of Health.
//
// Source:  "PNDF Data Release (September 2026)", Pharmaceutical Division, Department of
//          Health, Manila, kept as db/data/pndf-2026-09.xlsx. DOH publishes superseding
//          releases through pnf.doh.gov.ph.
// Licence: the workbook states none. Attributed on the SPA About page.
//
// What it writes:
//   drug_formulary  one row per drug the PNDF lists on its own (PH, pndf), replaced
//                   wholesale on every run, so a drug a new release drops loses its row.
//   drug_classes    the PNDF's ATC code, only for a drug that has no class at all.
//   The November 2022 list (db/data/pndf-2022-11.json, read from its PDF once by
//   db/pndf-2022-extract.js) as a second source, pndf-2022-11: its drugs and combination
//   sets, by the same matcher and corrections, replaced wholesale too. Names only, so no
//   route variant and no class. Everything that means "listed now" asks for 'pndf'.
// What it does not: write names or brands. The release's misspellings are corrected as it
// is read (CORRECTIONS in pndf-normalise.js), so only the right spelling is ever matched.
// The PNDF's names reach search through db/data/pndf-aliases.json, which
// db/pndf-aliases.js generates once per release and db/seed-aliases.js loads; this import
// then matches through them like any other alias, with no network call.
//
// Unmatched generics are REPORTED, never dropped silently. Most are things DDInter does
// not hold (IV fluids, nutrition, herbal medicines, many vaccines); the reasons for the
// rest are printed by db/pndf-aliases.js.
//
// Usage:
//   node db/import-pndf.js            store
//   node db/import-pndf.js --dry-run  report what would be stored, write nothing
//
// Requires: DB_* in .env. Run after db:enrich, which it relies on to know which drugs
// already have a class.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { readWorkbook } from './xlsx.js';
import {
  PNDF_FILE, CORRECTIONS, correct, pndfTables, staleCorrections, singleGenerics, combinationGenerics,
  matcher, classesToAdd, editionNames, additionRows,
} from './pndf-normalise.js';
import { SET_DISPLAY_CLASS } from './class-columns.js';
import { ingredientKey, partitionProducts } from './products.js';
import { writeMissingIngredients } from './missing-ingredients.js';

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

const FILE = path.join(__dirname, 'data', PNDF_FILE);
const FILE_2022 = path.join(__dirname, 'data', 'pndf-2022-11.json');
const SOURCE_2022 = 'pndf-2022-11';
const FILE_CHANGES = path.join(__dirname, 'data', 'pndf-changes.json');
const DRY_RUN = process.argv.includes('--dry-run');
// The editions the Formulary page offers, each with its source document. The 2026 release
// gives a month, so its first day orders it and is never shown; DOH sent it as a file and no
// public copy is known, so it has no link (docs/audit/2026-10-31-formulary-record-spec.md §2).
const EDITIONS = (list2022) => [
  { source: 'pndf', label: 'September 2026', title: 'PNDF Data Release (September 2026)', url: null, asOf: '2026-09-01' },
  {
    source: SOURCE_2022, label: 'November 2022', title: list2022.title,
    url: 'https://www.philhealth.gov.ph/partners/providers/pdf/PNF-EML_11022022.pdf', asOf: '2022-11-02',
  },
];

async function main() {
  const tables = pndfTables(readWorkbook(FILE));
  const { masterlist } = tables;
  const singles = singleGenerics(tables);
  const generics = new Set(masterlist.map((r) => r.hprodid_short.slice(0, 6))).size;
  console.log(`PNDF: ${masterlist.length} preparations of ${generics} generics; `
    + `${singles.length} single-ingredient, ${generics - singles.length} combinations (not flagged).`);
  const list2022 = JSON.parse(fs.readFileSync(FILE_2022, 'utf8'));
  if (list2022.source !== SOURCE_2022) throw new Error(`${FILE_2022} is not the ${SOURCE_2022} list`);
  const names2022 = list2022.entries.flatMap((e) => [e, ...(e.parts ?? [])]).flatMap((e) => [e.name, e.salt, ...e.otherNames]);
  const stale = staleCorrections(tables, names2022);
  console.log(`  corrections: ${Object.keys(CORRECTIONS).length - stale.length} applied`
    + `${stale.length ? `; no longer needed: ${stale.join(', ')}` : ''}`);

  const pool = new Pool(adminPoolConfig());
  try {
    const { rows: drugs } = await pool.query(
      'SELECT drug_id, drug_name, generic_name, alt_names FROM medguard.drugs'
    );
    const { rows: classes } = await pool.query(
      'SELECT drug_id, atc_code, class_name FROM medguard.drug_classes WHERE atc_code IS NOT NULL'
    );
    const nameOf = new Map(drugs.map((d) => [d.drug_id, d.drug_name]));

    const match = matcher(drugs);
    const matched = [];
    const unresolved = [];
    for (const entry of singles) {
      const drugId = match(entry);
      if (drugId) matched.push({ ...entry, drugId });
      else unresolved.push(entry);
    }
    const listed = [...new Set(matched.map((m) => m.drugId))];
    console.log(`  matched ${matched.length}/${singles.length} single-ingredient generics, to ${listed.length} drugs`);

    // A listed preparation's route (routeOfPreparation: betamethasone cream is D07AC01, so
    // topical) also lists DDInter's variant for that route, the drug a product of that route
    // is matched to (db/products.js routeVariant). Otherwise the cream would lose its listing.
    const idByName = new Map(drugs.map((d) => [d.drug_name.toLowerCase(), d.drug_id]));
    const variantOf = (id, route) => idByName.get(`${nameOf.get(id).toLowerCase()} (${route})`);
    const variants = new Set();
    for (const m of matched) {
      for (const r of m.routes) {
        const v = variantOf(m.drugId, r);
        if (v && !listed.includes(v)) variants.add(v);
      }
    }
    listed.push(...variants);
    console.log(`  route variants listed by their preparations' ATC group: ${variants.size}`);
    const names = [...new Set(unresolved.map((e) => (e.salt ? `${e.name} (as ${e.salt})` : e.name)))].sort();
    console.log(`  unmatched (${names.length}): ${names.join('; ')}`);

    // Combination generics, matched as whole sets: every part must be a DDInter drug, each
    // part matched exactly as a single generic is. A set two salts collapse into one drug
    // is not a combination, and is left out.
    const label = (p) => (p.salt ? `${p.name} (as ${p.salt})` : p.name);
    const matchSets = (combos) => {
      const partDrug = new Map();
      for (const c of combos) {
        for (const p of c.parts) {
          const id = match(p);
          if (id) partDrug.set(label(p), id);
        }
      }
      const { complete, missing } = partitionProducts(
        combos.map((c) => ({ brand: c.name, ingredients: c.parts.map(label) })), partDrug
      );
      const sets = new Map(); // ingredient_key -> name; the first generic of a set names it
      for (const s of complete) {
        const key = ingredientKey(s.drugIds);
        if (s.drugIds.length > 1 && !sets.has(key)) sets.set(key, s.brand);
      }
      return { partDrug, complete, missing, sets };
    };
    const combos = combinationGenerics(tables);
    const { partDrug, complete: comboSets, missing: comboMissing, sets } = matchSets(combos);
    // The same for a combination: eye drops of latanoprost + timolol (S01ED51) also list the
    // set with "Timolol (ophthalmic)", which is what those products contain.
    const plainSets = sets.size;
    for (const c of combos) {
      const ids = c.parts.map((p) => partDrug.get(label(p)));
      if (ids.includes(undefined)) continue;
      for (const r of c.routes) {
        const swapped = ids.map((id) => variantOf(id, r) ?? id);
        const key = ingredientKey(swapped);
        if (swapped.some((id, i) => id !== ids[i]) && new Set(swapped).size > 1 && !sets.has(key)) sets.set(key, c.name);
      }
    }
    console.log(`  combinations: ${comboSets.length}/${combos.length} matched in full, `
      + `to ${plainSets} ingredient set(s), and ${sets.size - plainSets} more with route variants; `
      + `${comboMissing.length} ingredient(s) to the list`);

    const classed = new Set(classes.map((c) => c.drug_id));
    const classNames = new Map(classes.map((c) => [c.atc_code, c.class_name]));
    const { rows: newClasses, unnamed } = classesToAdd(matched, classed, classNames);
    console.log(`  ATC: ${newClasses.length} class(es) for drugs with none: `
      + `${newClasses.map((c) => `${nameOf.get(c.drugId)} ${c.code}`).join(', ') || 'none'}`);
    if (unnamed.length) console.log(`  ATC codes with no class name on file, skipped: ${unnamed.join(', ')}`);

    // Reported for review, never applied: where the PNDF's class is none of the classes
    // the drug already has. Either source can be the wrong one.
    const pndfCodes = new Map();
    for (const m of matched) {
      if (!pndfCodes.has(m.drugId)) pndfCodes.set(m.drugId, new Set());
      for (const code of m.atc) if (code.length >= 5) pndfCodes.get(m.drugId).add(code.slice(0, 5));
    }
    const own = new Map();
    for (const c of classes) {
      if (!own.has(c.drug_id)) own.set(c.drug_id, new Set());
      own.get(c.drug_id).add(c.atc_code);
    }
    const disagree = [...pndfCodes]
      .filter(([id, codes]) => own.has(id) && codes.size && ![...codes].some((c) => own.get(id).has(c)))
      .map(([id, codes]) => `${nameOf.get(id)} (PNDF ${[...codes].join('/')}, on file ${[...own.get(id)].join('/')})`);
    console.log(`  ATC disagrees with every class on file for ${disagree.length}: ${disagree.join('; ') || 'none'}`);

    // The November 2022 list, a second source with names only: matched by the same matcher
    // and corrections, single generics per drug and combinations by their whole set, with no
    // route variants (its preparations are not read) and no classes.
    const corrected =(e) => ({ ...e, name: correct(e.name), salt: e.salt && correct(e.salt), otherNames: e.otherNames.map(correct) });
    const singles2022 = list2022.entries.filter((e) => !e.parts).map(corrected);
    const listed2022 = [...new Set(singles2022.map(match).filter(Boolean))];
    const { sets: sets2022, missing: missing2022 } = matchSets(
      list2022.entries.filter((e) => e.parts).map((e) => ({ name: e.name, parts: e.parts.map(corrected) }))
    );
    const unmatched2022 = [
      ...singles2022.filter((e) => !match(e)).map(label),
      ...missing2022.map((m) => `${m.ingredient} (in ${m.brands.join(', ')})`),
    ].sort();
    console.log(`November 2022: ${listed2022.length} drugs, ${sets2022.size} combination sets, ${unmatched2022.length} unmatched`);
    console.log(`  unmatched: ${unmatched2022.join('; ')}`);

    // Every name each edition lists, as written, with the drug each matched or none.
    const editionLists = {
      pndf: editionNames([...singles, ...combos], match),
      [SOURCE_2022]: editionNames(list2022.entries.map((e) => (e.parts ? { ...e, parts: e.parts.map(corrected) } : corrected(e))), match),
    };
    const editions = EDITIONS(list2022);
    console.log(`  names: ${editions.map((e) => `${e.label} ${editionLists[e.source].length} `
      + `(${editionLists[e.source].filter((n) => n.drugId || n.parts?.some((p) => p.drugId)).length} matched)`).join(', ')}`);

    // The medicines DOH circulars added, read by hand (db/data/pndf-changes.json). Checked
    // before anything is written: each must be a September 2026 name, matched to the drug the
    // curator expected, or the run fails.
    const recorded = JSON.parse(fs.readFileSync(FILE_CHANGES, 'utf8'));
    if (recorded.edition !== 'pndf') throw new Error(`${FILE_CHANGES} records an edition this import does not hold: ${recorded.edition}`);
    const latest = editions.find((e) => e.source === 'pndf');
    const additions = additionRows(recorded.changes, new Map(editionLists.pndf.map((n) => [
      n.name.toLowerCase(), { name: n.name, drugName: n.drugId ? nameOf.get(n.drugId) : null },
    ])), latest.label);
    console.log(`  changes: ${recorded.changes.length} circulars, ${additions.length} medicines `
      + `(${recorded.changes.flatMap((c) => c.added).filter((a) => a.drug).length} matched)`);

    if (DRY_RUN) {
      console.log('--dry-run: nothing written.');
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Editions first: their names go with them (ON DELETE CASCADE).
      await client.query("DELETE FROM medguard.formulary_editions WHERE country_code = 'PH'");
      await client.query(
        `INSERT INTO medguard.formulary_editions (country_code, source, label, title, url, as_of)
         SELECT 'PH', v.source, v.label, v.title, v.url, v.as_of
           FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::date[]) AS v(source, label, title, url, as_of)`,
        [editions.map((e) => e.source), editions.map((e) => e.label), editions.map((e) => e.title),
          editions.map((e) => e.url), editions.map((e) => e.asOf)]
      );
      for (const e of editions) {
        const rows = editionLists[e.source];
        await client.query(
          `INSERT INTO medguard.formulary_names (country_code, source, name, drug_id, parts)
           SELECT 'PH', $1, v.name, v.drug_id, v.parts
             FROM unnest($2::text[], $3::int[], $4::jsonb[]) AS v(name, drug_id, parts)`,
          [e.source, rows.map((n) => n.name), rows.map((n) => n.drugId), rows.map((n) => (n.parts ? JSON.stringify(n.parts) : null))]
        );
      }
      await client.query(
        `INSERT INTO medguard.formulary_changes (circular, country_code, source, issued, url)
         SELECT v.circular, 'PH', 'pndf', v.issued, v.url
           FROM unnest($1::text[], $2::date[], $3::text[]) AS v(circular, issued, url)`,
        [recorded.changes.map((c) => c.circular), recorded.changes.map((c) => c.issued), recorded.changes.map((c) => c.url)]
      );
      await client.query(
        `INSERT INTO medguard.formulary_additions (circular, country_code, source, name)
         SELECT v.circular, 'PH', 'pndf', v.name FROM unnest($1::text[], $2::text[]) AS v(circular, name)`,
        [additions.map((a) => a.circular), additions.map((a) => a.name)]
      );
      const gone = await client.query(
        "DELETE FROM medguard.drug_formulary WHERE country_code = 'PH' AND source = 'pndf'"
      );
      await client.query(
        `INSERT INTO medguard.drug_formulary (drug_id, country_code, source)
         SELECT unnest($1::int[]), 'PH', 'pndf'`,
        [listed]
      );
      await client.query(
        "DELETE FROM medguard.formulary_combinations WHERE country_code = 'PH' AND source = 'pndf'"
      );
      await client.query(
        `INSERT INTO medguard.formulary_combinations (country_code, source, ingredient_key, name)
         SELECT 'PH', 'pndf', v.key, v.name FROM unnest($1::text[], $2::text[]) AS v(key, name)`,
        [[...sets.keys()], [...sets.values()]]
      );
      const added = await client.query(
        `INSERT INTO medguard.drug_classes (drug_id, atc_code, class_name, source)
         SELECT v.drug_id, v.code, v.name, 'PNDF'
           FROM unnest($1::int[], $2::text[], $3::text[]) AS v(drug_id, code, name)
          WHERE NOT EXISTS (SELECT 1 FROM medguard.drug_classes c
                             WHERE c.drug_id = v.drug_id AND c.atc_code = v.code)`,
        [newClasses.map((c) => c.drugId), newClasses.map((c) => c.code), newClasses.map((c) => c.name)]
      );
      const shown = await client.query(SET_DISPLAY_CLASS);
      await client.query("DELETE FROM medguard.drug_formulary WHERE country_code = 'PH' AND source = $1", [SOURCE_2022]);
      await client.query(
        `INSERT INTO medguard.drug_formulary (drug_id, country_code, source)
         SELECT unnest($1::int[]), 'PH', $2`,
        [listed2022, SOURCE_2022]
      );
      await client.query("DELETE FROM medguard.formulary_combinations WHERE country_code = 'PH' AND source = $1", [SOURCE_2022]);
      await client.query(
        `INSERT INTO medguard.formulary_combinations (country_code, source, ingredient_key, name)
         SELECT 'PH', $3, v.key, v.name FROM unnest($1::text[], $2::text[]) AS v(key, name)`,
        [[...sets2022.keys()], [...sets2022.values()], SOURCE_2022]
      );
      await client.query('COMMIT');
      console.log(`Stored: PH formulary ${listed.length} drugs (replacing ${gone.rowCount}) and `
        + `${sets.size} combination set(s); ${added.rowCount} new class row(s); `
        + `display class changed on ${shown.rowCount} drug(s); November 2022 ${listed2022.length} drugs `
        + `and ${sets2022.size} combination set(s).`);
      writeMissingIngredients('pndf', comboMissing);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`PNDF import failed: ${err.message}`);
  process.exit(1);
});
