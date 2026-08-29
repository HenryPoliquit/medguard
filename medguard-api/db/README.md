# MedGuard database

PostgreSQL. Everything lives in the `medguard` schema. Connection settings come from
`medguard-api/.env` (see `.env.example`). `psql` must be on your PATH — the import uses
client-side `\copy`.

## Create and load

```sh
# 1. Create the database (once)
createdb medguard            # or: psql -U postgres -c "CREATE DATABASE medguard;"

# 2. Schema -> DDInter import, in that order (run from medguard-api/)
npm run db:setup

# 3. Optional: enrich drugs with RxNorm brand/generic names + ATC class tags (resumable)
npm run db:enrich
```

`db:setup` (`db/setup.js`) runs two steps in order: `schema.sql`, then the DDInter import
(`import-ddinter.js`). Each step is individually idempotent, so re-running is safe; the steps
are not wrapped in a single transaction, so if the import fails, just re-run.

## What gets loaded

- **~1,916 drugs / ~138k interactions** from the **DDInter 2.0** CSVs
  (`db/data/ddinter/*.csv`), imported via `\copy` into a staging table and normalized.
- (Optional) brand/generic names and ATC `drug_classes` rows from RxNorm/RxClass via
  `db:enrich`.

No patient or user data is seeded: MedGuard is a drug-interaction reference tool (no records
system), and authentication is handled by Firebase Auth. The database holds the account tier and the medicines a signed-in user records, but never a credential.

## Tables

`drugs`, `interactions`, `drug_classes`.

## Severity — single source of truth

Each interaction row's `severity` is derived **once at import time** from
`src/util/severity.js` `severityFromLevel()` (Major → `critical`; Moderate/Minor/Unknown →
`caution`; a pair with no row = `compatible`). The import's SQL `CASE` is *generated* from that
same function — never reintroduce severity logic elsewhere.
