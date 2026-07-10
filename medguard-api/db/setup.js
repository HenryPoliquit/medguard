#!/usr/bin/env node
// Full local DB setup, in the required order:
//   1. schema.sql          (tables)
//   2. import-ddinter.js   (drugs + interactions from DDInter 2.0)
//   3. seed.sql            (demo patients + medication ledger)
//
// Enrichment (brand/generic + drug classes) is separate and optional:
//   node db/enrich-rxnorm.js
//
// Usage:  npm run db:setup   (reads DB_* from .env)
const path = require('path');
const { psqlFile } = require('./_psql');
const { run: importDdinter } = require('./import-ddinter');

console.log('== 1/3  schema ==');
psqlFile(path.join(__dirname, 'schema.sql'));

console.log('\n== 2/3  DDInter import ==');
importDdinter();

console.log('\n== 3/3  demo seed ==');
psqlFile(path.join(__dirname, 'seed.sql'));

console.log('\nDatabase setup complete.');
