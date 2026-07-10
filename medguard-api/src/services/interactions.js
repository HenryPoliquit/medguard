// Interaction lookups. Single source of truth; REST/MCP/chat all call these.
// Severity was derived once at import time via severityFromLevel() and stored on
// each row (see db/import-ddinter.js). DDInter only lists interactions, so a pair
// with no row means "no known interaction" = compatible — callers treat an empty
// result that way.

const INTERACTION_COLS = `
  d1.drug_name AS drug_1,
  d2.drug_name AS drug_2,
  d1.class_atc AS class_atc_1,
  d1.class_name AS class_name_1,
  d2.class_atc AS class_atc_2,
  d2.class_name AS class_name_2,
  i.severity,
  i.level,
  i.mechanism
`;

// Resolve input names to canonical drug_ids, matching name / generic / brand,
// case-insensitively — so brand names ("Ziagen") and casing variants resolve.
async function resolveDrugIds(pg, names) {
  const lowered = names.map((n) => String(n).toLowerCase());
  const res = await pg.query(
    `SELECT drug_id FROM medguard.drugs
      WHERE lower(drug_name) = ANY($1)
         OR lower(generic_name) = ANY($1)
         OR EXISTS (SELECT 1 FROM unnest(brand_names) b WHERE lower(b) = ANY($1))`,
    [lowered]
  );
  return res.rows.map((r) => r.drug_id);
}

// Every known interaction among the supplied drug names (candidate + regimen).
// Names are resolved to canonical drugs first, so brand/generic/case all work;
// returned drug_1/drug_2 are the canonical names.
async function checkInteractions(pg, drugNames) {
  if (!Array.isArray(drugNames) || drugNames.length < 1) return [];
  const ids = await resolveDrugIds(pg, drugNames);
  if (ids.length < 2) return [];
  const res = await pg.query(
    `SELECT ${INTERACTION_COLS}
       FROM medguard.interactions i
       JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE i.drug_id_1 = ANY($1) AND i.drug_id_2 = ANY($1)
      ORDER BY d1.drug_name, d2.drug_name`,
    [ids]
  );
  return res.rows;
}

// The single interaction between exactly two drugs, or null (= compatible).
// Matches each side on drug_name or generic_name so brand/generic inputs resolve.
async function checkPair(pg, drugA, drugB) {
  const res = await pg.query(
    `SELECT ${INTERACTION_COLS}
       FROM medguard.interactions i
       JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE (
              (lower(d1.drug_name) = lower($1) OR lower(d1.generic_name) = lower($1))
          AND (lower(d2.drug_name) = lower($2) OR lower(d2.generic_name) = lower($2))
            )
         OR (
              (lower(d1.drug_name) = lower($2) OR lower(d1.generic_name) = lower($2))
          AND (lower(d2.drug_name) = lower($1) OR lower(d2.generic_name) = lower($1))
            )
      LIMIT 1`,
    [drugA, drugB]
  );
  return res.rows[0] || null;
}

// All interactions involving a drug, optionally filtered by severity level.
async function listForDrug(pg, name, severity) {
  const params = [name];
  let filter = '';
  if (severity) {
    params.push(severity);
    filter = ' AND i.severity = $2';
  }
  const res = await pg.query(
    `SELECT ${INTERACTION_COLS}
       FROM medguard.interactions i
       JOIN medguard.drugs d1 ON i.drug_id_1 = d1.drug_id
       JOIN medguard.drugs d2 ON i.drug_id_2 = d2.drug_id
      WHERE (lower(d1.drug_name) = lower($1) OR lower(d2.drug_name) = lower($1))${filter}
      ORDER BY i.severity, d1.drug_name, d2.drug_name`,
    params
  );
  return res.rows;
}

module.exports = { checkInteractions, checkPair, listForDrug };
