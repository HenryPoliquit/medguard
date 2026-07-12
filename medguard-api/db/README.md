# MedGuard database

PostgreSQL. Everything lives in the `medguard` schema. Connection settings come from
`medguard-api/.env` (see `.env.example`). `psql` must be on your PATH — the import uses
client-side `\copy`.

## Create and load

```sh
# 1. Create the database (once)
createdb medguard            # or: psql -U postgres -c "CREATE DATABASE medguard;"

# 2. Schema -> DDInter import -> demo seed, in that order (run from medguard-api/)
npm run db:setup

# 3. Optional: enrich drugs with RxNorm brand/generic names + ATC class tags (resumable)
npm run db:enrich
```

`db:setup` (`db/setup.js`) runs three steps in order: `schema.sql`, then the DDInter import
(`import-ddinter.js`), then `seed.sql`. The order matters — the seed's medication ledgers
reference drugs loaded by the import. Each step is individually idempotent, so re-running is
safe; the steps are not wrapped in a single transaction, so if the import fails, just re-run.

## What gets loaded

- **~1,916 drugs / ~138k interactions** from the **DDInter 2.0** CSVs
  (`db/data/ddinter/*.csv`), imported via `\copy` into a staging table and normalized.
- **3 sample patients** (`JDC2003`, `KCK1995`, `RDI1988`) with medication ledgers, from
  `seed.sql`. No user accounts are seeded — authentication is handled by Firebase Auth, not the
  database.
- (Optional) brand/generic names and ATC `drug_classes` rows from RxNorm/RxClass via
  `db:enrich`.

## Tables

`drugs`, `interactions`, `drug_classes`, `patients`, `patient_medications` (plus the
`patient_sex` enum).

## Severity — single source of truth

Each interaction row's `severity` is derived **once at import time** from
`src/util/severity.js` `severityFromLevel()` (Major → `critical`; Moderate/Minor/Unknown →
`caution`; a pair with no row = `compatible`). The import's SQL `CASE` is *generated* from that
same function — never reintroduce severity logic elsewhere.
