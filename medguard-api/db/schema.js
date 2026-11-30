#!/usr/bin/env node
// db/schema.sql and db/grants.sql only, without db/setup.js's re-import. npm run db:schema
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { psqlFile } from './_psql.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

psqlFile(path.join(__dirname, 'schema.sql'));
psqlFile(path.join(__dirname, 'grants.sql'));
console.log('Schema and grants applied.');
