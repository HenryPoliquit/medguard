// Pure functions over Singapore's HSA register; tests in test/hsa-normalise.test.js.

// Stripped only from the END: stripping anywhere turned "sodium chloride" into "chloride".
import { titleCaseBrand } from './brand-case.js';
import { presentationOf } from './dosage-form.js';
import { sgStrengths } from './strength.js';

const TRAILING_QUALIFIERS = new Set([
  'hydrochloride', 'hcl', 'sodium', 'potassium', 'calcium', 'magnesium', 'zinc',
  'maleate', 'sulfate', 'sulphate', 'tartrate', 'succinate', 'besylate', 'mesylate',
  'fumarate', 'citrate', 'acetate', 'phosphate', 'nitrate', 'bromide', 'chloride',
  'hydrobromide', 'embonate', 'pamoate', 'lactate', 'stearate', 'palmitate',
  'xinafoate', 'tosylate', 'oxalate', 'propionate', 'furoate', 'valerate',
  'dipropionate', 'acetonide', 'base', 'anhydrous', 'monohydrate', 'dihydrate',
  'trihydrate', 'besilate', 'mesilate', 'tosilate',
]);

const PHARMACOPOEIA = /\b(bp|usp|jp|ep|ph eur)\b/g;

// A run is a strength only with a number and a unit, so locants ("2,4-dichlorobenzyl") stay.
const STRENGTH_TOKEN = /^(\d+(mg|mcg|g|ml|iu|units?|meq|mmol)?|mg|mcg|g|ml|iu|units?|meq|mmol|pct)$/;
const isStrength = (run) => run.some((w) => /\d/.test(w)) && run.some((w) => /\D/.test(w));

const FORM_WORDS = new Set([
  'tablet', 'tablets', 'capsule', 'capsules', 'cream', 'ointment', 'gel', 'lotion',
  'solution', 'suspension', 'syrup', 'drops', 'drop', 'injection', 'infusion',
  'powder', 'granules', 'troche', 'lozenge', 'spray', 'inhaler', 'patch',
  'suppository', 'pessary', 'emulsion', 'paste', 'shampoo', 'eye', 'ear', 'nasal',
  'oral', 'topical', 'sterile', 'film-coated', 'coated',
  'intravenous', 'intramuscular', 'subcutaneous', 'inhalation', 'injections',
  'use', 'vial', 'vials', 'ampoule', 'ampoules', 'sachet', 'sachets', 'bottle',
  'solvent', 'concentrate', 'sustained', 'release', 'prolonged', 'modified',
]);
// ponytail: hand-tuned word list, and the register has ~5,500 differently-worded
// product names, so a handful still keep a descriptive tail ("OMEPRO OMEPRAZOLE POWDER
// FOR SOLUTION"). They are ugly rather than wrong — the trade name is still in there and
// still matches a search. Upgrade path if it matters: keep only the tokens before the
// first form word rather than stripping from the end.

// Product names that are descriptions rather than trade names. Hand-seeded from the
// register; a name here is never stored as a brand.
//
// ponytail: hand-seeded list, so a genuinely-branded product with a generic-sounding
// name is dropped and a rare descriptor slips through. Upgrade path if it matters:
// require a candidate brand to appear on licences from more than one licence holder
// before trusting it, which no single row can tell you.
const DESCRIPTORS = new Set([
  'antifungal', 'antiseptic', 'antibacterial', 'antacid', 'analgesic', 'laxative',
  'cough syrup', 'eye drops', 'ear drops', 'saline', 'glucose', 'water for injection',
  'oral rehydration salts', 'medicated plaster', 'zinc oxide',
]);

// Combinations use '&&'; legal status comes from single-ingredient rows only.
const COMBINATION_SEPARATOR = '&&';

function ingredientsOf(row) {
  return String(row.Activeingredients || '')
    .split(COMBINATION_SEPARATOR)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isCombination(row) {
  return ingredientsOf(row).length > 1;
}

// Empty when nothing usable is left: the caller treats it as unresolved.
function normaliseIngredient(raw) {
  let s = String(raw || '')
    .toLowerCase()
    .replace(/\beqv\b.*$/, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\bequivalent to\b.*$/, ' ')
    .replace(/%/g, ' pct ')
    .replace(/[^a-z0-9 -]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(PHARMACOPOEIA, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let tokens = s.split(' ').filter(Boolean);
  let lead = 0;
  while (lead < tokens.length - 1 && STRENGTH_TOKEN.test(tokens[lead])) lead++;
  if (isStrength(tokens.slice(0, lead))) tokens.splice(0, lead);
  let tail = tokens.length;
  while (tail > 1 && STRENGTH_TOKEN.test(tokens[tail - 1])) tail--;
  if (isStrength(tokens.slice(tail))) tokens.splice(tail);
  tokens = tokens.filter((w) => w !== 'pct');
  // Dropped only when all it names is salt words: "iodine as iohexol" stays.
  const as = tokens.indexOf('as');
  if (as > 0 && as < tokens.length - 1 && tokens.slice(as + 1).every((w) => TRAILING_QUALIFIERS.has(w))) {
    tokens.splice(as);
  }
  // Only when what remains is not itself all qualifier words ("sodium chloride" is the drug).
  const allQualifiers = (t) => t.every((w) => TRAILING_QUALIFIERS.has(w));
  while (
    tokens.length > 1
    && TRAILING_QUALIFIERS.has(tokens[tokens.length - 1])
    && !allQualifiers(tokens.slice(0, -1))
  ) {
    tokens.pop();
  }
  return tokens.join(' ');
}

function isVeterinary(row) {
  return /\(\s*vet\.?\s*\)/i.test(String(row.Activeingredients || ''))
    || /\bvet\b/i.test(String(row.Productname || ''));
}

// Never defaulted: calling a prescription medicine general-sale is the error that matters.
function legalStatus(row) {
  const v = String(row.Forensicclassification || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (v === 'prescription only') return 'rx';
  if (v === 'pharmacy only') return 'pharmacy';
  if (v === 'general sale list') return 'general';
  return null;
}

// null is normal: a wrong brand is worse than none.
function brandFrom(row) {
  let name = String(row.Productname || '').replace(/\s+/g, ' ').trim();
  if (!name) return null;

  const drop = (text) => {
    const t = String(text || '').trim();
    if (!t) return;
    const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    name = name.replace(re, ' ').replace(/\s+/g, ' ').trim();
  };
  drop(row.Strength);
  drop(row.Dosageform);

  name = name
    .replace(/[\d.,]+\s*%?\s*(w\/w|w\/v|v\/v)?\s*$/i, ' ')
    .replace(/[\d.,]+\s*(mg|mcg|g|ml|iu|units?)(\s*\/\s*[\d.,]*\s*(mg|mcg|g|ml))?\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Prepositions too, or "SOLUTION FOR INFUSION" leaves a dangling "FOR".
  const DANGLING = new Set(['for', 'of', 'with', 'in', 'and', 'or', '&', '-']);
  let tokens = name.split(' ').filter(Boolean);
  let changed = true;
  while (changed && tokens.length > 1) {
    const last = tokens[tokens.length - 1].toLowerCase();
    changed = FORM_WORDS.has(last) || DANGLING.has(last);
    if (changed) tokens.pop();
  }
  if (tokens.length === 1 && FORM_WORDS.has(tokens[0].toLowerCase())) return null;
  const candidate = tokens.join(' ').replace(/[-–—,]+$/, '').trim();
  if (!candidate) return null;

  const flat = candidate.toLowerCase();
  if (DESCRIPTORS.has(flat)) return null;

  // A product named after its own ingredient is a generic.
  for (const ing of ingredientsOf(row)) {
    if (flat === normaliseIngredient(ing)) return null;
  }
  if (flat === normaliseIngredient(candidate) && ingredientsOf(row).length === 1
      && normaliseIngredient(candidate) === normaliseIngredient(ingredientsOf(row)[0])) {
    return null;
  }
  return candidate;
}

// A row with any ingredient that normalises to nothing is skipped, not stored short.
function productCandidates(rows) {
  const counts = { veterinary: 0, single: 0, combination: 0, noBrand: 0, noIngredient: 0 };
  const candidates = [];
  for (const row of rows) {
    if (isVeterinary(row)) { counts.veterinary++; continue; }
    const parts = ingredientsOf(row);
    const ingredients = parts.map(normaliseIngredient);
    if (!ingredients.length || ingredients.some((i) => !i)) { counts.noIngredient++; continue; }
    const brand = titleCaseBrand(brandFrom(row));
    if (!brand) { counts.noBrand++; continue; }
    const unique = [...new Set(ingredients)];
    counts[unique.length > 1 ? 'combination' : 'single']++;
    const label = [row.Strength, String(row.Dosageform || '').toLowerCase()].map((v) => String(v || '').trim()).filter(Boolean).join(' ');
    const strengths = unique.length === parts.length ? sgStrengths(row.Strength, parts.length) : null;
    const cell = (v) => String(v ?? '').trim() || null;
    const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(cell(row.Approvaldate) ?? '');
    candidates.push({
      brand,
      ingredients: unique,
      presentations: [{ ...presentationOf(label, { route: row.RouteofAdministration ?? '' }), strengths }],
      registrations: [{
        ref: cell(row.LicenceNo), kind: 'hsa', presentation: label || null, holder: cell(row.Licenseholder), manufacturer: cell(row.Manufacturer),
        manufacturerCountry: cell(row.Countryofmanufacturer),
        issued: d ? `${d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : null,
      }],
    });
  }
  return { candidates, counts };
}

export {
  ingredientsOf,
  isCombination,
  isVeterinary,
  normaliseIngredient,
  legalStatus,
  brandFrom,
  productCandidates,
  COMBINATION_SEPARATOR,
};
