// A register's strength text ("500 mg Tablet", "250 mg/5mL Syrup (Melon Flavor)", Singapore's
// "65.0 mg&&500 mg", RxNorm's "triamterene 37.5 MG Oral Tablet") read as one strength per active
// ingredient, so Compare can say what two products have in common.
//
// Identity information only: nothing computes with a strength. Normalising changes spacing and
// case and nothing else, never a number and never a unit (no 1 g to 1000 mg). A strength is
// paired with an ingredient only when the counts agree and each part reads cleanly; otherwise
// the answer is null. Never guessed.

// Units, by lower-cased spelling. RxNorm writes units as UNT.
const UNITS = new Map([
  ['mg', 'mg'], ['mcg', 'mcg'], ['g', 'g'], ['kg', 'kg'], ['ml', 'mL'], ['l', 'L'], ['iu', 'IU'],
  ['unt', 'units'], ['units', 'units'], ['mmol', 'mmol'], ['meq', 'mEq'],
]);

// What a strength may be made of, before its first form or flavour word.
const UNIT_WORDS = [...UNITS.keys()].join('|');
const TOKEN = String.raw`(?:\d+(?:\.\d+)?|%|/|\bper\b|\bw/[vw]\b|(?:${UNIT_WORDS})\b)`;
const LEADING = new RegExp(String.raw`^\s*(?=\d)${TOKEN}(?:\s*${TOKEN})*`, 'i');

// One normalised strength: an amount, an optional denominator, an optional basis.
// "500 mg", "250 mg/5 mL", "100 mg/mL", "5% w/v". A bare number is not one.
const STRENGTH = /^\d+(?:\.\d+)?(?:%| [A-Za-z]+)(?:\/(?:\d+(?:\.\d+)? )?[A-Za-z]+)?(?: w\/[vw])?$/;

const BRACKETED = /\([^)]*\)|\[[^\]]*\]/g;

/**
 * Spacing and case only: one space between a number and its unit, "/" with no spaces, "per 5 mL"
 * as "/5 mL", units in their usual case (MG as mg, ML as mL, UNT as units), bracketed text
 * dropped. Null when there is no number.
 */
function normaliseStrength(text) {
  const s = String(text ?? '').replace(BRACKETED, ' ')
    .replace(/\s*\bper\s+/gi, '/').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
  if (!/\d/.test(s)) return null;
  return s.replace(/(\d)\s*%/g, '$1%').replace(/%\s*(?=w\/[vw]\b)/gi, '% ').replace(/(\d)\s*(?=[a-z])/gi, '$1 ')
    .replace(/[a-z]+/gi, (w) => UNITS.get(w.toLowerCase()) ?? w)
    .replace(/\bw\/[vw]\b/gi, (m) => m.toLowerCase());
}

/**
 * The run of strength words at the front of a label, normalised, however many strengths it holds.
 * A run that ends on "/" or "per" is cut off before its denominator ("1 mg/dose"): null.
 */
function leading(label) {
  const lead = String(label ?? '').replace(BRACKETED, ' ').match(LEADING)?.[0];
  return lead && !/(?:\/|\bper)\s*$/i.test(lead) ? normaliseStrength(lead) : null;
}

/**
 * The one strength a label starts with, normalised: "250 mg/5 mL Syrup (Orange Flavor)" is
 * "250 mg/5 mL". Null when the label does not start with a number and a unit.
 */
function strengthPart(label) {
  const s = leading(label);
  return s && STRENGTH.test(s) ? s : null;
}

/**
 * Philippine FDA `form` ("2.5 mg/500 mcg/125 mg per 5 mL Syrup") as `count` strengths, in the
 * register's order. The amounts are split on "/", and a denominator all of them share ("per 5 mL",
 * "/5 mL", "per mL") is appended to each. Null unless the amounts number exactly `count`.
 */
function phStrengths(form, count) {
  const lead = leading(form);
  if (!lead) return null;
  const basis = lead.match(/ (w\/[vw])$/)?.[1];
  const parts = (basis ? lead.slice(0, -basis.length - 1) : lead).split('/');
  // A last part with no number, or a number of volume, is a denominator ("/mL", "/5 mL").
  const denominator = parts.length > 1 && /^(?:[A-Za-z]+|\d+(?:\.\d+)? m?L)$/.test(parts.at(-1)) ? parts.pop() : null;
  if (parts.length !== count) return null;
  const out = parts.map((a) => [a, denominator].filter(Boolean).join('/') + (basis ? ` ${basis}` : ''));
  return out.every((s) => STRENGTH.test(s)) ? out : null;
}

/**
 * Singapore's HSA `Strength` ("65.0 mg&&500 mg") as `count` strengths, in the register's order.
 * Null unless there are exactly `count` and each reads as a strength.
 */
function sgStrengths(strength, count) {
  const out = String(strength ?? '').split('&&').map(strengthPart);
  return out.length === count && out.every(Boolean) ? out : null;
}

/**
 * An RxNorm branded-drug name ("hydrochlorothiazide 25 MG / triamterene 37.5 MG Oral Tablet") as
 * one strength per ingredient, in `ingredientNames` order. A component belongs to the ingredient
 * whose name it starts with (a salt word after the name is allowed); null unless every ingredient
 * claims exactly one component, no component is claimed twice, and none is left over.
 */
function rxnormStrengths(name, ingredientNames) {
  const parts = String(name ?? '').split(' / ');
  if (parts.length !== ingredientNames.length) return null;
  const at = ingredientNames.map((ing) => {
    const own = ing.toLowerCase();
    const hits = parts.flatMap((p, i) => (p.toLowerCase().startsWith(`${own} `) ? [i] : []));
    return hits.length === 1 ? hits[0] : -1;
  });
  if (at.includes(-1) || new Set(at).size !== at.length) return null;
  // What follows the ingredient's name up to the first number is the rest of that name:
  // "pseudoephedrine hydrochloride 6 MG/ML" is pseudoephedrine's 6 mg/mL.
  const out = at.map((i, k) => strengthPart(parts[i].slice(ingredientNames[k].length).replace(/^[^\d]*/, '')));
  return out.every(Boolean) ? out : null;
}

const MODIFIED_RELEASE = /\b(?:extended|sustained|prolonged|controlled|modified|delayed)[\s-]+release\b|\b(?:ER|SR|XR|CR|MR)\b|\benteric[\s-]+coated\b/i;

/** Whether a label names a modified-release form, whose strength is not the same medicine's plain one. */
function isModifiedRelease(label) {
  return MODIFIED_RELEASE.test(String(label ?? ''));
}

export { normaliseStrength, strengthPart, phStrengths, sgStrengths, rxnormStrengths, isModifiedRelease };
