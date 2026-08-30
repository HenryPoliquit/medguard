// The two statements that keep the brand columns agreeing with each other.
//
// drug_brands is the SOURCE OF TRUTH: one row per (drug, brand, country).
// drugs.brand_names is a DERIVED resolution cache: every brand, all countries pooled,
// so src/services/nameMatch.js can resolve a name without a join — and so a pharmacist
// can look up a box brought in from another country.
//
// That is the same arrangement as drug_classes / drugs.class_atc, and it carries the
// same rule: nothing may read brand_names to claim WHICH country a brand belongs to.
// test/integration.test.js asserts both directions.
//
// Kept here rather than inline so the importers cannot drift apart. Every brand importer
// writes drug_brands, then runs REBUILD_BRAND_NAMES.

// Record brands that are in drugs.brand_names but not yet in drug_brands, as US.
//
// db:enrich writes RxNorm brands straight into the array, and RxNorm is the US National
// Library of Medicine's vocabulary, so anything arriving that way is a US trade name.
//
// The NOT EXISTS clause is the whole safety of this statement, and it is not an
// optimisation. brand_names is REBUILT from drug_brands, so after any country import it
// also contains that country's brands. Without the clause this would relabel every
// Singaporean brand as American on its next run — which is exactly what it did to the
// deployed database, twice, because ON CONFLICT DO NOTHING does not fire when the
// country differs. Only genuinely unrecorded brands are assumed American.
const SEED_US_BRANDS = `
INSERT INTO medguard.drug_brands (drug_id, brand, country_code, source)
SELECT d.drug_id, btrim(b), 'US', 'rxnorm'
  FROM medguard.drugs d, unnest(d.brand_names) AS b
 WHERE NULLIF(btrim(b), '') IS NOT NULL
   AND NOT EXISTS (
     SELECT 1 FROM medguard.drug_brands db
      WHERE db.drug_id = d.drug_id AND lower(db.brand) = lower(btrim(b)))
ON CONFLICT DO NOTHING;`;

// Rebuild the pooled resolution column from the source of truth. Distinct on lower()
// so "Panadol" and "PANADOL" do not both land in the array, keeping the first spelling
// seen — the array is for matching, which is case-insensitive anyway.
// REFUSE to rebuild when it would destroy data.
//
// This guard exists because the failure already happened. db:enrich writes brands
// straight into drugs.brand_names, so between an enrichment and the next db:brands there
// are brands in the array that drug_brands has never seen. Rebuilding in that window
// replaces the array with a strict subset of itself — silently deleting the RxNorm brands
// — and a following SEED_US_BRANDS then relabels whatever survived as American. On the
// deployed database that turned 4,893 US brands into 2,223 Singaporean ones wearing a US
// label, and nothing failed while it did so.
//
// Fail loudly instead. The rule is: every brand in the array must already be recorded in
// drug_brands before the array may be rebuilt from it.
const GUARD_NO_ORPHANS = `
DO $guard$
DECLARE orphans int;
BEGIN
  SELECT count(*) INTO orphans FROM (
    SELECT d.drug_id, btrim(b) AS brand
      FROM medguard.drugs d, unnest(d.brand_names) AS b
     WHERE NULLIF(btrim(b), '') IS NOT NULL) v
   WHERE NOT EXISTS (SELECT 1 FROM medguard.drug_brands db
                      WHERE db.drug_id = v.drug_id AND lower(db.brand) = lower(v.brand));
  IF orphans > 0 THEN
    RAISE EXCEPTION USING MESSAGE =
      'Refusing to rebuild drugs.brand_names: ' || orphans || ' brand(s) are in that column '
      || 'but not in drug_brands, and rebuilding would delete them. If they came from '
      || 'db:enrich, run "npm run db:brands" to record them against a country. If they are '
      || 'stale — a country was just deleted and re-imported — run '
      || '"npm run db:brands -- --prune" to discard them.';
  END IF;
END $guard$;`;

// drug_brands.brand is VARCHAR and drugs.brand_names is TEXT[], so array_agg must be
// cast explicitly — Postgres has no varchar[] = text[] operator and the UPDATE fails
// outright rather than coercing.
const REBUILD_ONLY = `
UPDATE medguard.drugs d
   SET brand_names = COALESCE(v.brands, '{}'::text[])
  FROM (
    SELECT dr.drug_id,
           (SELECT array_agg(b.brand::text ORDER BY b.brand)
              FROM (SELECT DISTINCT ON (lower(brand)) brand
                      FROM medguard.drug_brands
                     WHERE drug_id = dr.drug_id
                     ORDER BY lower(brand), brand) b) AS brands
      FROM medguard.drugs dr
  ) v
 WHERE v.drug_id = d.drug_id
   AND COALESCE(d.brand_names, '{}'::text[])
       IS DISTINCT FROM COALESCE(v.brands, '{}'::text[]);`;

// Guarded rebuild — the default, and what every importer uses.
const REBUILD_BRAND_NAMES = `${GUARD_NO_ORPHANS}${REBUILD_ONLY}`;

export { SEED_US_BRANDS, REBUILD_BRAND_NAMES, REBUILD_ONLY };
