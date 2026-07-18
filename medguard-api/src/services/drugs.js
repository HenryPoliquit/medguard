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
    `SELECT drug_id, drug_name, generic_name,
            CASE WHEN drug_name ILIKE $1 OR generic_name ILIKE $1 THEN NULL
                 ELSE (SELECT b FROM unnest(brand_names) b WHERE b ILIKE $1 ORDER BY b LIMIT 1)
            END AS matched_brand
       FROM medguard.drugs
      WHERE drug_name ILIKE $1
         OR generic_name ILIKE $1
         OR EXISTS (SELECT 1 FROM unnest(brand_names) b WHERE b ILIKE $1)
      ORDER BY (drug_name ILIKE $2) DESC, drug_name
      LIMIT $3`,
    [like, `${q.trim()}%`, limit]
  );
  return res.rows;
}

// Full profile for one drug (by name, generic, or brand), including class tags.
// Returns null if not found.
async function getDrug(pg, name) {
  const res = await pg.query(
    `SELECT drug_id, drug_name, ddinter_id, generic_name, brand_names, class_atc, class_name
       FROM medguard.drugs
      WHERE lower(drug_name) = lower($1)
         OR lower(generic_name) = lower($1)
         OR EXISTS (SELECT 1 FROM unnest(brand_names) b WHERE lower(b) = lower($1))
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
async function getPublicDrug(pg, name) {
  const drug = await getDrug(pg, name);
  if (!drug) return null;
  return {
    drugName: drug.drug_name,
    genericName: drug.generic_name,
    brandNames: drug.brand_names || [],
    className: drug.class_name,
    classAtc: drug.class_atc,
  };
}

module.exports = { searchDrugs, getDrug, getPublicDrug };
