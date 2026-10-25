#!/usr/bin/env node
// Measures what the DDInter import actually does to the raw data, so the report's
// provenance appendix quotes measurements rather than a reading of the SQL.
//
// Stages the same eight CSVs into a temp table and counts the funnel: raw rows in,
// what each cleaning step removes, and what ends up stored. Reads nothing from the
// live tables except for the final comparison, and writes nothing at all.
//
// Usage:  node db/pipeline-stats.js

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlScript } from './_psql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data', 'ddinter');
const CSV_FILES = ['A.csv', 'B.csv', 'D.csv', 'H.csv', 'L.csv', 'P.csv', 'R.csv', 'V.csv'];

const copyStatements = CSV_FILES.map((f) => {
  const abs = path.join(DATA_DIR, f).replace(/\\/g, '/');
  return `\\copy stg FROM '${abs}' WITH (FORMAT csv, HEADER true)`;
}).join('\n');

const sql = `\\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE stg (
  ddinter_id_a text, drug_a text, ddinter_id_b text, drug_b text, level text
) ON COMMIT DROP;

${copyStatements}

\\echo '--- source rows ---'
SELECT count(*) AS raw_rows FROM stg;

\\echo '--- distinct drug names across both columns ---'
SELECT count(*) AS distinct_names FROM (
  SELECT drug_a AS n FROM stg UNION SELECT drug_b FROM stg
) u WHERE n IS NOT NULL AND btrim(n) <> '';

\\echo '--- rows dropped: blank or null drug name ---'
SELECT count(*) AS blank_name_rows FROM stg
 WHERE drug_a IS NULL OR btrim(drug_a) = '' OR drug_b IS NULL OR btrim(drug_b) = '';

\\echo '--- rows dropped: a drug paired with itself ---'
SELECT count(*) AS self_pairs FROM stg WHERE drug_a = drug_b;

\\echo '--- unordered pairs, before de-duplication ---'
SELECT count(*) AS ordered_rows,
       count(DISTINCT (LEAST(drug_a, drug_b), GREATEST(drug_a, drug_b))) AS distinct_pairs
  FROM stg WHERE drug_a <> drug_b;

\\echo '--- pairs appearing more than once, and at how many different levels ---'
SELECT count(*) AS repeated_pairs,
       count(*) FILTER (WHERE levels > 1) AS pairs_with_conflicting_levels
  FROM (
    SELECT LEAST(drug_a, drug_b) a, GREATEST(drug_a, drug_b) b,
           count(*) n, count(DISTINCT level) levels
      FROM stg WHERE drug_a <> drug_b
     GROUP BY 1, 2 HAVING count(*) > 1
  ) d;

\\echo '--- level distribution in the raw data ---'
SELECT level, count(*) FROM stg GROUP BY level ORDER BY 2 DESC;

\\echo '--- what is actually stored ---'
SELECT (SELECT count(*) FROM medguard.drugs) AS stored_drugs,
       (SELECT count(*) FROM medguard.interactions) AS stored_interactions,
       (SELECT count(*) FROM medguard.drug_classes) AS stored_class_rows;

\\echo '--- products by country (products, product_ingredients; live only) ---'
SELECT p.country_code, p.source,
       count(DISTINCT p.product_id) AS products,
       count(DISTINCT lower(p.brand)) AS brands,
       count(DISTINCT p.product_id) FILTER (WHERE p.ingredient_key LIKE '%+%') AS combinations,
       count(DISTINCT pi.drug_id) AS drugs,
       round(100.0 * count(DISTINCT pi.drug_id)
             / NULLIF((SELECT count(*) FROM medguard.drugs), 0), 1) AS pct_of_drugs
  FROM medguard.products p
  JOIN medguard.product_ingredients pi ON pi.product_id = p.product_id
 WHERE p.retired_at IS NULL
 GROUP BY p.country_code, p.source
 ORDER BY p.country_code, p.source;

\\echo '--- brand coverage: drugs in at least one live product ---'
SELECT count(DISTINCT pi.drug_id) AS drugs,
       round(100.0 * count(DISTINCT pi.drug_id)
             / NULLIF((SELECT count(*) FROM medguard.drugs), 0), 1) AS pct_of_drugs
  FROM medguard.product_ingredients pi
  JOIN medguard.products p ON p.product_id = pi.product_id AND p.retired_at IS NULL;

\\echo '--- supply status (drug_legal_status) by country ---'
SELECT country_code, source, status, count(*) AS drugs
  FROM medguard.drug_legal_status
 GROUP BY 1, 2, 3
 ORDER BY 1, 2, 3;

\\echo '--- national formulary listings (drug_formulary) ---'
SELECT country_code, source, count(*) AS drugs
  FROM medguard.drug_formulary
 GROUP BY country_code, source
 ORDER BY country_code, source;

\\echo '--- class rows by source ---'
SELECT source, count(*) AS class_rows, count(DISTINCT drug_id) AS drugs
  FROM medguard.drug_classes
 GROUP BY source
 ORDER BY source;

\\echo '--- interactions by source (the files, or DDInter''s website for pairs they lack) ---'
SELECT source, level, count(*) AS pairs
  FROM medguard.interactions
 GROUP BY ROLLUP (source, level)
 ORDER BY source NULLS LAST, level NULLS LAST;

\\echo '--- drugs by coverage: answered by DDInter''s website, or not ---'
SELECT interactions_complete, count(*) AS drugs
  FROM medguard.drugs
 GROUP BY 1
 ORDER BY 1;

\\echo '--- products and held-back products by country, and presentations ---'
SELECT 'products' AS kind, country_code::text, count(*) FROM medguard.products WHERE retired_at IS NULL GROUP BY 2
UNION ALL
SELECT 'held back', country_code::text, count(*) FROM medguard.held_back_products GROUP BY 2
UNION ALL
SELECT 'presentations', p.country_code::text, count(*)
  FROM medguard.product_presentations pp JOIN medguard.products p ON p.product_id = pp.product_id GROUP BY 2
 ORDER BY 1, 2;

COMMIT;
`;

psqlScript(sql, 'pipeline-stats');
