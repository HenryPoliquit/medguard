// HSA's register is 88% ALL CAPS, RxNorm title case. initcap() would break acronyms (YSP, SR), so
// this keeps short all-caps tokens.

const SHORT_WORDS = new Set([
  'for', 'and', 'the', 'with', 'plus', 'new', 'of', 'in', 'on', 'no', 'one', 'two',
]);

const ACRONYM_MAX = 3;

function titleCaseToken(token) {
  if (/[a-z]/.test(token)) return token;
  if (!/[A-Z]/.test(token)) return token;

  const letters = token.replace(/[^A-Za-z]/g, '');
  if (letters.length <= ACRONYM_MAX && !SHORT_WORDS.has(letters.toLowerCase())) {
    return token;
  }
  // First letter, not first character: "(CHERRY)" must not become "(cherry)".
  return token
    .split('-')
    .map((part) => {
      const l = part.replace(/[^A-Za-z]/g, '');
      if (!l) return part;
      if (l.length <= ACRONYM_MAX && !SHORT_WORDS.has(l.toLowerCase())) return part;
      const i = part.search(/[A-Za-z]/);
      return part.slice(0, i) + part.charAt(i).toUpperCase() + part.slice(i + 1).toLowerCase();
    })
    .join('-');
}

/**
 * A brand name in the project's house style.
 *
 * ponytail: a length heuristic, so a genuine four-letter acronym gets title-cased and a
 * three-letter word keeps shouting unless it is in SHORT_WORDS. Both are cosmetic and
 * neither changes what the medicine is. Upgrade path if it ever matters: the registry's
 * licence-holder column often spells the brand properly in running text.
 */
function titleCaseBrand(brand) {
  const s = String(brand || '').trim();
  if (!s) return s;
  return s.split(' ').map(titleCaseToken).join(' ');
}

export { titleCaseBrand };
