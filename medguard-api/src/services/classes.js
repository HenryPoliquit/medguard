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

// Therapeutic duplication: two or more drugs in one regimen that share an ATC class.
// Prescribing two members of the same class is a recognised source of avoidable harm
// (additive effect, or the same drug reached twice under different names), and it is a
// finding the interaction table cannot express, because DDInter records pairs that
// interact rather than pairs that overlap.
//
// This is still a lookup, not a judgement. The classification comes from RxClass, the
// grouping is a GROUP BY, and nothing here rates how serious a given duplication is.
// A shared class is reported as a fact for the pharmacist to weigh; several are
// entirely legitimate in practice, which is why it is never presented as a severity.
//
// Takes resolved drug ids rather than names, so the caller's single resolve pass is
// reused and this cannot disagree with it about which drugs were found.
async function findDuplications(pg, drugIds) {
  if (!Array.isArray(drugIds) || drugIds.length < 2) return [];
  const res = await pg.query(
    `SELECT dc.atc_code, dc.class_name,
            array_agg(d.drug_name ORDER BY d.drug_name) AS drugs
       FROM medguard.drug_classes dc
       JOIN medguard.drugs d ON d.drug_id = dc.drug_id
      WHERE dc.drug_id = ANY($1)
        AND dc.atc_code IS NOT NULL
        -- ATC groups that describe a ROUTE rather than a therapeutic role. Ibuprofen and
        -- naproxen share three classes; only M01AE (propionic acid derivatives) is the
        -- duplication a pharmacist cares about, while M02AA (topical) and G02CC (vaginal)
        -- are artefacts of both drugs having formulations for those routes. Reporting all
        -- three would bury the real finding in two that are not findings.
        AND dc.atc_code !~ '^(D|S|M02|G02C|R02|A01)'
      GROUP BY dc.atc_code, dc.class_name
     HAVING count(DISTINCT dc.drug_id) > 1
      ORDER BY dc.atc_code`,
    [drugIds]
  );
  return res.rows;
}

export { getClass, findDuplications };