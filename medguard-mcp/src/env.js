// Loads .env into process.env using Node's own loader, matching medguard-api/src/config/env.js.
// No dependency for something the runtime already does.
//
// Two behaviours this relies on, the same two the API documents:
//
//   1. A variable already set in the environment WINS over the file, so
//      `PORT=3002 npm start` overrides .env and Cloud Run's injected config is untouched.
//   2. A missing .env is not an error. Deployed environments inject configuration directly
//      and have no file at all, so an absent one has to be silent. Node's loadEnvFile
//      throws ENOENT where dotenv returned quietly, hence the guard.
//
// Imported for side effect by bin/http.js and bin/stdio.js, before either reads
// process.env. Without it a local .env is inert and the entry point exits complaining
// that MEDGUARD_API_URL is unset while the value sits in a file two lines away.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Loads medguard-mcp/.env. Never throws on a missing file. */
export function loadEnv(file = path.join(here, '..', '.env')) {
  try {
    process.loadEnvFile(file);
  } catch (err) {
    if (err.code !== 'ENOENT') {
      throw new Error(`Could not read ${file}: ${err.message}`, { cause: err });
    }
  }
}

loadEnv();
