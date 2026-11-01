// Turning Singapore's therapeutic-products register into things MedGuard can store.
//
// Pure functions, no database and no network, so the rules that decide what counts as a
// brand are testable on their own (test/hsa-normalise.test.js). Every rule below exists
// because the real file needed it — the measurements are in
// docs/audit/2026-08-30-feature-research.md and docs/report/appendices/data-provenance.md.
//
// Source: HSA "Listing of Registered Therapeutic Products", via data.gov.sg.
// Columns used: Productname, Activeingredients, Strength, Dosageform,
//               Forensicclassification.

// Salt, ester and hydrate qualifiers. Stripped ONLY from the END of an ingredient name.
//
// This is the rule that matters most and the one that is easy to get wrong: an earlier
// pass stripped these anywhere in the string, which turned "sodium chloride" into
// "chloride" — 24 products in one run. That direction of error produces WRONG matches,
// not missing ones, which is far worse in a drug-interaction tool.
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

// Pharmacopoeia marks ("amiodarone hydrochloride bp"): the standard a substance meets, never
// part of its name. Dropped as whole words wherever they stand.
const PHARMACOPOEIA = /\b(bp|usp|jp|ep|ph eur)\b/g;

// A strength written before or after the name ("0.9% sodium chloride", "amiodarone 47.3mg"),
// as tokens once punctuation is gone: a number, a number with its unit, or a unit alone. A
// run is a strength only when it holds a number and a unit, so a locant ("2,4-dichlorobenzyl
// alcohol") and a letter that is part of a name ("immunoglobulin g") stay. '%' becomes the
// unit word "pct" so it survives the punctuation pass.
const STRENGTH_TOKEN = /^(\d+(mg|mcg|g|ml|iu|units?|meq|mmol)?|mg|mcg|g|ml|iu|units?|meq|mmol|pct)$/;
const isStrength = (run) => run.some((w) => /\d/.test(w)) && run.some((w) => /\D/.test(w));

// Dosage form and route words that appear inside Productname. Stripped from the end
// while recovering a brand: "FUCON CAPSULE 10 mg" -> "FUCON".
const FORM_WORDS = new Set([
  'tablet', 'tablets', 'capsule', 'capsules', 'cream', 'ointment', 'gel', 'lotion',
  'solution', 'suspension', 'syrup', 'drops', 'drop', 'injection', 'infusion',
  'powder', 'granules', 'troche', 'lozenge', 'spray', 'inhaler', 'patch',
  'suppository', 'pessary', 'emulsion', 'paste', 'shampoo', 'eye', 'ear', 'nasal',
  'oral', 'topical', 'sterile', 'film-coated', 'coated',
  // Routes and containers. These trail long descriptive registrations such as
  // "CYTARINE KABI SOLUTION FOR INJECTION OR INFUSION", where the trade name is the
  // first token or two and everything after it describes the presentation.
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

// Multi-ingredient products use '&&' in this register. productCandidates() keeps all of a
// row's ingredients, so a combination becomes one product of several drugs; legal status
// is still taken from single-ingredient rows only.
const COMBINATION_SEPARATOR = '&&';

/** Ingredient strings for one row. One entry for a single-ingredient product. */
function ingredientsOf(row) {
  return String(row.Activeingredients || '')
    .split(COMBINATION_SEPARATOR)
    .map((s) => s.trim())
    .filter(Boolean);
}

function isCombination(row) {
  return ingredientsOf(row).length > 1;
}

/**
 * An active-ingredient string reduced to something that can be matched against the
 * four name columns (src/services/nameMatch.js).
 *
 * Returns '' when nothing usable is left, which the caller must treat as unresolved
 * rather than as a match against an empty string.
 */
function normaliseIngredient(raw) {
  let s = String(raw || '')
    .toLowerCase()
    // "rosuvastatin eqv rosuvastatin" — HSA's equivalence notation.
    .replace(/\beqv\b.*$/, ' ')
    // "(as trihydrate)", "(vet.)", "(equivalent to ...)"
    .replace(/\([^)]*\)/g, ' ')
    // "losartan equivalent to losartan potassium 50mg": the same notation, spelt out.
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
  // "amlodipine as besilate": an unbracketed "(as ...)", dropped only when all it names is
  // salt words. "iodine as iohexol" names a medicine, and stays.
  const as = tokens.indexOf('as');
  if (as > 0 && as < tokens.length - 1 && tokens.slice(as + 1).every((w) => TRAILING_QUALIFIERS.has(w))) {
    tokens.splice(as);
  }
  // Strip a trailing qualifier ONLY when a real drug name is left behind.
  //
  // "chloride" is both a salt suffix ("benzalkonium chloride") and half of a medicine in
  // its own right ("sodium chloride"). Stopping at one token is not enough to tell them
  // apart — "sodium chloride" would reduce to "sodium". The distinction is whether what
  // remains is itself nothing but qualifier words: if it is, this was never a salt form
  // of something else, it was the drug.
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

/** Veterinary products are flagged "(vet.)" and must never enter a human drug list. */
function isVeterinary(row) {
  return /\(\s*vet\.?\s*\)/i.test(String(row.Activeingredients || ''))
    || /\bvet\b/i.test(String(row.Productname || ''));
}

/**
 * Legal supply status, normalised to MedGuard's three values.
 *
 * Singapore's field is clean — exactly three spellings across the whole register — so
 * an unrecognised value is genuinely new, and is returned as null rather than guessed.
 * Never default this: telling someone a prescription medicine is general-sale is the
 * one error that matters here.
 */
function legalStatus(row) {
  const v = String(row.Forensicclassification || '').toLowerCase().replace(/\s+/g, ' ').trim();
  if (v === 'prescription only') return 'rx';
  if (v === 'pharmacy only') return 'pharmacy';
  if (v === 'general sale list') return 'general';
  return null;
}

/**
 * The brand a product is sold under, recovered from Productname, or null.
 *
 * Productname carries form and strength: "FUCON CAPSULE 10 mg". Strip what the row
 * already tells us (Strength, Dosageform), then trailing form words and trailing
 * numeric/unit runs.
 *
 * Returning null is a normal outcome, not a failure. Recovering a brand WRONGLY is
 * worse than recovering none: the whole promise of this column is "this is what it is
 * sold as", and an invented answer breaks it.
 */
function brandFrom(row) {
  let name = String(row.Productname || '').replace(/\s+/g, ' ').trim();
  if (!name) return null;

  const drop = (text) => {
    const t = String(text || '').trim();
    if (!t) return;
    // Escape for use as a literal.
    const re = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig');
    name = name.replace(re, ' ').replace(/\s+/g, ' ').trim();
  };
  drop(row.Strength);
  drop(row.Dosageform);

  // Trailing strength runs the Strength column did not spell identically:
  // "10 mg", "0.025% w/w", "20 mg/g", "5% w/v".
  name = name
    .replace(/[\d.,]+\s*%?\s*(w\/w|w\/v|v\/v)?\s*$/i, ' ')
    .replace(/[\d.,]+\s*(mg|mcg|g|ml|iu|units?)(\s*\/\s*[\d.,]*\s*(mg|mcg|g|ml))?\s*$/i, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Trailing form/route words, repeatedly: "CHLORAMPHENICOL EAR DROPS" -> "CHLORAMPHENICOL".
  // Prepositions go too, or stripping "INFUSION" from "SOLUTION FOR INFUSION" leaves a
  // brand ending in a dangling "FOR".
  const DANGLING = new Set(['for', 'of', 'with', 'in', 'and', 'or', '&', '-']);
  let tokens = name.split(' ').filter(Boolean);
  let changed = true;
  while (changed && tokens.length > 1) {
    const last = tokens[tokens.length - 1].toLowerCase();
    changed = FORM_WORDS.has(last) || DANGLING.has(last);
    if (changed) tokens.pop();
  }
  // A single leftover form word is not a brand.
  if (tokens.length === 1 && FORM_WORDS.has(tokens[0].toLowerCase())) return null;
  const candidate = tokens.join(' ').replace(/[-–—,]+$/, '').trim();
  if (!candidate) return null;

  const flat = candidate.toLowerCase();
  if (DESCRIPTORS.has(flat)) return null;

  // The product named after its own ingredient is a generic, not a brand.
  // "CHLORAMPHENICOL EAR DROPS 5% w/v" reduces to "chloramphenicol", which is the
  // active ingredient — so there is no trade name here to record.
  for (const ing of ingredientsOf(row)) {
    if (flat === normaliseIngredient(ing)) return null;
  }
  if (flat === normaliseIngredient(candidate) && ingredientsOf(row).length === 1
      && normaliseIngredient(candidate) === normaliseIngredient(ingredientsOf(row)[0])) {
    return null;
  }
  return candidate;
}

/**
 * Every register row that can be a product, as { brand, ingredients }: one normalised
 * ingredient for a single-ingredient row, several for a '&&' combination
 * (docs/audit/2026-10-21-combination-products-spec.md).
 *
 * Veterinary rows and rows with no recoverable brand are skipped and counted, as before.
 * So is a row with any ingredient that normalises to nothing: matching the rest would
 * store a combination with one of its ingredients missing.
 */
function productCandidates(rows) {
  const counts = { veterinary: 0, single: 0, combination: 0, noBrand: 0, noIngredient: 0 };
  const candidates = [];
  for (const row of rows) {
    if (isVeterinary(row)) { counts.veterinary++; continue; }
    const parts = ingredientsOf(row);
    const ingredients = parts.map(normaliseIngredient);
    if (!ingredients.length || ingredients.some((i) => !i)) { counts.noIngredient++; continue; }
    // House casing applied where the brand string is created, as for single rows.
    const brand = titleCaseBrand(brandFrom(row));
    if (!brand) { counts.noBrand++; continue; }
    const unique = [...new Set(ingredients)];
    counts[unique.length > 1 ? 'combination' : 'single']++;
    // The register states the route, so it is read rather than inferred from the form.
    const label = [row.Strength, String(row.Dosageform || '').toLowerCase()].map((v) => String(v || '').trim()).filter(Boolean).join(' ');
    // The strengths follow the register's parts, so two parts that merge into one ingredient leave none.
    const strengths = unique.length === parts.length ? sgStrengths(row.Strength, parts.length) : null;
    // The register's own details, as written; the approval date is day first ("5/4/1988").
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
