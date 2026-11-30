// Pure helpers for db/import-pndf.js; tests in test/pndf-normalise.test.js.

import { presentationOf } from './dosage-form.js';

export const PNDF_FILE = 'pndf-2026-09.xlsx';

// Misspellings in the September 2026 release, checked against WHO's ATC index and RxNorm, applied
// as it is read.
export const CORRECTIONS = {
  Propylthiouracyl: 'Propylthiouracil',
  'Mycophenolate Acid': 'Mycophenolic Acid',
  Lumefantrin: 'Lumefantrine',
  Leuproreline: 'Leuprorelin',
  Ceftaxidime: 'Ceftazidime',
  '5-fluoroyctosine': '5-fluorocytosine',
  '4-methylprazole': '4-methylpyrazole',
  Petroleum: 'Petroleum Jelly',
  Tromethamol: 'Trometamol',
  'Carmona retusa (Vahl) Masam (Fam. Boraglinaceae)': 'Carmona retusa (Vahl) Masam (Fam. Boraginaceae)',
  Anastrazole: 'Anastrozole',
  Latanoporst: 'Latanoprost',
  'Polymixin B': 'Polymyxin B',
  benyzylpenicillin: 'benzylpenicillin',
  tromethamol: 'trometamol',
};
export const correct = (s) => CORRECTIONS[s] ?? s;
const otherNamesOf = (s) => String(s ?? '').split(/\s*[,/]\s*/).filter(Boolean);

export function pndfTables(book) {
  return {
    masterlist: tableOf(book.rows('Masterlist'), 'hprodid_short'),
    generics: tableOf(book.rows('genlvl2'), 'c_genID'),
    ingredients: tableOf(book.rows('genlvl1'), 's_genID'),
    salts: tableOf(book.rows('salt_hydration'), 'salthy_ID'),
  };
}

// Reported so the list cannot rot.
export function staleCorrections({ ingredients, salts }, names2022 = []) {
  const seen = new Set([
    ...ingredients.flatMap((r) => [r.s_genname, ...otherNamesOf(r.s_othname)]),
    ...salts.map((r) => r.salt_hydration),
    ...names2022,
  ]);
  return Object.keys(CORRECTIONS).filter((k) => !seen.has(k));
}

export function tableOf(rows, key) {
  const at = rows.findIndex((r) => r.includes(key));
  if (at < 0) throw new Error(`no header row containing "${key}"`);
  const header = rows[at];
  return rows.slice(at + 1)
    .filter((r) => r.some((c) => c !== null))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? null])));
}

// Anything else means the coding changed, so it throws.
export function componentsOf(refGenId) {
  const head = String(refGenId).match(/^((?:\d{10})+)x/)?.[1];
  if (!head) throw new Error(`unreadable RefGen_ID "${refGenId}"`);
  return Array.from({ length: head.length / 10 }, (_, i) => ({
    ingredient: Number(head.slice(i * 10, i * 10 + 4)),
    salt: Number(head.slice(i * 10 + 7, i * 10 + 10)),
  }));
}

// A combination's ingredients are not entries: the formulary lists co-amoxiclav, not clavulanic
// acid.
export function singleGenerics({ masterlist, generics, ingredients, salts }) {
  const ingredient = new Map(ingredients.map((r) => [Number(r.s_genID), r]));
  const salt = new Map(salts.map((r) => [Number(r.salthy_ID), r.salt_hydration]));
  const generic = new Map(generics.map((g) => [g.c_genID, g]));
  const out = new Map();
  for (const row of masterlist) {
    const id = row.hprodid_short.slice(0, 6);
    if (!out.has(id)) {
      const g = generic.get(id);
      if (!g) throw new Error(`${row.hprodid_short}: generic ${id} is not in genlvl2`);
      const parts = componentsOf(g.RefGen_ID);
      if (parts.length > 1) {
        out.set(id, null);
        continue;
      }
      const [{ ingredient: ingId, salt: saltId }] = parts;
      const api = ingredient.get(ingId);
      if (!api) throw new Error(`${id}: ingredient ${ingId} is not in genlvl1`);
      if (saltId && !salt.has(saltId)) throw new Error(`${id}: salt ${saltId} is not in salt_hydration`);
      out.set(id, {
        id,
        name: correct(api.s_genname),
        salt: saltId ? correct(salt.get(saltId)) : null,
        suffix: g.Suffix,
        otherNames: otherNamesOf(api.s_othname).map(correct),
        atc: [],
        routes: [],
      });
    }
    const entry = out.get(id);
    if (entry && row.ATC && !entry.atc.includes(row.ATC)) entry.atc.push(row.ATC);
    if (entry) addRoute(entry, row);
  }
  return [...out.values()].filter(Boolean);
}

// The name is built from the corrected parts, never copied from co_genname.
export function combinationGenerics({ masterlist, generics, ingredients, salts }) {
  const ingredient = new Map(ingredients.map((r) => [Number(r.s_genID), r]));
  const salt = new Map(salts.map((r) => [Number(r.salthy_ID), r.salt_hydration]));
  const generic = new Map(generics.map((g) => [g.c_genID, g]));
  const out = new Map();
  for (const row of masterlist) {
    const id = row.hprodid_short.slice(0, 6);
    if (out.has(id)) {
      if (out.get(id)) addRoute(out.get(id), row);
      continue;
    }
    const g = generic.get(id);
    if (!g) throw new Error(`${row.hprodid_short}: generic ${id} is not in genlvl2`);
    const components = componentsOf(g.RefGen_ID);
    if (components.length < 2) {
      out.set(id, null);
      continue;
    }
    const parts = components.map(({ ingredient: ingId, salt: saltId }) => {
      const api = ingredient.get(ingId);
      if (!api) throw new Error(`${id}: ingredient ${ingId} is not in genlvl1`);
      if (saltId && !salt.has(saltId)) throw new Error(`${id}: salt ${saltId} is not in salt_hydration`);
      return {
        name: correct(api.s_genname),
        salt: saltId ? correct(salt.get(saltId)) : null,
        suffix: null,
        otherNames: otherNamesOf(api.s_othname).map(correct),
      };
    });
    out.set(id, { id, name: parts.map((p) => p.name).join(' + '), parts, routes: [] });
    addRoute(out.get(id), row);
  }
  return [...out.values()].filter(Boolean);
}

export function editionName(e) {
  if (e.parts) return e.parts.map(editionName).join(' + ');
  return [e.name, e.suffix].filter(Boolean).join(' ') + (e.salt ? ` (as ${e.salt})` : '');
}

// Unmatched names stay, with a null drug: the Formulary page lists every name.
export function editionNames(entries, match) {
  const out = new Map();
  for (const e of entries) {
    const name = editionName(e);
    if (out.has(name.toLowerCase())) continue;
    out.set(name.toLowerCase(), e.parts
      ? { name, drugId: null, parts: e.parts.map((p) => ({ name: editionName(p), drugId: match(p) ?? null })) }
      : { name, drugId: match(e) ?? null, parts: null });
  }
  return [...out.values()];
}

// The curator's `drug` only checks the match; a wrong match fails the import.
export function additionRows(changes, names, label) {
  return changes.flatMap((c) => c.added.map((a) => {
    const n = names.get(a.name.toLowerCase());
    if (!n) throw new Error(`"${a.name}" (${c.circular}) is not a name in the ${label} edition`);
    if ((a.drug ?? null) !== n.drugName) {
      throw new Error(`${c.circular}: "${n.name}" matched ${n.drugName ?? 'no drug'}, not ${a.drug ?? 'no drug'}`);
    }
    return { circular: c.circular, name: n.name };
  }));
}

const ATC_ROUTES = [[/^D/, 'topical'], [/^S01/, 'ophthalmic'], [/^S02/, 'otic'], [/^R01/, 'nasal']];
export function routeOfAtc(code) {
  return ATC_ROUTES.find(([re]) => re.test(code ?? ''))?.[1] ?? null;
}

// The release codes fluticasone's nasal solution R03BA05 (inhaled), so the code alone would miss
// it.
export function routeOfPreparation(row) {
  return routeOfAtc(row.ATC) ?? presentationOf(row['Dosage Form']).route;
}

const addRoute = (entry, row) => {
  const r = routeOfPreparation(row);
  if (r && !entry.routes.includes(r)) entry.routes.push(r);
};

const squash = (s) => s.toLowerCase().replace(/[\s-]+/g, '');

// Exact only, never a brand, never a near miss (Somatostatin is not Somatotropin). A shared name
// goes to the exact drug, then an alias, then the lowest id.
export function matcher(drugs) {
  const exact = new Map();
  const loose = new Map();
  for (const d of drugs) {
    const named = [[0, [d.drug_name]], [1, d.alt_names ?? []], [2, d.generic_name ? [d.generic_name] : []]];
    for (const [rank, names] of named) {
      for (const n of names) {
        for (const [index, key] of [[exact, n.toLowerCase()], [loose, squash(n)]]) {
          if (!index.has(key)) index.set(key, []);
          index.get(key).push({ rank, id: d.drug_id });
        }
      }
    }
  }
  const drugNames = drugs.map((d) => d.drug_name.toLowerCase());
  const saltForms = (stem) => drugNames.some((n) => n.startsWith(`${stem} `) && !n.startsWith(`${stem} (`));

  return (entry) => {
    const { name } = entry;
    const candidates = [
      entry.salt && `${name} ${entry.salt}`,
      !(entry.salt && saltForms(name.toLowerCase())) && name,
      entry.suffix && `${name} ${entry.suffix}`,
      ...entry.otherNames,
    ].filter(Boolean);
    for (const [index, keyOf] of [[exact, (s) => s.toLowerCase()], [loose, squash]]) {
      for (const c of candidates) {
        const hits = index.get(keyOf(c));
        if (hits) return hits.reduce((a, b) => (b.rank < a.rank || (b.rank === a.rank && b.id < a.id) ? b : a)).id;
      }
    }
    return null;
  };
}

// Only for a drug with none: the PNDF's codes are not clean (heparin injection is C05BA03). A code
// with no name is reported.
export function classesToAdd(matched, classed, classNames) {
  const rows = new Map();
  const unnamed = new Set();
  for (const { drugId, atc } of matched) {
    if (classed.has(drugId)) continue;
    for (const code of atc.filter((c) => c.length >= 5).map((c) => c.slice(0, 5))) {
      const name = classNames.get(code);
      if (name) rows.set(`${drugId} ${code}`, { drugId, code, name });
      else unnamed.add(code);
    }
  }
  return { rows: [...rows.values()], unnamed: [...unnamed] };
}
