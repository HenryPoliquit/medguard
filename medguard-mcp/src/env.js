// Shell env wins over .env, and a missing .env is silent, as in the API. Imported first by both
// entry points.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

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
