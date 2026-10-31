// Pure helpers for db/import-pndf.js: reading the PNDF workbook's tables, and deciding
// which MedGuard drug each listed generic is. No I/O, so every decision here is tested
// without a database (test/pndf-normalise.test.js).
//
// The workbook's own Code Architecture sheet defines the codes read here.

import { presentationOf } from './dosage-form.js';

export const PNDF_FILE = 'pndf-2026-09.xlsx';

// Misspellings in the September 2026 release, each keyed by the exact string in its field
// (an ingredient name, one other-name token, or a salt) and checked against WHO's ATC
// index, which names substances by their INN, and RxNorm. Applied as the release is read,
// so nothing after this sees, matches or stores the wrong spelling. Leuproreline is the
// French INN; WHO's English name is leuprorelin. "Petroleum" alone is another RxNorm
// concept. The record: docs/audit/2026-10-21-pndf-names-spec.md §3.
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
  // The November 2022 list's own (db/data/pndf-2022-11.json), checked the same way.
  Anastrazole: 'Anastrozole',
  Latanoporst: 'Latanoprost',
  'Polymixin B': 'Polymyxin B',
  benyzylpenicillin: 'benzylpenicillin',
  tromethamol: 'trometamol', // its salt in lower case: the 2026 release's Tromethamol, above
};
export const correct = (s) => CORRECTIONS[s] ?? s;
const otherNamesOf = (s) => String(s ?? '').split(/\s*[,/]\s*/).filter(Boolean);

// The four tables the import reads, each found by a column it must contain.
export function pndfTables(book) {
  return {
    masterlist: tableOf(book.rows('Masterlist'), 'hprodid_short'),
    generics: tableOf(book.rows('genlvl2'), 'c_genID'),
    ingredients: tableOf(book.rows('genlvl1'), 's_genID'),
    salts: tableOf(book.rows('salt_hydration'), 'salthy_ID'),
  };
}

// Corrections whose wrong spelling no longer appears in the release, nor in the November
// 2022 list's names (names2022): DOH fixed it, so the entry can go. Reported by the
// importer so the list cannot rot.
export function staleCorrections({ ingredients, salts }, names2022 = []) {
  const seen = new Set([
    ...ingredients.flatMap((r) => [r.s_genname, ...otherNamesOf(r.s_othname)]),
    ...salts.map((r) => r.salt_hydration),
    ...names2022,
  ]);
  return Object.keys(CORRECTIONS).filter((k) => !seen.has(k));
}

// The rows below the header row, as objects. Each sheet opens with a few title rows, so
// the header is found by a column it must contain rather than by its position.
export function tableOf(rows, key) {
  const at = rows.findIndex((r) => r.includes(key));
  if (at < 0) throw new Error(`no header row containing "${key}"`);
  const header = rows[at];
  return rows.slice(at + 1)
    .filter((r) => r.some((c) => c !== null))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? null])));
}

// "00310000660126000055x": ten characters per ingredient (4 ingredient id, 3 sub-generic,
// 3 salt) up to the terminator x. Anything else means the coding changed, so it throws.
export function componentsOf(refGenId) {
  const head = String(refGenId).match(/^((?:\d{10})+)x/)?.[1];
  if (!head) throw new Error(`unreadable RefGen_ID "${refGenId}"`);
  return Array.from({ length: head.length / 10 }, (_, i) => ({
    ingredient: Number(head.slice(i * 10, i * 10 + 4)),
    salt: Number(head.slice(i * 10 + 7, i * 10 + 10)),
  }));
}

// One entry per generic that has a preparation in the Masterlist and is a single
// ingredient. A combination's ingredients are not entries: the formulary lists
// co-amoxiclav, not clavulanic acid.
export function singleGenerics({ masterlist, generics, ingredients, salts }) {
  const ingredient = new Map(ingredients.map((r) => [Number(r.s_genID), r]));
  const salt = new Map(salts.map((r) => [Number(r.salthy_ID), r.salt_hydration]));
  const generic = new Map(generics.map((g) => [g.c_genID, g]));
  const out = new Map(); // generic id -> entry, or null for a combination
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

// One entry per combination generic that has a preparation in the Masterlist (CM0658 is
// co-amoxiclav), its parts built as singleGenerics builds an entry, corrections applied.
// The formulary lists the combination, not its ingredients, so it is matched as a whole
// set (docs/audit/2026-10-21-combination-products-spec.md §6.7). The name is made from the
// corrected parts rather than copied from co_genname, which is uncorrected text: no
// misspelling is stored.
export function combinationGenerics({ masterlist, generics, ingredients, salts }) {
  const ingredient = new Map(ingredients.map((r) => [Number(r.s_genID), r]));
  const salt = new Map(salts.map((r) => [Number(r.salthy_ID), r.salt_hydration]));
  const generic = new Map(generics.map((g) => [g.c_genID, g]));
  const out = new Map(); // generic id -> entry, or null for a single ingredient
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

// A name as an edition writes it, corrected: "Alendronate (as Sodium)", "Hepatitis A Vaccine";
// a combination by its parts, "Amoxicillin + Clavulanic Acid (as Potassium)".
export function editionName(e) {
  if (e.parts) return e.parts.map(editionName).join(' + ');
  return [e.name, e.suffix].filter(Boolean).join(' ') + (e.salt ? ` (as ${e.salt})` : '');
}

// Every name an edition lists, once each (the first spelling of a name kept), with the drug
// `match` gives it, or for a combination the drug of each part. Unmatched names stay, with a
// null drug: the Formulary page lists every name (owner, 2026-10-31).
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

// The medicines DOH circulars added (db/data/pndf-changes.json) as rows: each must be a name
// the edition writes (`names`: lowered name -> { name, drugName }), kept in the edition's own
// spelling. The curator's `drug` is a check on the drug that name matched, never a second
// copy: a wrong match on a medicine given a date fails the import. Throws on either.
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

// The route a preparation's ATC group names, in the words DDInter's route variants use
// ("Betamethasone (topical)"), or null: D is dermatological, S01 ophthalmic, S02 otic, R01
// nasal. S03 (eye and ear) and every systemic group name no single route.
const ATC_ROUTES = [[/^D/, 'topical'], [/^S01/, 'ophthalmic'], [/^S02/, 'otic'], [/^R01/, 'nasal']];
export function routeOfAtc(code) {
  return ATC_ROUTES.find(([re]) => re.test(code ?? ''))?.[1] ?? null;
}

// One Masterlist row's route: its ATC group's, else what its dosage form says, read as a
// product's is (presentationOf). The release codes fluticasone's "Nasal Aqueous Solution"
// R03BA05, the inhaled group, so the code alone would miss it.
export function routeOfPreparation(row) {
  return routeOfAtc(row.ATC) ?? presentationOf(row['Dosage Form']).route;
}

const addRoute = (entry, row) => {
  const r = routeOfPreparation(row);
  if (r && !entry.routes.includes(r)) entry.routes.push(r);
};

const squash = (s) => s.toLowerCase().replace(/[\s-]+/g, '');

// Returns entry -> drug_id, or null. Exact matching only, on the three columns a brand
// importer uses (drug_name, alt_names, generic_name; never a brand), tried first as
// written and then with spacing and hyphens ignored ("Interferon Alfa 2B"). Never a near
// miss: Somatostatin must not find Somatotropin.
//
// Candidates, in order: the salt form ("Lithium Carbonate"), the bare moiety, the vaccine
// suffix ("Hepatitis A Vaccine"), then the other names the PNDF records. A name that
// several drugs share goes to one, by the rule import-hsa.js uses: the drug of exactly
// that name, then an alias match, then the lowest id. So "Dexamethasone" is Dexamethasone,
// not "Dexamethasone (nasal)", which carries the same generic.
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
  // Another salt form of the moiety held as its own drug: "Isosorbide mononitrate" beside
  // Isosorbide, the parent nitrate, which DDInter keeps apart. A route variant, "Dexamethasone (nasal)",
  // is not one.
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

// The PNDF's ATC codes become classes only for a drug with none: RxClass already classes
// almost every PNDF drug, and the PNDF's codes are not clean enough to override it
// (heparin injection is coded C05BA03, the topical vasoprotective). Stored at level 4,
// the level every other class row is at, under the name the code already carries in
// drug_classes. A code with no name on file is reported, never given an invented one.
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
