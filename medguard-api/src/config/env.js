// Loads .env into process.env using Node's own loader, so the project does not carry a
// dependency for something the runtime does.
//
// Two behaviours worth stating because they are what dotenv did and code here relies on:
//
//   1. A variable already set in the environment WINS over the file. `PORT=3100 npm start`
//      overrides .env, which is how the load benchmark runs against a second instance.
//      Verified rather than assumed: Node's loader does not overwrite an existing value.
//   2. A missing .env is not an error. Deployed environments inject configuration directly
//      and have no file at all, so an absent one has to be silent. Node's loadEnvFile
//      throws ENOENT where dotenv returned quietly, hence the guard.
//
// Requires Node 20.12+ / 21.7+ for process.loadEnvFile, below the project's Node 20 floor
// only on the earliest 20.x patches; package.json states the requirement.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Loads the given .env, or the API's own if no path is given. Never throws. */
export function loadEnv(file = path.join(here, '..', '..', '.env')) {
  try {
    process.loadEnvFile(file);
  } catch (err) {
    // ENOENT is the ordinary deployed case. Anything else is a malformed file, which is
    // worth surfacing rather than starting with half a configuration.
    if (err.code !== 'ENOENT') {
      throw new Error(`Could not read ${file}: ${err.message}`, { cause: err });
    }
  }
}

loadEnv();
