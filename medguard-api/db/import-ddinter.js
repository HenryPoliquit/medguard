#!/usr/bin/env node
// Postgres \copy parses the CSVs; severity CASE arms are generated from severityFromLevel(), not a
// second definition.
// Idempotent; needs the schema first.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { psqlScript } from './_psql.js';
import { severityFromLevel } from '../src/util/severity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data', 'ddinter');
// DDInter has no bulk file for C, G, J, M, N or S; those pairs come from its website (SITE_FILES).
const CSV_FILES = ['A.csv', 'B.csv', 'D.csv', 'H.csv', 'L.csv', 'P.csv', 'R.csv', 'V.csv'];
const SITE_FILES = ['site-drugs.csv', 'site-pairs.csv', 'site-conflicts.csv'];
const copyFrom = (table, file) => `\\copy ${table} FROM '${path.join(DATA_DIR, file).replace(/\\/g, '/')}' WITH (FORMAT csv, HEADER true)`;
const DDINTER_LEVELS = ['Major', 'Moderate', 'Minor', 'Unknown'];

function severityCaseSql(levelCol) {
  const arms = DDINTER_LEVELS
    .map((lvl) => `    WHEN '${lvl}' THEN '${severityFromLevel(lvl)}'`)
    .join('\n');
  return `CASE ${levelCol}\n${arms}\n    ELSE '${severityFromLevel('__other__')}'\n  END`;
}

function levelRankSql(levelCol) {
  const arms = DDINTER_LEVELS
    .map((lvl, i) => `    WHEN '${lvl}' THEN ${DDINTER_LEVELS.length - i}`)
    .join('\n');
  return `CASE ${levelCol}\n${arms}\n    ELSE 0\n  END`;
}

function buildSql() {
  const copyStatements = CSV_FILES.map((f) => {
    const abs = path.join(DATA_DIR, f).replace(/\\/g, '/');
    return `\\copy stg FROM '${abs}' WITH (FORMAT csv, HEADER true)`;
  }).join('\n');

  return `\\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE stg (
  ddinter_id_a text,
  drug_a       text,
  ddinter_id_b text,
  drug_b       text,
  level        text
) ON COMMIT DROP;

${copyStatements}

-- Master drug list: distinct names across both columns, with a DDInter id.
INSERT INTO medguard.drugs (drug_name, ddinter_id)
SELECT DISTINCT ON (drug_name) drug_name, ddinter_id
FROM (
  SELECT drug_a AS drug_name, ddinter_id_a AS ddinter_id FROM stg
  UNION ALL
  SELECT drug_b, ddinter_id_b FROM stg
) u
WHERE drug_name IS NOT NULL AND btrim(drug_name) <> ''
ORDER BY drug_name, ddinter_id
ON CONFLICT (drug_name) DO NOTHING;

-- Rebuild interactions from scratch (nothing references it).
TRUNCATE medguard.interactions RESTART IDENTITY;

-- Normalize pairs: map names->ids, order the pair, dedupe keeping the worst level.
INSERT INTO medguard.interactions (drug_id_1, drug_id_2, level, severity)
SELECT drug_id_1, drug_id_2, level, ${severityCaseSql('level')} AS severity
FROM (
  SELECT DISTINCT ON (LEAST(d1.drug_id, d2.drug_id), GREATEST(d1.drug_id, d2.drug_id))
         LEAST(d1.drug_id, d2.drug_id)    AS drug_id_1,
         GREATEST(d1.drug_id, d2.drug_id) AS drug_id_2,
         stg.level                        AS level
  FROM stg
  JOIN medguard.drugs d1 ON d1.drug_name = stg.drug_a
  JOIN medguard.drugs d2 ON d2.drug_name = stg.drug_b
  WHERE d1.drug_id <> d2.drug_id
  ORDER BY LEAST(d1.drug_id, d2.drug_id),
           GREATEST(d1.drug_id, d2.drug_id),
           ${levelRankSql('stg.level')} DESC
) paired;

-- DDInter's website: every drug it answered for, and every pair, levels already mapped to
-- DDInter's words by the harvest's proof (db/ddinter-site.js provenSiteLevels).
CREATE TEMP TABLE site_drugs (ddinter_id text, drug_name text, answered text) ON COMMIT DROP;
CREATE TEMP TABLE site_pairs (ddinter_id_a text, ddinter_id_b text, level text, mechanism text) ON COMMIT DROP;
${copyFrom('site_drugs', 'site-drugs.csv')}
${copyFrom('site_pairs', 'site-pairs.csv')}

-- Drugs only the site names, by DDInter id. A name another drug already holds (ignoring
-- case) is never merged into it: that drug would take the other's interactions.
INSERT INTO medguard.drugs (drug_name, ddinter_id)
SELECT s.drug_name, s.ddinter_id FROM site_drugs s
 WHERE NOT EXISTS (SELECT 1 FROM medguard.drugs d WHERE d.ddinter_id = s.ddinter_id)
   AND NOT EXISTS (SELECT 1 FROM medguard.drugs d WHERE lower(d.drug_name) = lower(s.drug_name))
ON CONFLICT (drug_name) DO NOTHING;

\\echo 'Site drugs left unmapped, because another drug holds the name (none expected):'
SELECT s.ddinter_id, s.drug_name FROM site_drugs s
 WHERE NOT EXISTS (SELECT 1 FROM medguard.drugs d WHERE d.ddinter_id = s.ddinter_id);

-- Only the pairs the files lack: a pair in both keeps the file's row. Severity from the
-- same generated CASE as the files, so it stays a projection of severityFromLevel().
INSERT INTO medguard.interactions (drug_id_1, drug_id_2, level, severity, mechanism, source)
SELECT LEAST(a.drug_id, b.drug_id), GREATEST(a.drug_id, b.drug_id), p.level,
       ${severityCaseSql('p.level')}, NULLIF(p.mechanism, ''), 'site'
  FROM site_pairs p
  JOIN medguard.drugs a ON a.ddinter_id = p.ddinter_id_a
  JOIN medguard.drugs b ON b.ddinter_id = p.ddinter_id_b
 WHERE a.drug_id <> b.drug_id
 ORDER BY 1, 2
ON CONFLICT DO NOTHING;

-- A pair in both keeps the file's row, and the files carry no mechanism: take the site's.
UPDATE medguard.interactions i
   SET mechanism = p.mechanism
  FROM site_pairs p
  JOIN medguard.drugs a ON a.ddinter_id = p.ddinter_id_a
  JOIN medguard.drugs b ON b.ddinter_id = p.ddinter_id_b
 WHERE i.drug_id_1 = LEAST(a.drug_id, b.drug_id) AND i.drug_id_2 = GREATEST(a.drug_id, b.drug_id)
   AND i.mechanism IS NULL AND p.mechanism <> '';

-- Pairs the site lists at two levels from its two sides, kept at the worse (the files'
-- tie-break, levelRankSql): dropped, they read as "no known interaction". Only where the
-- files hold no row, like every site pair.
CREATE TEMP TABLE site_conflicts (ddinter_id_a text, ddinter_id_b text, level text, levels text) ON COMMIT DROP;
${copyFrom('site_conflicts', 'site-conflicts.csv')}
INSERT INTO medguard.interactions (drug_id_1, drug_id_2, level, severity, source)
SELECT LEAST(a.drug_id, b.drug_id), GREATEST(a.drug_id, b.drug_id), c.level,
       ${severityCaseSql('c.level')}, 'site'
  FROM site_conflicts c
  JOIN medguard.drugs a ON a.ddinter_id = c.ddinter_id_a
  JOIN medguard.drugs b ON b.ddinter_id = c.ddinter_id_b
 WHERE a.drug_id <> b.drug_id
 ORDER BY 1, 2
ON CONFLICT DO NOTHING;

UPDATE medguard.drugs d
   SET interactions_complete = EXISTS (SELECT 1 FROM site_drugs s WHERE s.ddinter_id = d.ddinter_id AND s.answered = 't');

COMMIT;

SELECT 'drugs' AS table, count(*) FROM medguard.drugs
UNION ALL
SELECT 'interactions', count(*) FROM medguard.interactions
ORDER BY 1;

SELECT source, severity, count(*) FROM medguard.interactions GROUP BY 1, 2 ORDER BY 1, 2;
`;
}

function run() {
  for (const f of [...CSV_FILES, ...SITE_FILES]) {
    const p = path.join(DATA_DIR, f);
    if (!fs.existsSync(p)) {
      console.error(`Missing data file: ${p}`);
      process.exit(1);
    }
  }
  console.log('Importing DDInter interaction dataset ...');
  psqlScript(buildSql(), 'ddinter-import');
  console.log('DDInter import complete.');
}

// Only when run directly, not when db/setup.js imports run(); argv[1] is undefined under node -e.
const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) run();

export { run };