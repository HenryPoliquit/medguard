import { nameMatches } from './nameMatch.js';

// Drug lookups. Single source of truth for drug data; REST routes, MCP tools,
// and the chat endpoint all call these — they never write their own SQL.
// Each function takes the pg wrapper (fastify.pg) so it stays framework-free
// and unit-testable with a mocked query().

// Search drugs by name, generic name, or brand name (brand<->generic feature).
// `q` is a case-insensitive substring; empty/absent q returns the full list.
async function searchDrugs(pg, q, limit = 50) {
  if (!q || !q.trim()) {
    const all = await pg.query(
      'SELECT drug_id, drug_name, generic_name FROM medguard.drugs ORDER BY drug_name LIMIT $1',
      [limit]
    );
    return all.rows;
  }
  const like = `%${q.trim()}%`;
  const res = await pg.query(
    // matched_brand: the brand a query hit, but only when the drug/generic name
    // didn't already match — so a brand search ("The Itch Eraser") can be shown as
    // the brand, while a generic search still shows the generic.
    //
    // An EXACT alias hit suppresses the brand entirely. Real registry data made this
    // necessary rather than theoretical: Singapore lists "AXCEL PARACETAMOL-120
    // (CHERRY)", so a search for the INN "Paracetamol" matched a trade name by
    // substring and would have shown that box to someone who typed a generic name.
    // An INN is not a trade name, and naming one that merely contains it is a false
    // statement about the medicine.
    //
    // Within each kind, an exact hit is preferred over an alphabetically-first
    // substring one: searching "Panadol" should return Panadol, not "Panadol Extra".
    //
    // Rows are ranked generic first: exact generic, exact alias, generic substring,
    // alias substring, and only then drugs reached solely through a brand. Without it
    // "statin" listed Octreotide (via the brand Sandostatin) above Simvastatin.
    `SELECT drug_id, drug_name, generic_name,
            CASE WHEN drug_name ILIKE $1 OR generic_name ILIKE $1 THEN NULL
                 WHEN EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE lower(a) = $4) THEN NULL
                 ELSE (SELECT b FROM unnest(brand_names) b WHERE b ILIKE $1
                        ORDER BY (lower(b) = $4) DESC, b LIMIT 1)
            END AS matched_brand,
            CASE WHEN drug_name ILIKE $1 OR generic_name ILIKE $1 THEN NULL
                 ELSE (SELECT a FROM unnest(alt_names) a WHERE a ILIKE $1
                        ORDER BY (lower(a) = $4) DESC, a LIMIT 1)
            END AS matched_alias
       FROM medguard.drugs
      WHERE drug_name ILIKE $1
         OR generic_name ILIKE $1
         OR EXISTS (SELECT 1 FROM unnest(brand_names) b WHERE b ILIKE $1)
         OR EXISTS (SELECT 1 FROM unnest(alt_names)  a WHERE a ILIKE $1)
      ORDER BY (lower(drug_name) = $4 OR lower(generic_name) = $4) DESC,
               EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE lower(a) = $4) DESC,
               (drug_name ILIKE $1 OR generic_name ILIKE $1) DESC,
               EXISTS (SELECT 1 FROM unnest(alt_names) a WHERE a ILIKE $1) DESC,
               (drug_name ILIKE $2) DESC,
               drug_name
      LIMIT $3`,
    [like, `${q.trim()}%`, limit, q.trim().toLowerCase()]
  );
  return res.rows;
}

// Full profile for one drug (by name, generic, or brand), including class tags.
// Returns null if not found.
async function getDrug(pg, name) {
  const res = await pg.query(
    `SELECT d.drug_id, d.drug_name, d.ddinter_id, d.generic_name, d.brand_names,
            d.class_atc, d.class_name
       FROM medguard.drugs d
      WHERE ${nameMatches('d', 'lower($1)')}
      LIMIT 1`,
    [name]
  );
  const drug = res.rows[0];
  if (!drug) return null;

  const classes = await pg.query(
    'SELECT atc_code, class_name, source FROM medguard.drug_classes WHERE drug_id = $1 ORDER BY atc_code',
    [drug.drug_id]
  );
  return { ...drug, classes: classes.rows };
}

// Public, lay-facing projection of a drug's IDENTITY only: generic (active
// ingredient), the brands it's sold as, and its drug class. Deliberately drops
// internal ids and never touches the interactions table — the general-public view
// must not expose interaction/severity data. Returns null if not found.
//
// `markets` is what makes the brand answer usable: a brand is only a fact about a
// country, and RxNorm's are American. Each entry names the country, the brands
// registered there, and the legal supply statuses recorded for it.
//
// legalStatuses is an ARRAY and is not collapsed here. One ingredient legitimately
// carries different statuses across preparations, and picking one would state something
// false about the other; how to word "it varies" is a display decision, so it belongs to
// the view, not to this layer.
//
// `formularies` names the national formularies that list the drug ("pndf"). Empty is not
// "unlisted": a formulary name that matched no drug leaves no row either.
async function getPublicDrug(pg, name) {
  const drug = await getDrug(pg, name);
  if (!drug) return null;

  const [brands, statuses, formularies] = await Promise.all([
    pg.query(
      `SELECT country_code, array_agg(brand ORDER BY brand) AS brands
         FROM medguard.drug_brands WHERE drug_id = $1 GROUP BY country_code`,
      [drug.drug_id]
    ),
    pg.query(
      `SELECT country_code, array_agg(status ORDER BY status) AS statuses
         FROM medguard.drug_legal_status WHERE drug_id = $1 GROUP BY country_code`,
      [drug.drug_id]
    ),
    pg.query(
      'SELECT source FROM medguard.drug_formulary WHERE drug_id = $1 ORDER BY source',
      [drug.drug_id]
    ),
  ]);

  const byCountry = new Map();
  for (const r of brands.rows) {
    byCountry.set(r.country_code, { country: r.country_code, brands: r.brands, legalStatuses: [] });
  }
  for (const r of statuses.rows) {
    const entry = byCountry.get(r.country_code)
      || { country: r.country_code, brands: [], legalStatuses: [] };
    entry.legalStatuses = r.statuses;
    byCountry.set(r.country_code, entry);
  }

  return {
    drugName: drug.drug_name,
    genericName: drug.generic_name,
    // Kept: the pooled, all-countries list the existing view already renders.
    brandNames: drug.brand_names || [],
    className: drug.class_name,
    classAtc: drug.class_atc,
    markets: [...byCountry.values()].sort((a, b) => a.country.localeCompare(b.country)),
    formularies: formularies.rows.map((r) => r.source),
  };
}

// Pull drug names out of free-typed prescription text.
//
// Deterministic: the text is split into word runs and every 1-to-3 word window is
// matched exactly against the same four name columns the rest of the system resolves
// on. No model is involved, which means this cannot invent a drug that is not in the
// reference data, needs no credential, and is testable. "Amoxil 500mg TID" matches
// because Amoxil is a brand name on file, not because anything guessed.
//
// What it deliberately does NOT do is report what it failed to understand. Every
// unmatched word in a prescription is not a missed drug, and listing dosages and
// abbreviations as "unresolved" would drown the real signal from the interaction check.
// The pharmacist confirms the extracted list before it is checked, which is why the
// route describes this as a convenience rather than a reading of the prescription.
const MAX_NGRAM = 3;

async function parsePrescription(pg, text) {
  if (!text || !text.trim()) return [];

  // Runs of letters, digits and internal hyphens. Splitting on everything else keeps
  // dosages and punctuation from joining two drug names into one phrase.
  const tokens = String(text)
    .toLowerCase()
    .split(/[^\p{L}\p{N}-]+/u)
    .filter(Boolean);

  const candidates = new Map(); // ngram -> { start, end }
  for (let i = 0; i < tokens.length; i++) {
    for (let n = 1; n <= MAX_NGRAM && i + n <= tokens.length; n++) {
      const gram = tokens.slice(i, i + n).join(' ');
      if (gram.length < 3) continue; // "of", "b d" and the like can only be noise
      if (!candidates.has(gram)) candidates.set(gram, { start: i, end: i + n });
    }
  }
  if (!candidates.size) return [];

  const res = await pg.query(
    `SELECT DISTINCT d.drug_id, d.drug_name, g.gram
       FROM unnest($1::text[]) AS g(gram)
       JOIN medguard.drugs d ON ${nameMatches('d', 'g.gram')}`,
    [[...candidates.keys()]]
  );

  // Longest match wins, and a matched span is consumed. Without this, "acetylsalicylic
  // acid" would also return the shorter "salicylic acid" sitting inside it.
  const matches = res.rows
    .map((r) => ({ ...r, ...candidates.get(r.gram) }))
    .sort((a, b) => (b.end - b.start) - (a.end - a.start) || a.start - b.start);

  const taken = new Set();
  const out = [];
  const seenDrugs = new Set();
  for (const m of matches) {
    let overlaps = false;
    for (let i = m.start; i < m.end; i++) if (taken.has(i)) overlaps = true;
    if (overlaps || seenDrugs.has(m.drug_id)) continue;
    for (let i = m.start; i < m.end; i++) taken.add(i);
    seenDrugs.add(m.drug_id);
    out.push({ drug_name: m.drug_name, matched_text: m.gram, position: m.start });
  }
  return out.sort((a, b) => a.position - b.position).map(({ drug_name, matched_text }) => ({
    drug_name, matched_text,
  }));
}

export { searchDrugs, getDrug, getPublicDrug, parsePrescription };