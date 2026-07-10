// Drug-class lookups (ATC). Powers the drug-class categorical feature.
// Single source of truth; REST/MCP call these.

// Drugs tagged with a given ATC code (exact) or ATC prefix (e.g. 'C10' for lipid
// agents). Returns the class name plus the member drugs.
async function getClass(pg, atc) {
  const res = await pg.query(
    `SELECT dc.atc_code, dc.class_name, d.drug_id, d.drug_name, d.generic_name
       FROM medguard.drug_classes dc
       JOIN medguard.drugs d ON d.drug_id = dc.drug_id
      WHERE dc.atc_code = $1 OR dc.atc_code LIKE $1 || '%'
      ORDER BY dc.atc_code, d.drug_name`,
    [atc]
  );
  if (res.rows.length === 0) return null;
  return {
    atc_code: atc,
    class_name: res.rows[0].class_name,
    drugs: res.rows.map((r) => ({
      drug_id: r.drug_id,
      drug_name: r.drug_name,
      generic_name: r.generic_name,
      atc_code: r.atc_code,
    })),
  };
}

module.exports = { getClass };
