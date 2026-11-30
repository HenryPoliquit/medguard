// Pure functions over the PH FDA register; tests in test/phfda-normalise.test.js.
import { normaliseIngredient } from './hsa-normalise.js';
import { titleCaseBrand } from './brand-case.js';
import { presentationOf } from './dosage-form.js';
import { phStrengths } from './strength.js';

const PHFDA_FILE = 'phfda-products.json';

const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
  'september', 'october', 'november', 'december'];

function isoDate(text) {
  const m = /^(\d{1,2}) ([a-z]+) (\d{4})$/i.exec(clean(text));
  const month = m && MONTHS.indexOf(m[2].toLowerCase());
  if (!m || month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

function projectRow(raw) {
  return {
    reg: clean(raw.registration_number),
    brand: clean(raw.brand_name),
    generic: clean(raw.generic_name),
    form: clean(raw.dosage_strength_form),
    classification: clean(raw.classification),
    issued: isoDate(raw.issuance_date),
    expires: isoDate(raw.expiry_date),
    app: clean(raw.app_type),
    manufacturer: clean(raw.manufacturer) || null,
    madeIn: clean(raw.country_of_origin) || null,
    importer: clean(raw.importer) || null,
    distributor: clean(raw.distributor) || null,
    trader: clean(raw.trader) || null,
    packaging: clean(raw.packaging) || null,
    category: clean(raw.pharmacologic_category) || null,
  };
}

// Null unless https: the website renders it as a link.
function projectLeaflet(raw) {
  const link = clean(raw.file_link);
  if (!URL.canParse(link) || new URL(link).protocol !== 'https:') return null;
  return { reg: clean(raw.registration_number), version: clean(raw.version), link };
}

// Code-point order, so the file sorts the same on every machine.
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function attachLeaflets(rows, leaflets) {
  const byReg = new Map();
  for (const { reg, version, link } of leaflets) {
    if (!byReg.has(reg)) byReg.set(reg, new Map());
    byReg.get(reg).set(`${version} ${link}`, { version, link });
  }
  const regs = new Set(rows.map((r) => r.reg));
  return {
    rows: rows.map((r) => (byReg.has(r.reg)
      ? { ...r, leaflets: [...byReg.get(r.reg).values()].sort((a, b) => cmp(a.version, b.version) || cmp(a.link, b.link)) }
      : r)),
    unmatched: [...byReg.keys()].filter((reg) => !regs.has(reg)).length,
  };
}

// A repeat keeps the latest issue, then expiry, then JSON order, so search order never matters.
function mergeRegistrations(rows) {
  const best = new Map();
  for (const r of rows) {
    const held = best.get(r.reg);
    if (!held) { best.set(r.reg, r); continue; }
    const order = cmp(r.issued ?? '', held.issued ?? '') || cmp(r.expires ?? '', held.expires ?? '')
      || cmp(JSON.stringify(held), JSON.stringify(r));
    if (order > 0) best.set(r.reg, r);
  }
  return [...best.values()].sort((a, b) => cmp(a.reg, b.reg));
}

function searchTerms(drugs) {
  const terms = new Set();
  for (const d of drugs) {
    for (const name of [d.drug_name, d.generic_name, ...(d.alt_names ?? [])]) {
      const t = clean(String(name ?? '').replace(/\([^)]*\)/g, ' ')).toLowerCase();
      if (t.length >= 3) terms.add(t);
    }
  }
  return [...terms].sort(cmp);
}

// Expiry is judged against the harvest date, never the clock, so rebuilds agree.
function skipReason(row, harvested) {
  if ([row.reg, row.generic, row.brand].some((v) => /for export (use )?only/i.test(v ?? ''))) return 'export only';
  if (/^VRP?-/i.test(row.reg ?? '')
      || [row.generic, row.app, row.brand].some((v) => /[([]\s*vet\.?\s*[)\]]/i.test(v ?? ''))) {
    return 'veterinary';
  }
  if (!row.expires) return 'no expiry date';
  if (row.expires < harvested) return 'expired';
  return null;
}

const PLACEHOLDERS = new Set(['', 'none', 'unbranded']);

// A bracketed flavour is not part of the brand; "Unbranded" and "None" are placeholders.
function brandOf(row) {
  const brand = clean(clean(row.brand).replace(/[([][^)\]]*flavou?r[^)\]]*[)\]]/gi, ' '));
  if (PLACEHOLDERS.has(brand.toLowerCase())) return null;
  return titleCaseBrand(brand);
}

// The same rule as saltForms in db/pndf-normalise.js.
function saltStems(drugNames) {
  const names = drugNames.map((n) => n.toLowerCase());
  return (name) => names.some((n) => n.startsWith(`${name} `) && !n.startsWith(`${name} (`));
}

// Each checked against RxNorm and WHO's ATC index (docs/audit/2026-10-23-ph-fda-import.md). Never a
// different moiety or a salt the register does not state.
const CORRECTIONS = {
  'alpha lipoic acid': 'thioctic acid', // synonym (WHO A16AX01)
  'alpha-lipoic acid': 'thioctic acid', // synonym (WHO A16AX01)
  'aluminum hydrozide': 'aluminum hydroxide', // misspelling
  'amphotericin-b': 'amphotericin b', // misspelling
  'beta-carotene': 'beta carotene', // misspelling
  betametasone: 'betamethasone', // misspelling
  bromphenamine: 'brompheniramine', // misspelling
  budenoside: 'budesonide', // misspelling
  'bupivacaine hydrochloride in dextrose': 'bupivacaine', // salt kept, and its vehicle
  'chlorhexidine digluconate': 'chlorhexidine', // salt the normaliser keeps
  chlorpheniamine: 'chlorpheniramine', // misspelling
  'chorionic gonadotropin': 'human chorionic gonadotropin', // synonym (WHO G03GA01)
  chrlorhexidine: 'chlorhexidine', // misspelling
  cinchocaine: 'dibucaine', // synonym: the INN, RxNorm's dibucaine
  'clonidine hydrocloride': 'clonidine', // misspelling
  'co-amoxiclav': 'amoxicillin + clavulanic acid', // missing "+": a combination's name (WHO J01CR02)
  cyanbocobalamin: 'cyanocobalamin', // misspelling
  cyanocobalamine: 'cyanocobalamin', // misspelling
  dextromethophan: 'dextromethorphan', // misspelling
  divalproex: 'valproic acid', // synonym: a salt of valproic acid (WHO N03AG01)
  entecapone: 'entacapone', // misspelling
  'ethyl alcohol': 'ethanol', // synonym
  'folinic acid': 'leucovorin', // synonym: RxNorm's leucovorin (WHO calcium folinate)
  'hepatitis b vaccine': 'hepatitis b surface antigen vaccine', // synonym (WHO J07BC01)
  hydorxychloroquine: 'hydroxychloroquine', // misspelling
  hydrochlorthiazide: 'hydrochlorothiazide', // misspelling
  'hydrocortisone acetate': 'hydrocortisone', // ester the salt guard keeps; DDInter has no acetate
  'iron ferric carboxymaltose': 'ferric carboxymaltose', // "Iron (as Ferric Carboxymaltose)": RxNorm IN 1433693
  'iron ferric hydroxide sucrose complex': 'iron sucrose', // synonym: RxNorm's exact match is iron sucrose (24909)
  'isosorbide mononitrte': 'isosorbide mononitrate', // misspelling
  'isosorbide-5-mononitrate': 'isosorbide mononitrate', // synonym (WHO C01DA14)
  'ketorolac tromethamine': 'ketorolac', // salt DDInter also lists as a drug (WHO M01AB15)
  leuprorelin: 'leuprolide', // synonym: the INN, RxNorm's leuprolide
  'levocetirizine dihydrochloride': 'levocetirizine', // salt the normaliser keeps
  levomepromazine: 'methotrimeprazine', // synonym: the INN, RxNorm's methotrimeprazine
  losaratan: 'losartan', // misspelling
  'losartan potasium': 'losartan', // misspelling
  'losartan potassiumn': 'losartan', // misspelling
  lpratropium: 'ipratropium', // misspelling
  'magnessium hydroxide': 'magnesium hydroxide', // misspelling
  merformin: 'metformin', // misspelling
  metforinin: 'metformin', // misspelling
  'metformin hydrchloride': 'metformin', // misspelling
  'metformin hydrochlorde': 'metformin', // misspelling
  'metformin hydrocholoride': 'metformin', // misspelling
  'metformin hyrdochloride': 'metformin', // misspelling
  'metformin hyydrochloride': 'metformin', // misspelling
  methylcobalamin: 'mecobalamin', // synonym (WHO B03BA05)
  methylprednisoone: 'methylprednisolone', // misspelling
  metronodazole: 'metronidazole', // misspelling
  'n-acetyl-p-aminophenol': 'acetaminophen', // synonym: RxNorm's exact match is acetaminophen (IN 161; WHO N02BE01)
  'nicardipine hydochloride': 'nicardipine', // misspelling
  nitroglycerine: 'nitroglycerin', // misspelling
  'olmesartan medoxomil': 'olmesartan', // ester the normaliser keeps (WHO C09CA08)
  oprhenadrine: 'orphenadrine', // misspelling
  'phenylephrine hydrochlroide': 'phenylephrine', // misspelling
  phenylphrine: 'phenylephrine', // misspelling
  phenylpronolamine: 'phenylpropanolamine', // misspelling
  'polymyxin-b': 'polymyxin b', // misspelling
  'polymyxin-b-sulfate': 'polymyxin b', // misspelling, and its salt
  'recombinant human erythropoietin alfa': 'epoetin alfa', // synonym (WHO B03XA01)
  resorcin: 'resorcinol', // synonym (WHO D10AX02)
  's-amlodipine': 'levamlodipine', // synonym: the INN (WHO C08CA17)
  salmetrol: 'salmeterol', // misspelling
  'silver sulfadiazone': 'silver sulfadiazine', // misspelling
  suxamethonium: 'succinylcholine', // synonym: the INN, RxNorm's succinylcholine
  tocopherol: 'vitamin e', // synonym (WHO A11HA03)
  'tramadol hyrochloride': 'tramadol', // misspelling
  'valproate semisodium': 'valproic acid', // synonym: divalproex sodium (WHO N03AG01)
  // Found by --suggest after DDInter's website added the drugs (2026-10-24).
  'apagliflozin': 'dapagliflozin', // misspelling
  'beclometasone diproprionate': 'beclometasone', // misspelling, and its salt (DDInter's alias)
  'chlorphenamine malaeate': 'chlorphenamine', // misspelling, and its salt
  'coenzyme q10': 'ubidecarenone', // synonym: RxNorm's exact match (WHO C01EB09)
  'dapagliflozin metformin': 'dapagliflozin + metformin', // missing "+": a combination
  'garlic extract': 'garlic', // synonym: RxNorm's exact match is garlic preparation
  'methoxy polyethylene glycol - epoetin beta': 'methoxy polyethylene glycol-epoetin beta', // spacing
  'povidone - iodine': 'povidone-iodine', // spacing
  'povidone iodine': 'povidone-iodine', // spelling: RxNorm's exact match (WHO D08AG02)
  'senna leaves': 'senna leaf', // synonym: RxNorm's exact match is senna leaf extract
};

// Strengths listed in reverse: by position Saphdecon would read paracetamol 25 mg. A belt beside
// confirmPairings.
const STRENGTH_ORDER_CONTRADICTED = new Set(['DRP-13874']);

// Never stored this way, and never a unit conversion.
const byValue = (strength) => strength.replace(/\d+(?:\.\d+)?/g, (n) => String(Number(n)));

function pairingKey(strengths) {
  return strengths.map((s) => `${s.drugId}=${byValue(s.strength)}`).sort().join(';');
}

// A combination keeps its positional pairing only when another register agrees or all strengths are
// equal; a strength on the wrong ingredient is worse than none.
function confirmPairings(products, confirmed) {
  const counts = { confirmed: 0, equal: 0, unconfirmed: 0 };
  const out = products.map((p) => (p.drugIds.length < 2 || !p.presentations ? p : {
    ...p,
    presentations: p.presentations.map((pr) => {
      if (!pr.strengths) return pr;
      if (confirmed.has(pairingKey(pr.strengths))) counts.confirmed += 1;
      else if (new Set(pr.strengths.map((s) => byValue(s.strength))).size === 1) counts.equal += 1;
      else {
        counts.unconfirmed += 1;
        return { ...pr, strengths: null };
      }
      return pr;
    }),
  }));
  return { products: out, counts };
}

const HYDRATE = /(\s+(anhydrous|(mono|di|tri|tetra|penta|hexa|hepta|hemi|sesqui)hydrate))+$/;

function rawKeys(row, { isSaltStem, drugsNamed, corrections }) {
  // "/" separates unless between two numbers ("130/0.4") or in w/v, w/w, v/v.
  return clean(row.generic)
    .split(/\s*\+\s*|(?<!\d\s*|\b[wv]\s*)\s*\/\s*(?!\s*[wv]\b)|(?<!\b[wv]\s*)\s*\/\s*(?!\s*\d|\s*[wv]\b)/i)
    .filter(Boolean).map((part) => {
    const p = part.replace(/\bhc[i1]\b/gi, 'HCl').replace(/\bhbr\b/gi, 'hydrobromide');
    const bare = normaliseIngredient(p);
    const salted = p.toLowerCase()
      .replace(/\(\s*as\s+([^)]*)\)/g, ' $1')
      .replace(/\[\s*equivalent to\s+([^\]]*)\]/g, ' $1')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
      .replace(/[^a-z0-9 -]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const as = /\(\s*as\s+([^)]*)\)/i.exec(p);
    // The register counts the element; the "(as ...)" compound is the medicine.
    if (as) {
      const compound = normaliseIngredient(as[1]);
      if (compound.startsWith(`${bare} `) && drugsNamed(compound).size) return compound;
    }
    // "Isosorbide (as Mononitrate)" is isosorbide mononitrate; its hydrate water is not part of the
    // salt.
    if (bare !== salted && isSaltStem(bare)) return salted.replace(HYDRATE, '');
    // "Iodine (as Iohexol)" is held back: as Iodine, Iohexol + Metformin (Major) read as an
    // all-clear.
    if (as && normaliseIngredient(`x ${as[1]}`) !== 'x') {
      const named = drugsNamed(normaliseIngredient(as[1]));
      const own = drugsNamed(Object.hasOwn(corrections, bare) ? corrections[bare] : bare);
      if (named.size && ![...named].some((id) => own.has(id))) return salted;
    }
    return bare;
  });
}

const none = () => new Set();

// Also whether the keys match the register's parts one for one, which the strengths need.
function keysOf(row, { corrections = CORRECTIONS, isSaltStem = () => false, drugsNamed = none } = {}) {
  const raw = rawKeys(row, { isSaltStem, drugsNamed, corrections });
  const expanded = raw.flatMap((k) => (k in corrections ? corrections[k].split(' + ') : [k]));
  const keys = [...new Set(expanded)];
  return { keys, partCount: keys.length === raw.length && expanded.length === raw.length ? raw.length : null };
}

function ingredientsOf(row, opts) {
  return keysOf(row, opts).keys;
}

// Eleven spellings of three classes; anything else is never guessed.
function supplyStatus(classification) {
  const v = clean(classification).toLowerCase();
  const hits = [
    ['rx', /\bprescription\b|\brx\b/],
    ['otc', /over-the-counter|\botc\b/],
    ['hr', /household remedy|\bhr\b/],
  ].filter(([, re]) => re.test(v));
  return hits.length === 1 ? hits[0][0] : null;
}

function productCandidates(rows, harvested, opts) {
  const counts = {
    rows: 0, 'export only': 0, veterinary: 0, 'no expiry date': 0, expired: 0,
    'no brand': 0, 'no usable ingredient': 0, single: 0, combination: 0,
  };
  const candidates = [];
  for (const row of rows) {
    counts.rows++;
    const reason = skipReason(row, harvested);
    if (reason) { counts[reason]++; continue; }
    const brand = brandOf(row);
    if (!brand) { counts['no brand']++; continue; }
    const { keys: ingredients, partCount } = keysOf(row, opts);
    if (!ingredients.length || ingredients.some((k) => !k)) { counts['no usable ingredient']++; continue; }
    if (ingredients.includes(normaliseIngredient(brand))) { counts['no brand']++; continue; }
    counts[ingredients.length > 1 ? 'combination' : 'single']++;
    const strengths = partCount && !STRENGTH_ORDER_CONTRADICTED.has(row.reg) && phStrengths(row.form, partCount);
    candidates.push({
      brand,
      ingredients,
      presentations: [{ ...presentationOf(row.form), strengths: strengths || null }],
      registrations: [{
        ref: row.reg, kind: 'fda-ph', presentation: row.form || null, issued: row.issued, expires: row.expires, application: row.app || null,
        manufacturer: row.manufacturer ?? null, manufacturerCountry: row.madeIn ?? null, importer: row.importer ?? null,
        distributor: row.distributor ?? null, trader: row.trader ?? null, packaging: row.packaging ?? null,
        leaflets: row.leaflets ?? null, asOf: harvested,
      }],
    });
  }
  return { candidates, counts };
}

// Single-ingredient registrations only: Neozep being OTC says nothing about phenylephrine alone.
function supplyStatuses(rows, harvested, opts) {
  const statuses = new Map();
  const unknown = new Map();
  for (const row of rows) {
    if (skipReason(row, harvested)) continue;
    const keys = ingredientsOf(row, opts);
    if (keys.length !== 1 || !keys[0]) continue;
    const code = supplyStatus(row.classification);
    if (!code) {
      const spelling = clean(row.classification);
      unknown.set(spelling, (unknown.get(spelling) ?? 0) + 1);
      continue;
    }
    if (!statuses.has(keys[0])) statuses.set(keys[0], new Set());
    statuses.get(keys[0]).add(code);
  }
  return { statuses, unknown };
}

function staleCorrections(rows, { corrections = CORRECTIONS, isSaltStem = () => false, drugsNamed = none } = {}) {
  const seen = new Set(rows.flatMap((r) => rawKeys(r, { isSaltStem, drugsNamed, corrections })));
  return Object.keys(corrections).filter((k) => !seen.has(k));
}

export {
  PHFDA_FILE,
  CORRECTIONS,
  isoDate,
  projectRow,
  projectLeaflet,
  attachLeaflets,
  mergeRegistrations,
  searchTerms,
  skipReason,
  brandOf,
  saltStems,
  ingredientsOf,
  supplyStatus,
  productCandidates,
  supplyStatuses,
  staleCorrections,
  pairingKey,
  confirmPairings,
};
