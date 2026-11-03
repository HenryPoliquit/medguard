// Drug-class lookups (ATC). Powers the drug-class categorical feature.
// Single source of truth; REST/MCP call these.

// Drugs tagged with a given ATC code (exact) or ATC prefix (e.g. 'C10' for lipid
// agents). Returns the class name plus the member drugs.
// One page of the drugs tagged with an ATC code or prefix, with how many in all. `country` keeps
// those with a live product there, alone or in a combination, as the Medicines list counts them.
// Null only when the class is not on file: a class with nothing in a country is a total of 0.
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

// ATC groups that name a route, not a therapeutic role (see findDuplications). Also left out of
// the public profile's classes, so Compare never calls two medicines one class for a cream each,
// and never the class a drug is shown under when it has another (db/class-columns.js). C05A,
// C05BA and R01A are the groups WHO names "for topical use" outside those letters: without them
// dexamethasone was shown as a haemorrhoid preparation (C05AA) and diltiazem as a muscle relaxant.
const ROUTE_ATC = '^(D|S|M02|G02C|R02|A01|C05A|C05BA|R01A)';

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
        AND dc.atc_code !~ '${ROUTE_ATC}'
      GROUP BY dc.atc_code, dc.class_name
     HAVING count(DISTINCT dc.drug_id) > 1
      ORDER BY dc.atc_code`,
    [drugIds]
  );
  return res.rows;
}

// ATC first-level categories DDInter publishes no bulk download for. Drugs from these
// appear in the data only as the PARTNER in a pair whose other drug sits in a published
// category, so a pair with both drugs inside them is absent no matter what the clinical
// evidence says.
//
// SIX, not four, and the difference was found the same way the missing source files were:
// by counting the source rather than by reading the documentation. DDInter ships eight
// files (A B D H L P R V) while the ATC top level has fourteen letters, so the complement
// is C, G, J, M, N and S — cardiovascular, genito-urinary and sex hormones, systemic
// anti-infective, musculoskeletal, nervous system, and sensory organs. Earlier notes said
// four, having listed the categories that came to mind rather than subtracting the file
// names from the ATC index. Ciprofloxacin is what exposed it: its classes are J01MA plus
// three S codes, so under the four-letter list it looked published and its pair with
// tizanidine, which is contraindicated, went unflagged.
const UNPUBLISHED_ATC = ['C', 'G', 'J', 'M', 'N', 'S'];

// Drugs whose EVERY recorded ATC class falls in an unpublished category, AND for which
// DDInter's website did not answer (drugs.interactions_complete). Since 2026-10-24 MedGuard
// holds the website's interactions beside the files, so a drug it answered for is published
// whatever its categories, and the six-letter rule applies only to the drugs it could not
// cover.
//
// `bool_and` is the whole point: one class outside those six means the drug does appear
// in a published file, so an absent pair involving it is a real finding. Only a drug with
// no published foothold at all makes an absence uninformative. A drug with no ATC class on
// file is excluded by the join rather than assumed either way, because an unclassified
// drug is a gap in the enrichment, not evidence about DDInter's coverage.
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