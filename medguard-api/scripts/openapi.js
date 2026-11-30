#!/usr/bin/env node
// Writes the generated spec to openapi.json (`npm run openapi`). Needs no database.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'openapi.json');

// NODE_ENV must be set before src/config loads, so the app is imported dynamically.
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
const { default: app } = await import('../src/app.js');

try {
  await app.ready();
  const spec = app.swagger();
  fs.writeFileSync(OUT, `${JSON.stringify(spec, null, 2)}\n`, 'utf8');
  const count = Object.values(spec.paths).reduce((n, o) => n + Object.keys(o).length, 0);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)} — ${count} operations.`);
  await app.close();
} catch (err) {
  console.error('Failed to generate the OpenAPI spec:', err);
  process.exit(1);
}
