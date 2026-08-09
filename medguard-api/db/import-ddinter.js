#!/usr/bin/env node
// One-shot import of the DDInter 2.0 dataset (db/data/ddinter/*.csv) into the
// medguard schema. Turns the 5 raw CSVs (~173k interaction rows) into normalized
// drugs + interactions tables.
//
// Design (ponytail): no JS CSV parser and no new dependency — Postgres `\copy`
// parses the quoted CSVs natively into a staging table, then set-based INSERTs
// normalize it. Severity is derived in exactly ONE place: severityFromLevel()
// in src/util/severity.js. Because there are only 4 distinct DDInter levels, we
// call that function here and emit the equivalent SQL CASE, so the SQL is a
// generated projection of the JS function, not a second definition.
//
// Usage:  node db/import-ddinter.js   (requires the schema to exist first)
// Idempotent: drugs upsert-on-conflict, interactions rebuilt each run.

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { psqlScript } from './_psql.js';
import { severityFromLevel } from '../src/util/severity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data', 'ddinter');
// Every category DDInter 2.0 publishes as a bulk download: A (alimentary tract and
// metabolism), B (blood), D (dermatologicals), H (systemic hormonal), L (antineoplastic
// and immunomodulating), P (antiparasitic), R (respiratory), V (various). DDInter offers
// no download for C, J, M or N, so a pair whose BOTH drugs sit in one of those categories
// is absent from the source and will read as "no known interaction" here.
const CSV_FILES = ['A.csv', 'B.csv', 'D.csv', 'H.csv', 'L.csv', 'P.csv', 'R.csv', 'V.csv'];
const DDINTER_LEVELS = ['Major', 'Moderate', 'Minor', 'Unknown'];

// Severity CASE arms generated from the single JS source of truth.
function severityCaseSql(levelCol) {
  const arms = DDINTER_LEVELS
    .map((lvl) => `    WHEN '${lvl}' THEN '${severityFromLevel(lvl)}'`)
    .join('\n');
  return `CASE ${levelCol}\n${arms}\n    ELSE '${severityFromLevel('__other__')}'\n  END`;
}

// Rank levels most-severe-first so a pair listed at several levels keeps the worst.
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

COMMIT;

SELECT 'drugs' AS table, count(*) FROM medguard.drugs
UNION ALL
SELECT 'interactions', count(*) FROM medguard.interactions
ORDER BY 1;

SELECT severity, count(*) FROM medguard.interactions GROUP BY severity ORDER BY 1;
`;
}

function run() {
  for (const f of CSV_FILES) {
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

// Run only when invoked directly, not when db/setup.js imports run(). ESM has no
// `require.main`, so compare this module's URL with the entry script's — without the
// guard, importing this file would trigger a full re-import of the dataset.
//
// argv[1] is undefined when Node is given code rather than a file (`node -e`, some
// embedders), and pathToFileURL throws on undefined — so check before converting.
const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : null;
if (entry && import.meta.url === entry) run();

export { run };