// Consistent casing for brand names.
//
// The two sources disagree about it, systematically. RxNorm gives title case
// ("Panadol Extra"); Singapore's HSA register is 88% ALL CAPS ("BIOGESIC", "DORMICUM"),
// because that is how the registry was typed, not how the trademark is written. Rendering
// both side by side on one page looks like a bug, and it is one.
//
// Postgres `initcap()` is not enough: it lowercases everything after the first letter of
// each word, which turns "YSP IBUPROFEN" into "Ysp Ibuprofen" and "VOLTAREN SR 75" into
// "Voltaren Sr 75". Real product names carry short acronyms — the manufacturer's initials,
// a release code (SR, IR, FC, DS), a strength suffix — and destroying those is worse than
// leaving the caps alone.
//
// Applied at IMPORT, so every consumer sees one convention: the REST API, the MCP tools,
// the agent, and the SPA. `brandFrom()` already rewrites the registry's product name
// heavily (strength, dosage form and route are all stripped), so the stored string is
// a cleaned value rather than a verbatim source field, and casing belongs with the rest
// of that cleaning.

// Short all-caps tokens that ARE words rather than acronyms, so they read badly left
// shouting: "ILIADIN FOR NOSE" should not become "Iliadin FOR Nose".
const SHORT_WORDS = new Set([
  'for', 'and', 'the', 'with', 'plus', 'new', 'of', 'in', 'on', 'no', 'one', 'two',
]);

// Below this length an all-caps token is assumed to be an acronym and left alone.
// Chosen from the data: YSP, SR, IR, FC, DS, PM, HK are all real; the shortest genuine
// words that appear are covered by SHORT_WORDS above.
const ACRONYM_MAX = 3;

function titleCaseToken(token) {
  // Already carries a lowercase letter: somebody wrote it deliberately
  // ("Panadol ActiFast", "mg/sachet"). Leave it exactly as it is.
  if (/[a-z]/.test(token)) return token;
  // No letters at all — a strength, a code, a separator.
  if (!/[A-Z]/.test(token)) return token;

  const letters = token.replace(/[^A-Za-z]/g, '');
  if (letters.length <= ACRONYM_MAX && !SHORT_WORDS.has(letters.toLowerCase())) {
    return token;
  }
  // Capitalise the first LETTER, lowercase the rest, per hyphen-separated part so
  // "S-OROPRAM" becomes "S-Oropram" rather than "S-oropram".
  //
  // First letter, not first character: a token can open with a bracket or a symbol, and
  // capitalising position 0 blindly turned "(CHERRY)" into "(cherry)".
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
