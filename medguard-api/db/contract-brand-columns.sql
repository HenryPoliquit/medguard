-- ============================================================
-- Retire the old brand pair: medguard.drug_brands and medguard.drugs.brand_names.
-- Products (medguard.products, medguard.product_ingredients) are the only brand store
-- now (docs/audit/2026-10-21-combination-products-spec.md).
--
-- The contract half of an expand/contract change, so it is NOT in db/schema.sql, which
-- has no DROP. Run it once per environment, after the API that reads products is
-- deployed: the API before it still reads these two. It refuses to run until US and SG
-- products both exist, so it can never drop the old store before the new one is filled.
--
-- Run: npm run db:contract-brands   (psql with ON_ERROR_STOP, so a refusal drops nothing)
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM medguard.products WHERE country_code = 'US')
     OR NOT EXISTS (SELECT 1 FROM medguard.products WHERE country_code = 'SG') THEN
    RAISE EXCEPTION 'No US or no SG products yet: run npm run db:rebuild before retiring the old brand columns.';
  END IF;
END $$;

DROP TABLE IF EXISTS medguard.drug_brands;
ALTER TABLE medguard.drugs DROP COLUMN IF EXISTS brand_names;
