-- The API login reads reference data and writes only account tables. The role is created once per
-- environment, password outside the repo.
-- Every table needs a line below: test/integration-accounts.test.js fails otherwise.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medguard_app') THEN
    RAISE EXCEPTION 'Role medguard_app does not exist. Create it first (see db/grants.sql).';
  END IF;
END $$;

GRANT USAGE ON SCHEMA medguard TO medguard_app;

REVOKE ALL ON medguard.drugs, medguard.interactions, medguard.drug_classes,
              medguard.drug_legal_status, medguard.drug_formulary,
              medguard.products, medguard.product_ingredients, medguard.formulary_combinations,
              medguard.formulary_editions, medguard.formulary_names,
              medguard.formulary_changes, medguard.formulary_additions,
              medguard.combination_names,
              medguard.product_presentations, medguard.product_registrations, medguard.held_back_products,
              medguard.us_labels, medguard.product_labels
  FROM medguard_app;
GRANT SELECT ON medguard.drugs, medguard.interactions, medguard.drug_classes,
                medguard.drug_legal_status, medguard.drug_formulary,
                medguard.products, medguard.product_ingredients, medguard.formulary_combinations,
                medguard.formulary_editions, medguard.formulary_names,
                medguard.formulary_changes, medguard.formulary_additions,
                medguard.combination_names,
                medguard.product_presentations, medguard.product_registrations, medguard.held_back_products,
                medguard.us_labels, medguard.product_labels
  TO medguard_app;

-- Written from /admin/domains; the wall is the table's own CHECKs.
REVOKE ALL ON medguard.pharmacist_domains FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.pharmacist_domains TO medguard_app;

REVOKE ALL ON medguard.app_users, medguard.patients, medguard.pharmacists,
              medguard.patient_medications, medguard.chat_usage
  FROM medguard_app;
-- UPDATE so a repeated block records its latest decider.
REVOKE ALL ON medguard.domain_blocks FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.domain_blocks TO medguard_app;
REVOKE ALL ON medguard.product_photos FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.product_photos TO medguard_app;
-- BIGSERIAL needs its sequence.
REVOKE ALL ON medguard.photo_submissions FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.photo_submissions TO medguard_app;
GRANT USAGE ON SEQUENCE medguard.photo_submissions_submission_id_seq TO medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON medguard.app_users, medguard.patients, medguard.pharmacists,
     medguard.patient_medications, medguard.chat_usage
  TO medguard_app;
