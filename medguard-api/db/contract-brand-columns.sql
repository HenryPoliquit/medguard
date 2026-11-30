-- Drops the retired brand store (drug_brands, drugs.brand_names); not in schema.sql, which has no
-- DROP.
-- Refuses until US and SG products exist. Run once: npm run db:contract-brands

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM medguard.products WHERE country_code = 'US')
     OR NOT EXISTS (SELECT 1 FROM medguard.products WHERE country_code = 'SG') THEN
    RAISE EXCEPTION 'No US or no SG products yet: run npm run db:rebuild before retiring the old brand columns.';
  END IF;
END $$;

DROP TABLE IF EXISTS medguard.drug_brands;
ALTER TABLE medguard.drugs DROP COLUMN IF EXISTS brand_names;
