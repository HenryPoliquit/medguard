#!/usr/bin/env node
// npm run db:contract-brands; db/contract-brand-columns.sql says when.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlFile } from './_psql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

psqlFile(path.join(__dirname, 'contract-brand-columns.sql'));
console.log('Old brand columns retired: products are the only brand store.');
