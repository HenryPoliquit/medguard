-- A read-only fingerprint of the database: one md5 per reference table, keyed by names rather
-- than ids (ids differ between servers), and the row count of each account table. Two
-- databases built from the same committed inputs print the same `ref` lines; the `acct`
-- lines say the accounts were left alone.
--
-- Text is compared bytewise (COLLATE "C") everywhere it is ordered: the local Windows server
-- and Cloud SQL collate differently, and without it identical tables hash differently.
-- Arrays are sorted before they are hashed, so they compare as sets.
--
-- Usage: psql ... -At -f db/fingerprint.sql > fingerprint-<where>.txt, then diff the two.

\pset footer off
WITH d AS (SELECT drug_id, drug_name FROM medguard.drugs)
SELECT 'ref', t, n, h FROM (
  SELECT 'drugs' AS t, count(*) AS n, md5(string_agg(concat_ws('|', drug_name, ddinter_id, generic_name, class_atc, class_name, ph_name,
           (SELECT string_agg(a, ';' ORDER BY a COLLATE "C") FROM unnest(alt_names) a), interactions_complete),
           E'\n' ORDER BY drug_name COLLATE "C")) AS h
    FROM medguard.drugs
  UNION ALL
  SELECT 'interactions', count(*), md5(string_agg(concat_ws('|', least(a.drug_name COLLATE "C", b.drug_name COLLATE "C"),
           greatest(a.drug_name COLLATE "C", b.drug_name COLLATE "C"), i.level, i.severity, i.source, i.mechanism),
           E'\n' ORDER BY least(a.drug_name COLLATE "C", b.drug_name COLLATE "C"), greatest(a.drug_name COLLATE "C", b.drug_name COLLATE "C")))
    FROM medguard.interactions i JOIN d a ON a.drug_id = i.drug_id_1 JOIN d b ON b.drug_id = i.drug_id_2
  UNION ALL
  SELECT 'drug_classes', count(*), md5(string_agg(concat_ws('|', d.drug_name, c.atc_code, c.class_name, c.source),
           E'\n' ORDER BY d.drug_name COLLATE "C", c.atc_code COLLATE "C", c.source COLLATE "C"))
    FROM medguard.drug_classes c JOIN d USING (drug_id)
  UNION ALL
  SELECT 'drug_legal_status', count(*), md5(string_agg(concat_ws('|', d.drug_name, s.country_code, s.status, s.source),
           E'\n' ORDER BY d.drug_name COLLATE "C", s.country_code, s.status COLLATE "C", s.source COLLATE "C"))
    FROM medguard.drug_legal_status s JOIN d USING (drug_id)
  UNION ALL
  SELECT 'drug_formulary', count(*), md5(string_agg(concat_ws('|', d.drug_name, f.country_code, f.source),
           E'\n' ORDER BY d.drug_name COLLATE "C", f.country_code, f.source COLLATE "C"))
    FROM medguard.drug_formulary f JOIN d USING (drug_id)
  UNION ALL
  SELECT 'products', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', p.brand, p.country_code, p.source, p.retired_at IS NULL,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C")
                FROM medguard.product_ingredients pi JOIN d USING (drug_id) WHERE pi.product_id = p.product_id)) AS x
      FROM medguard.products p) s
  UNION ALL
  SELECT 'product_presentations', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', p.brand, p.country_code, p.source,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C")
                FROM medguard.product_ingredients pi JOIN d USING (drug_id) WHERE pi.product_id = p.product_id),
             pp.label, pp.dosage_form, pp.route,
             -- strengths hold drug ids, which differ between servers: hash them by drug name
             coalesce((SELECT string_agg(d.drug_name || ' ' || (s->>'strength'), ';' ORDER BY d.drug_name COLLATE "C")
                         FROM jsonb_array_elements(pp.strengths) s JOIN d ON d.drug_id = (s->>'drugId')::int), '')) AS x
      FROM medguard.product_presentations pp JOIN medguard.products p USING (product_id)) s
  UNION ALL
  SELECT 'product_registrations', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', p.brand, p.country_code, p.source,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C")
                FROM medguard.product_ingredients pi JOIN d USING (drug_id) WHERE pi.product_id = p.product_id),
             r.ref, r.kind, r.presentation, r.holder, r.manufacturer, r.manufacturer_country, r.importer, r.distributor,
             r.trader, r.packaging, r.issued, r.expires, r.application, r.leaflets::text, r.as_of) AS x
      FROM medguard.product_registrations r JOIN medguard.products p USING (product_id)) s
  UNION ALL
  SELECT 'held_back_products', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', h.brand, h.country_code, h.source,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C") FROM d WHERE d.drug_id = ANY(h.present_drug_ids)),
             h.missing::text) AS x
      FROM medguard.held_back_products h) s
  UNION ALL
  SELECT 'formulary_combinations', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', f.country_code, f.source, f.name,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C")
                FROM unnest(string_to_array(f.ingredient_key, '+')::int[]) k JOIN d ON d.drug_id = k)) AS x
      FROM medguard.formulary_combinations f) s
  UNION ALL
  SELECT 'formulary_editions', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', e.country_code, e.source, e.label, e.title, e.url, e.as_of) AS x
      FROM medguard.formulary_editions e) s
  UNION ALL
  -- a name's drug, and each part's, by drug name: drug ids differ between servers
  SELECT 'formulary_names', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', n.country_code, n.source, n.name, (SELECT d.drug_name FROM d WHERE d.drug_id = n.drug_id),
             coalesce((SELECT string_agg((p.part->>'name') || '=' || coalesce(d.drug_name, ''), ';' ORDER BY p.i)
                         FROM jsonb_array_elements(n.parts) WITH ORDINALITY p(part, i)
                         LEFT JOIN d ON d.drug_id = (p.part->>'drugId')::int), '')) AS x
      FROM medguard.formulary_names n) s
  UNION ALL
  SELECT 'formulary_changes', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', c.circular, c.country_code, c.source, c.issued, c.url) AS x
      FROM medguard.formulary_changes c) s
  UNION ALL
  SELECT 'formulary_additions', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', a.circular, a.country_code, a.source, a.name) AS x
      FROM medguard.formulary_additions a) s
  UNION ALL
  SELECT 'combination_names', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', c.name,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C")
                FROM unnest(string_to_array(c.ingredient_key, '+')::int[]) k JOIN d ON d.drug_id = k)) AS x
      FROM medguard.combination_names c) s
  UNION ALL
  SELECT 'us_labels', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', l.set_id, l.effective, l.boxed_warning, l.storage) AS x
      FROM medguard.us_labels l) s
  UNION ALL
  -- a label's product by brand, source and ingredient names: product ids differ between servers
  SELECT 'product_labels', count(*), md5(string_agg(x, E'\n' ORDER BY x COLLATE "C")) FROM (
    SELECT concat_ws('|', p.brand, p.country_code, p.source,
             (SELECT string_agg(d.drug_name, '+' ORDER BY d.drug_name COLLATE "C")
                FROM medguard.product_ingredients pi JOIN d USING (drug_id) WHERE pi.product_id = p.product_id),
             pl.set_id) AS x
      FROM medguard.product_labels pl JOIN medguard.products p USING (product_id)) s
) r
UNION ALL
SELECT 'acct', t, n, '' FROM (
  SELECT 'app_users' AS t, count(*) AS n FROM medguard.app_users
  UNION ALL SELECT 'patients', count(*) FROM medguard.patients
  UNION ALL SELECT 'pharmacists', count(*) FROM medguard.pharmacists
  UNION ALL SELECT 'patient_medications', count(*) FROM medguard.patient_medications
  UNION ALL SELECT 'chat_usage', count(*) FROM medguard.chat_usage
  UNION ALL SELECT 'product_photos', count(*) FROM medguard.product_photos
  UNION ALL SELECT 'photo_submissions', count(*) FROM medguard.photo_submissions
) a
ORDER BY 1, 2;
