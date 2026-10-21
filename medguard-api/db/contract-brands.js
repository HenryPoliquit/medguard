#!/usr/bin/env node
// Drop drug_brands and drugs.brand_names, once products are filled
// (db/contract-brand-columns.sql says when to run it, and why it is not in schema.sql).
//
// Usage:  npm run db:contract-brands   (reads DB_* from .env; shell env wins)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlFile } from './_psql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

psqlFile(path.join(__dirname, 'contract-brand-columns.sql'));
console.log('Old brand columns retired: products are the only brand store.');
