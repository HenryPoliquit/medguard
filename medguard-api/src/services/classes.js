
// Null only when the class is not on file; a class with nothing in a country totals 0.
async function getClass(pg, atc, { country = null, limit = 50, offset = 0 } = {}) {
  const res = await pg.query(
    `SELECT dc.atc_code, dc.class_name, d.drug_id, d.drug_name, d.generic_name,
            ($2::text IS NULL OR EXISTS (
              SELECT 1 FROM medguard.product_ingredients pi JOIN medguard.products p USING (product_id)
               WHERE pi.drug_id = d.drug_id AND p.country_code::text = $2 AND p.retired_at IS NULL)) AS on_file
       FROM medguard.drug_classes dc
       JOIN medguard.drugs d ON d.drug_id = dc.drug_id
      WHERE dc.atc_code = $1 OR dc.atc_code LIKE $1 || '%'
      ORDER BY dc.atc_code, d.drug_name`,
    [atc, country]
  );
  if (res.rows.length === 0) return null;
  const rows = res.rows.filter((r) => r.on_file);
  return {
    atc_code: atc,
    total: rows.length,
    drugs: rows.slice(offset, offset + limit).map((r) => ({
      drug_id: r.drug_id,
      drug_name: r.drug_name,
      generic_name: r.generic_name,
      atc_code: r.atc_code,
      class_name: r.class_name,
    })),
  };
}

// ATC groups that name a route, not a therapeutic role, so two creams are never "one class".
const ROUTE_ATC = '^(D|S|M02|G02C|R02|A01|C05A|C05BA|R01A)';

// Drugs sharing an ATC class: a fact for the pharmacist, never a severity. Takes resolved ids so it
// agrees with the resolve pass.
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
        AND dc.atc_code !~ '${ROUTE_ATC}'
      GROUP BY dc.atc_code, dc.class_name
     HAVING count(DISTINCT dc.drug_id) > 1
      ORDER BY dc.atc_code`,
    [drugIds]
  );
  return res.rows;
}

// ATC first levels with no DDInter bulk file: C, G, J, M, N and S (8 files ship, ATC has 14
// letters).
const UNPUBLISHED_ATC = ['C', 'G', 'J', 'M', 'N', 'S'];

// Drugs whose every class is unpublished and whose website data did not answer: only for them is an
// absent pair uninformative.
async function findUnpublishedCategoryDrugs(pg, drugIds) {
  if (!Array.isArray(drugIds) || drugIds.length < 2) return [];
  const res = await pg.query(
    `SELECT d.drug_id, d.drug_name
       FROM medguard.drugs d
       JOIN medguard.drug_classes dc ON dc.drug_id = d.drug_id
      WHERE d.drug_id = ANY($1) AND dc.atc_code IS NOT NULL AND NOT d.interactions_complete
      GROUP BY d.drug_id, d.drug_name
     HAVING bool_and(left(dc.atc_code, 1) = ANY($2))
      ORDER BY d.drug_name`,
    [drugIds, UNPUBLISHED_ATC]
  );
  return res.rows;
}

export { getClass, findDuplications, findUnpublishedCategoryDrugs, UNPUBLISHED_ATC, ROUTE_ATC };