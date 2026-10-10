// Shared psql runner. Reads DB_* from .env and shells out to psql with
// PGPASSWORD set (no interactive prompt, no new dependency). Used by the
// schema/seed/import scripts so there is one place that knows the connection.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEnv } from '../src/config/env.js';

// ESM has no __dirname. These scripts are run from anywhere (npm run db:setup, or
// directly), so the .env path must stay relative to this file, not the cwd.
const __dirname = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(__dirname, '..', '.env'));

function conn() {
  const need = (n) => {
    const v = process.env[n];
    if (!v) {
      console.error(`Missing required env var ${n}. Set DB_* in medguard-api/.env`);
      process.exit(1);
    }
    return v;
  };
  // Everything run through this file changes the schema or bulk-loads data, so it uses the
  // admin login when one is configured. The API's own login cannot do either (db/grants.sql).
  const admin = !!process.env.DB_ADMIN_USER;
  return {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || '5432',
    user: admin ? process.env.DB_ADMIN_USER : need('DB_USER'),
    db: need('DB_NAME'),
    password: admin ? (process.env.DB_ADMIN_PASSWORD || '') : need('DB_PASSWORD'),
  };
}

// Returns the psql exit code (0 = success). Never calls process.exit itself, so
// callers can clean up before deciding to exit.
function runArgs(extraArgs) {
  const c = conn();
  const args = ['-v', 'ON_ERROR_STOP=1', '-h', c.host, '-p', String(c.port), '-U', c.user, '-d', c.db, ...extraArgs];
  const res = spawnSync('psql', args, { stdio: 'inherit', env: { ...process.env, PGPASSWORD: c.password } });
  if (res.error) {
    console.error(`Failed to run psql (is it on PATH?): ${res.error.message}`);
    return 1;
  }
  return res.status || 0;
}

// Run a .sql file through psql. Exits the process on failure.
function psqlFile(sqlPath) {
  const code = runArgs(['-f', sqlPath]);
  if (code !== 0) process.exit(code);
}

// Run an in-memory SQL script through psql (written to a temp file so \copy works).
function psqlScript(sql, label = 'script') {
  const tmp = path.join(os.tmpdir(), `medguard-${label}-${process.pid}.sql`);
  fs.writeFileSync(tmp, sql, 'utf8');
  let code;
  try {
    code = runArgs(['-f', tmp]);
  } finally {
    fs.unlinkSync(tmp); // runs before any exit, so no temp file leaks
  }
  if (code !== 0) process.exit(code);
}

export { psqlFile, psqlScript };