#!/usr/bin/env node
// Full local DB setup, in the required order:
//   1. schema.sql          (tables)
//   2. import-ddinter.js   (drugs + interactions from DDInter 2.0)
//
// Enrichment (brand/generic + drug classes) is separate and optional:
//   node db/enrich-rxnorm.js
//
// Usage:  npm run db:setup   (reads DB_* from .env)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlFile } from './_psql.js';
import { run as importDdinter } from './import-ddinter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

console.log('== 1/2  schema and grants ==');
psqlFile(path.join(__dirname, 'schema.sql'));
psqlFile(path.join(__dirname, 'grants.sql'));

console.log('\n== 2/2  DDInter import ==');
importDdinter();

console.log('\nDatabase setup complete.');
