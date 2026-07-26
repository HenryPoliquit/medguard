#!/usr/bin/env node
// Writes the generated OpenAPI spec to openapi.json so it can be committed, diffed in
// review, and handed to client generators without running the server.
//
// The spec is derived from the route schemas, so this only ever transcribes what the
// code already declares — it is not a second source of truth. Re-run after changing a
// route: `npm run openapi`. A diff in the committed file is the review signal that an
// API contract moved.
//
// Needs no database: fastify.ready() builds the route table without connecting (the db
// plugin logs a failure and carries on).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'openapi.json');

// NODE_ENV must be set BEFORE src/config is evaluated (it decides isProd at module
// load and throws when production has no CORS_ORIGIN). Static `import` declarations
// are hoisted above this assignment, so the app is pulled in dynamically instead.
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
