// The Medicines section: one page per base medicine, identity only (spec §7, route option A).
//
// DDInter lists some medicines once per route ("Hydrocortisone (topical)", "Timolol
// (ophthalmic)", Human immunoglobulin G's four injection routes). Those are sections of the
// base medicine's page, not pages of their own; every other bracket ("Amphotericin B
// (liposomal)", "Heparin (flush)") names a medicine of its own. The rule lives here and only
// here: the website links by DDInter name and the medicine page canonicalises to the slug.
//
// Reference data only. Nothing in this module reads the interaction table.

import { PRESENTATIONS_BY_PRODUCT_SQL } from './drugs.js';
import { formularyRecordOf } from './formulary.js';

// Bracket text (lower-case) -> section id. DDInter's misspelt "topiclal" is shown as topical
// (owner's rule for the PNDF: "wrong spellings we correct"); the stored name is untouched.
export const ROUTE_SECTIONS = {
  topical: 'topical',
  topiclal: 'topical',
  ophthalmic: 'ophthalmic',
  nasal: 'nasal',
  otic: 'otic',
  intramuscular: 'intramuscular',
  intravenous: 'intravenous',
  subcutaneous: 'subcutaneous',
  'intravenous and subcutaneous': 'intravenous-and-subcutaneous',
};

const BRACKET = /^(.*\S)\s*\(([^()]*)\)$/;

// "Hydrocortisone (topical)" -> { base: 'Hydrocortisone', section: 'topical' }; any other name
// is its own base, with no section.
export function baseOf(drugName) {
  const name = drugName.trim();
  const m = BRACKET.exec(name);
  const section = m ? ROUTE_SECTIONS[m[2].trim().toLowerCase()] : undefined;
  return section ? { base: m[1], section } : { base: name, section: null };
}

export const slugOf = (base) => base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const SECTION_ORDER = [...new Set(Object.values(ROUTE_SECTIONS))];
// The plain entry first, then the routes in ROUTE_SECTIONS order.
const bySection = (a, b) => (a.section === null ? -1 : SECTION_ORDER.indexOf(a.section))
  - (b.section === null ? -1 : SECTION_ORDER.indexOf(b.section));

const COUNTRIES = ['PH', 'SG', 'US'];

// Every base medicine with its entries and its identity (from the plain entry, else the first
// by name). With `products`, also, per country, the ids of the live products holding any of
// its entries, alone (singles) or with other drugs (combinations): ids, not counts, so a
// product holding two entries of one base counts once.
async function loadBases(pg, { products: withProducts = true } = {}) {
  const [drugs, products] = await Promise.all([
    pg.query(
      `SELECT d.drug_id, d.ddinter_id, d.drug_name, COALESCE(d.alt_names, '{}') AS alt_names, d.class_atc, d.class_name, d.ph_name,
              EXISTS (SELECT 1 FROM medguard.drug_formulary f
                       WHERE f.drug_id = d.drug_id AND f.source = 'pndf') AS formulary
         FROM medguard.drugs d`),
    withProducts ? pg.query(
      `SELECT pi.drug_id, p.country_code::text AS country,
              array_agg(p.product_id) FILTER (WHERE n.n = 1) AS singles,
              array_agg(p.product_id) FILTER (WHERE n.n > 1) AS combos
         FROM medguard.product_ingredients pi
         JOIN medguard.products p USING (product_id)
         JOIN (SELECT product_id, count(*) AS n FROM medguard.product_ingredients GROUP BY product_id) n USING (product_id)
        WHERE p.retired_at IS NULL
        GROUP BY pi.drug_id, p.country_code`) : { rows: [] },
  ]);
  const held = new Map();
  for (const r of products.rows) {
    if (!held.has(r.drug_id)) held.set(r.drug_id, {});
    held.get(r.drug_id)[r.country] = { singles: r.singles ?? [], combos: r.combos ?? [] };
  }
  const bases = new Map();
  for (const d of drugs.rows) {
    const { base, section } = baseOf(d.drug_name);
    if (!bases.has(base)) bases.set(base, { name: base, slug: slugOf(base), entries: [] });
    bases.get(base).entries.push({ ...d, section, held: held.get(d.drug_id) ?? {} });
  }
  for (const b of bases.values()) {
    b.entries.sort((x, y) => bySection(x, y) || (x.drug_name < y.drug_name ? -1 : 1));
    b.lead = b.entries.find((e) => e.section === null) ?? b.entries[0];
    b.byCountry = {};
    for (const c of COUNTRIES) {
      const singles = new Set(b.entries.flatMap((e) => e.held[c]?.singles ?? []));
      const combos = new Set(b.entries.flatMap((e) => e.held[c]?.combos ?? []));
      if (singles.size || combos.size) b.byCountry[c] = { singles, combos };
    }
  }
  assignSlugs([...bases.values()]);
  return [...bases.values()];
}

// Two bases can slugify alike ("Typhoid vaccine live" and "Typhoid vaccine (live)", two DDInter
// entries): the one with the lowest DDInter id keeps the slug and each other takes its DDInter
// id after it, so no page hides another. DDInter's id, not the drug id: drug ids differ between
// the local database and Cloud SQL, and an address must name the same medicine on both.
const ddinterNumber = (b) => Number(/\d+/.exec(b.lead.ddinter_id ?? '')?.[0] ?? Infinity);
export function assignSlugs(bases) {
  const taken = new Set();
  for (const b of [...bases].sort((x, y) => ddinterNumber(x) - ddinterNumber(y) || x.lead.drug_id - y.lead.drug_id)) {
    if (taken.has(b.slug)) b.slug = `${b.slug}-${slugOf(b.lead.ddinter_id ?? String(b.lead.drug_id))}`;
    taken.add(b.slug);
  }
  return bases;
}

// A base is listed, filed by letter and sorted under the name it is titled by: its Philippine
// name where it has one (Paracetamol), else DDInter's.
const titleOf = (b) => b.lead.ph_name ?? b.name;
const sortKey = (b) => titleOf(b).toLowerCase();

// The browse list: one row per base medicine, sorted by name (code-point order, as COLLATE
// "C"). `country` keeps the bases with a live product there and counts that country's
// products; with none, every base and every country's products. `letter` is the name's first
// letter; `group` the display class's ATC first letter, or 'none'. `counts` are the bases per
// country under the same letter and group, for the country chips.
export async function listMedicines(pg, { country = null, letter = null, group = null, limit = 100, offset = 0 } = {}) {
  const bases = (await loadBases(pg))
    .filter((b) => !letter || titleOf(b)[0]?.toUpperCase() === letter.toUpperCase())
    .filter((b) => !group || (group === 'none' ? !b.lead.class_atc : b.lead.class_atc?.[0] === group))
    .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0));
  const counts = { ALL: bases.length };
  for (const c of COUNTRIES) counts[c] = bases.filter((b) => b.byCountry[c]).length;
  const shown = country ? bases.filter((b) => b.byCountry[country]) : bases;
  const size = (b, kind) => new Set((country ? [country] : COUNTRIES)
    .flatMap((c) => [...(b.byCountry[c]?.[kind] ?? [])])).size;
  const rows = shown.slice(offset, offset + limit).map((b) => ({
    slug: b.slug,
    name: b.name,
    phName: b.lead.ph_name,
    aliases: b.lead.alt_names,
    className: b.lead.class_name,
    classAtc: b.lead.class_atc,
    formulary: b.lead.formulary,
    singles: size(b, 'singles'),
    combinations: size(b, 'combos'),
  }));
  return { rows, total: shown.length, counts };
}

// The base medicine a key names: its slug, a DDInter drug name (case-insensitive: a route
// entry also says which section it named), a base name, or one of a drug's other names
// (/medicines/paracetamol is Acetaminophen), as text or as a slug. An other name that two
// medicines share names neither, so the page says it was not found rather than pick one.
function findBase(bases, key) {
  const k = String(key).trim().toLowerCase();
  const bySlug = bases.find((b) => b.slug === k);
  if (bySlug) return { base: bySlug, requested: null };
  for (const b of bases) {
    const e = b.entries.find((x) => x.drug_name.trim().toLowerCase() === k);
    if (e) return { base: b, requested: e.section };
  }
  const base = bases.find((b) => b.slug === slugOf(k));
  if (base) return { base, requested: null };
  const named = (a) => a.trim().toLowerCase() === k || slugOf(a) === slugOf(k);
  const hits = bases.flatMap((b) => b.entries.filter((e) => e.alt_names.some(named)).map((e) => ({ base: b, requested: e.section })));
  return new Set(hits.map((h) => h.base)).size === 1 ? hits[0] : null;
}

// One country of one section: its products alone and in combinations, its supply codes, and
// its brands and combinations. Every country is returned, empty where nothing is on file, so
// the page can say so rather than leave the country out. There is no forms table here: whether
// a presentation is a modified release is decided by the website's one word list (a 100 mg
// sustained-release tablet is not a 100 mg tablet), so the page builds its table from the
// brands' presentations, by the same rule Compare uses.
function countryOf(country, products, supply) {
  const singles = products.filter((p) => p.country === country && p.presentations);
  const combos = products.filter((p) => p.country === country && !p.presentations);
  return {
    country,
    supply: supply ?? [],
    singles: singles.length,
    combinations: combos.length,
    brands: singles.map(({ product_id, brand, presentations }) => ({ product_id, brand, presentations })),
    combos: combos.map(({ product_id, brand, others }) => ({ product_id, brand, others })),
  };
}

// A medicine's page: its names, classes and formulary listing, then one section per entry
// (the plain one first, then its routes), each with every country's products. `requested` is
// the section the key named, when the key was a route entry's DDInter name. Null when the key
// names no medicine.
export async function getMedicine(pg, key) {
  const found = findBase(await loadBases(pg, { products: false }), key);
  if (!found) return null;
  const { base, requested } = found;
  const ids = base.entries.map((e) => e.drug_id);
  const [classes, supply, products, formularyRecord, boxed] = await Promise.all([
    pg.query(
      `SELECT atc_code, class_name FROM medguard.drug_classes WHERE drug_id = $1
        ORDER BY (atc_code IS NOT DISTINCT FROM $2) DESC, atc_code`, [base.lead.drug_id, base.lead.class_atc]),
    pg.query(
      `SELECT drug_id, country_code::text AS country, array_agg(DISTINCT status ORDER BY status) AS codes
         FROM medguard.drug_legal_status WHERE drug_id = ANY($1) GROUP BY 1, 2`, [ids]),
    pg.query(
      `SELECT pi.drug_id, p.product_id, p.brand, p.country_code::text AS country,
              ARRAY(SELECT d.drug_name FROM medguard.product_ingredients o JOIN medguard.drugs d USING (drug_id)
                     WHERE o.product_id = p.product_id AND o.drug_id <> pi.drug_id ORDER BY d.drug_name) AS others
         FROM medguard.product_ingredients pi JOIN medguard.products p USING (product_id)
        WHERE pi.drug_id = ANY($1) AND p.retired_at IS NULL
        ORDER BY lower(p.brand), p.product_id`, [ids]),
    formularyRecordOf(pg, base.lead.drug_id),
    // The latest US label's boxed warning among the medicine's single-ingredient US products
    // (ingredient_key is the drug id alone): a combination's warning is never the medicine's.
    pg.query(
      `SELECT l.set_id AS "setId", l.effective::text AS effective, l.boxed_warning AS text
         FROM medguard.products p JOIN medguard.product_labels pl USING (product_id)
         JOIN medguard.us_labels l USING (set_id)
        WHERE p.ingredient_key = $1::text AND p.country_code = 'US' AND p.retired_at IS NULL
          AND l.boxed_warning IS NOT NULL
        ORDER BY l.effective DESC, l.set_id LIMIT 1`, [base.lead.drug_id]),
  ]);
  // A single-ingredient product (no other ingredient) carries its presentations; a
  // combination carries its other ingredients instead.
  const singleIds = products.rows.filter((p) => !p.others.length).map((p) => p.product_id);
  const { rows: pres } = await pg.query(PRESENTATIONS_BY_PRODUCT_SQL('$1::int[]'), [singleIds]);
  const presOf = new Map(pres.map((r) => [r.product_id, r.presentations]));
  for (const p of products.rows) p.presentations = p.others.length ? null : (presOf.get(p.product_id) ?? []);
  return {
    slug: base.slug,
    name: base.name,
    // The name to title it by where the Philippine formulary calls it otherwise; null: `name`.
    phName: base.lead.ph_name,
    aliases: base.lead.alt_names,
    classes: classes.rows,
    formulary: base.lead.formulary,
    // What the documents show about the base medicine's listing (the dated record).
    formularyRecord,
    usBoxedWarning: boxed.rows[0] ?? null,
    requested,
    sections: base.entries.map((e) => ({
      section: e.section,
      drugName: e.drug_name,
      formulary: e.formulary,
      countries: COUNTRIES.map((c) => countryOf(
        c,
        products.rows.filter((p) => p.drug_id === e.drug_id),
        supply.rows.find((s) => s.drug_id === e.drug_id && s.country === c)?.codes,
      )),
    })),
  };
}
