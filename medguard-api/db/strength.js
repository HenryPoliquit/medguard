// Never changes a number or a unit's value (no 1 g to 1000 mg); paired only when the counts agree.
// Never guessed.

const UNITS = new Map([
  ['mg', 'mg'], ['mcg', 'mcg'], ['g', 'g'], ['kg', 'kg'], ['ml', 'mL'], ['l', 'L'], ['iu', 'IU'],
  ['unt', 'units'], ['units', 'units'], ['mmol', 'mmol'], ['meq', 'mEq'],
]);

const UNIT_WORDS = [...UNITS.keys()].join('|');
const TOKEN = String.raw`(?:\d+(?:\.\d+)?|%|/|\bper\b|\bw/[vw]\b|(?:${UNIT_WORDS})\b)`;
const LEADING = new RegExp(String.raw`^\s*(?=\d)${TOKEN}(?:\s*${TOKEN})*`, 'i');

// A zero amount ("0 mg") is a register typo, not a dose.
const STRENGTH = /^(?!0*(?:\.0*)?(?:%| ))\d+(?:\.\d+)?(?:%| [A-Za-z]+)(?:\/(?:\d+(?:\.\d+)? )?[A-Za-z]+)?(?: w\/[vw])?$/;

const BRACKETED = /\([^)]*\)|\[[^\]]*\]/g;

function normaliseStrength(text) {
  const s = String(text ?? '').replace(BRACKETED, ' ')
    .replace(/\s*\bper\s+/gi, '/').replace(/\s*\/\s*/g, '/').replace(/\s+/g, ' ').trim();
  if (!/\d/.test(s)) return null;
  return s.replace(/(\d)\s*%/g, '$1%').replace(/%\s*(?=w\/[vw]\b)/gi, '% ').replace(/(\d)\s*(?=[a-z])/gi, '$1 ')
    .replace(/[a-z]+/gi, (w) => UNITS.get(w.toLowerCase()) ?? w)
    .replace(/\bw\/[vw]\b/gi, (m) => m.toLowerCase());
}

// A run that ends on "/" or "per" is cut off before its denominator: null.
function leading(label) {
  const lead = String(label ?? '').replace(BRACKETED, ' ').match(LEADING)?.[0];
  return lead && !/(?:\/|\bper)\s*$/i.test(lead) ? normaliseStrength(lead) : null;
}

function strengthPart(label) {
  const s = leading(label);
  return s && STRENGTH.test(s) ? s : null;
}

function phStrengths(form, count) {
  const lead = leading(form);
  if (!lead) return null;
  const basis = lead.match(/ (w\/[vw])$/)?.[1];
  const parts = (basis ? lead.slice(0, -basis.length - 1) : lead).split('/');
  const denominator = parts.length > 1 && /^(?:[A-Za-z]+|\d+(?:\.\d+)? m?L)$/.test(parts.at(-1)) ? parts.pop() : null;
  if (parts.length !== count) return null;
  const out = parts.map((a) => [a, denominator].filter(Boolean).join('/') + (basis ? ` ${basis}` : ''));
  return out.every((s) => STRENGTH.test(s)) ? out : null;
}

function sgStrengths(strength, count) {
  const out = String(strength ?? '').split('&&').map(strengthPart);
  return out.length === count && out.every(Boolean) ? out : null;
}

function rxnormStrengths(name, ingredientNames) {
  const parts = String(name ?? '').split(' / ');
  if (parts.length !== ingredientNames.length) return null;
  const at = ingredientNames.map((ing) => {
    const own = ing.toLowerCase();
    const hits = parts.flatMap((p, i) => (p.toLowerCase().startsWith(`${own} `) ? [i] : []));
    return hits.length === 1 ? hits[0] : -1;
  });
  if (at.includes(-1) || new Set(at).size !== at.length) return null;
  const out = at.map((i, k) => strengthPart(parts[i].slice(ingredientNames[k].length).replace(/^[^\d]*/, '')));
  return out.every(Boolean) ? out : null;
}

export { normaliseStrength, strengthPart, phStrengths, sgStrengths, rxnormStrengths };
