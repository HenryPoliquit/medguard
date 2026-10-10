#!/usr/bin/env node
// Apply db/schema.sql and db/grants.sql, and nothing else.
//
// db/setup.js also re-runs the DDInter import, which TRUNCATEs and rebuilds 160k
// interaction rows. When all you need is new or altered tables, that is several
// minutes of pointless work — and schema.sql is idempotent, so this is safe to
// re-run against a loaded database. Grants follow the schema so a new table can never
// exist without a privilege decision for the API's login.
//
// Usage:  npm run db:schema   (reads DB_* from .env; shell env wins)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlFile } from './_psql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

psqlFile(path.join(__dirname, 'schema.sql'));
psqlFile(path.join(__dirname, 'grants.sql'));
console.log('Schema and grants applied.');
