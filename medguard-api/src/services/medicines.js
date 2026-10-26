// The Medicines section: one page per base medicine, identity only (spec §7, route option A).
//
// DDInter lists some medicines once per route ("Hydrocortisone (topical)", "Timolol
// (ophthalmic)", Human immunoglobulin G's four injection routes). Those are sections of the
// base medicine's page, not pages of their own; every other bracket ("Amphotericin B
// (liposomal)", "Heparin (flush)") names a medicine of its own. The rule lives here and only
// here: the website links by DDInter name and the medicine page canonicalises to the slug.
//
// Reference data only. Nothing in this module reads the interaction table.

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

// Every base medicine with its entries, its identity (from the plain entry, else the first by
// name) and, per country, the ids of the live products holding any of its entries, alone
// (singles) or with other drugs (combinations). Ids, not counts, so a product holding two
// entries of one base counts once.
async function loadBases(pg) {
  const [drugs, products] = await Promise.all([
    pg.query(
      `SELECT d.drug_id, d.ddinter_id, d.drug_name, COALESCE(d.alt_names, '{}') AS alt_names, d.class_atc, d.class_name,
              EXISTS (SELECT 1 FROM medguard.drug_formulary f
                       WHERE f.drug_id = d.drug_id AND f.source = 'pndf') AS formulary
         FROM medguard.drugs d`),
    pg.query(
      `SELECT pi.drug_id, p.country_code::text AS country,
              array_agg(p.product_id) FILTER (WHERE n.n = 1) AS singles,
              array_agg(p.product_id) FILTER (WHERE n.n > 1) AS combos
         FROM medguard.product_ingredients pi
         JOIN medguard.products p USING (product_id)
         JOIN (SELECT product_id, count(*) AS n FROM medguard.product_ingredients GROUP BY product_id) n USING (product_id)
        WHERE p.retired_at IS NULL
        GROUP BY pi.drug_id, p.country_code`),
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
  // Two bases can slugify alike ("Typhoid vaccine live" and "Typhoid vaccine (live)", two
  // DDInter entries): the one with the lowest drug id keeps the slug, each other takes its
  // DDInter id after it, so no page hides another.
  const bySlug = new Map();
  for (const b of [...bases.values()].sort((x, y) => x.lead.drug_id - y.lead.drug_id)) {
    if (bySlug.has(b.slug)) b.slug = `${b.slug}-${slugOf(b.lead.ddinter_id ?? String(b.lead.drug_id))}`;
    bySlug.set(b.slug, b);
  }
  return [...bases.values()];
}

const sortKey = (b) => b.name.toLowerCase();

// The browse list: one row per base medicine, sorted by name (code-point order, as COLLATE
// "C"). `country` keeps the bases with a live product there and counts that country's
// products; with none, every base and every country's products. `letter` is the name's first
// letter; `group` the display class's ATC first letter, or 'none'. `counts` are the bases per
// country under the same letter and group, for the country chips.
export async function listMedicines(pg, { country = null, letter = null, group = null, limit = 100, offset = 0 } = {}) {
  const bases = (await loadBases(pg))
    .filter((b) => !letter || b.name[0]?.toUpperCase() === letter.toUpperCase())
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
    aliases: b.lead.alt_names,
    className: b.lead.class_name,
    classAtc: b.lead.class_atc,
    formulary: b.lead.formulary,
    singles: size(b, 'singles'),
    combinations: size(b, 'combos'),
  }));
  return { rows, total: shown.length, counts };
}
