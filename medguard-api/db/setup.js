#!/usr/bin/env node
// schema.sql, then the DDInter import. npm run db:setup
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
