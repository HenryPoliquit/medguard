#!/usr/bin/env node
// US labels from the committed openFDA harvest (db/data/openfda-labels.json, written by
// db/openfda-harvest.js) into us_labels, and each label onto the US products whose RxNorm
// branded drugs it covers (product_labels, through product_registrations kind 'rxnorm').
// Offline, idempotent, part of db:rebuild after the US products. Both tables are replaced in
// one transaction. A label reaches only a US product, because only RxNorm registrations
// carry RxNorm codes.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { adminPoolConfig } from '../src/config/db.js';
import { loadEnv } from '../src/config/env.js';
import { OPENFDA_FILE } from './openfda.js';

const here = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(here, '..', '.env'));

async function main() {
  const { labels } = JSON.parse(fs.readFileSync(path.join(here, 'data', OPENFDA_FILE), 'utf8'));
  const pool = new pg.Pool(adminPoolConfig());
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM medguard.product_labels');
    await client.query('DELETE FROM medguard.us_labels');
    await client.query(
      `INSERT INTO medguard.us_labels (set_id, effective, boxed_warning, storage)
       SELECT "setId", effective::date, "boxedWarning", storage
         FROM json_to_recordset($1::json) AS l("setId" text, effective text, "boxedWarning" text, storage text)`,
      [JSON.stringify(labels)]
    );
    const linked = await client.query(
      `INSERT INTO medguard.product_labels (product_id, set_id)
       SELECT DISTINCT r.product_id, c.set_id
         FROM json_to_recordset($1::json) AS l("setId" text, rxcuis text[])
         CROSS JOIN LATERAL (SELECT l."setId" AS set_id, unnest(l.rxcuis) AS rxcui) c
         JOIN medguard.product_registrations r ON r.kind = 'rxnorm' AND r.ref = c.rxcui
         JOIN medguard.products p ON p.product_id = r.product_id AND p.country_code = 'US'`,
      [JSON.stringify(labels)]
    );
    const { rows: [n] } = await client.query(
      `SELECT count(DISTINCT pl.product_id) AS products,
              count(DISTINCT pl.product_id) FILTER (WHERE l.boxed_warning IS NOT NULL) AS boxed,
              count(DISTINCT pl.product_id) FILTER (WHERE l.storage IS NOT NULL) AS storage,
              (SELECT count(*) FROM medguard.us_labels WHERE boxed_warning IS NOT NULL) AS labels_boxed
         FROM medguard.product_labels pl JOIN medguard.us_labels l USING (set_id)`);
    await client.query('COMMIT');
    console.log(`US labels: ${labels.length} (${n.labels_boxed} with a boxed warning); ${linked.rowCount} product links, `
      + `${n.products} US products with a label, ${n.boxed} of them with a boxed warning, ${n.storage} with storage.`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(`US label import failed: ${err.message}`);
  process.exit(1);
});
