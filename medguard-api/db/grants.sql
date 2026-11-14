-- Least privilege for the API's own login, medguard_app.
--
-- The API reads the reference tables and writes only the account tables, and from here on
-- the database enforces it: "the API never writes drug or interaction data" stops being a
-- convention that code review has to remember. A request that somehow ran unintended SQL
-- could not alter a severity, add an allowlisted pharmacist domain, or touch any other
-- database on the server.
--
-- The role is created once per environment, with a password that never enters this repo:
--   local:     psql -U postgres -c "CREATE ROLE medguard_app LOGIN PASSWORD '...'"
--   Cloud SQL: gcloud sql users create medguard_app --instance=medguard-db --password=...
-- then DB_USER/DB_PASSWORD point at it, and DB_ADMIN_USER/DB_ADMIN_PASSWORD at the login
-- that owns the schema (scripts and test fixtures use that one).
--
-- Idempotent. Applied by db:schema, db:setup and db:rebuild. Every table needs a line
-- below: test/integration-accounts.test.js fails when the API login cannot read one.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medguard_app') THEN
    RAISE EXCEPTION 'Role medguard_app does not exist. Create it first (see db/grants.sql).';
  END IF;
END $$;

GRANT USAGE ON SCHEMA medguard TO medguard_app;

-- Reference data, imported from DDInter, RxNorm, HSA and the PNDF: read only.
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

-- The work-email domains: the administrator manages them from /admin/domains since 2026-11-06
-- (docs/audit/2026-11-06-email-domains-spec.md), so the API's login writes them. Until then it
-- could only read them, so no fault in the API could list a domain. The wall is now the table's own
-- CHECKs (db/schema.sql): no public mail provider and nothing that is not a domain, whatever the API
-- asks, and only a published domain grants anything.
REVOKE ALL ON medguard.pharmacist_domains FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.pharmacist_domains TO medguard_app;

-- Account data: exactly what the account routes do (provision, shelf, application,
-- chat quota, delete-my-account).
REVOKE ALL ON medguard.app_users, medguard.patients, medguard.pharmacists,
              medguard.patient_medications, medguard.chat_usage
  FROM medguard_app;
-- The administrator's decisions block domain approval by email fingerprint; written only by
-- the admin routes (authenticateAdmin) and read by the role rule. UPDATE only so a repeated
-- block records its latest decider and date; the login can already add and delete one.
REVOKE ALL ON medguard.domain_blocks FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.domain_blocks TO medguard_app;
-- The administrator's box photos, written only by the admin routes (authenticateAdmin).
REVOKE ALL ON medguard.product_photos FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.product_photos TO medguard_app;
-- Box photos sent for review: written by the sending route and the administrator's review, and
-- deleted with the account. Its BIGSERIAL draws on a sequence, which an IDENTITY column does not need.
REVOKE ALL ON medguard.photo_submissions FROM medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON medguard.photo_submissions TO medguard_app;
GRANT USAGE ON SEQUENCE medguard.photo_submissions_submission_id_seq TO medguard_app;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON medguard.app_users, medguard.patients, medguard.pharmacists,
     medguard.patient_medications, medguard.chat_usage
  TO medguard_app;
