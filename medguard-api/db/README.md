# MedGuard database

PostgreSQL. Everything lives in the `medguard` schema. Connection settings come from
`medguard-api/.env` (see `.env.example`). `psql` must be on your PATH: the import uses
client-side `\copy`.

## Two logins

- **`DB_USER`, the API's login: `medguard_app`.** Reads the reference tables, writes only
  the account tables (`db/grants.sql`). It cannot change a severity, add an allowlisted
  pharmacist domain, or reach anything outside this schema's grants.
- **`DB_ADMIN_USER`, the operator's login** (the schema owner, `postgres` locally). Every
  `db:*` script and the integration-test fixtures use it. The running API never does.

## Build from scratch

```sh
# 1. Once per environment: the database and the API's login (password stays out of git)
psql -U postgres -c "CREATE DATABASE medguard;"
psql -U postgres -c "CREATE ROLE medguard_app LOGIN PASSWORD '...';"
#    Cloud SQL: gcloud sql users create medguard_app --instance=medguard-db --password=...

# 2. Everything else, in the one safe order (run from medguard-api/)
npm run db:rebuild
```

`db:rebuild` (`db/rebuild.js`) runs: schema and grants, DDInter import, INN/BAN aliases,
RxNorm enrichment (from the committed cache; RxNav only for misses), brand reconcile,
Singapore HSA import, Philippine formulary import, then `pipeline-stats` so the result can be checked against
`docs/report/appendices/data-provenance.md`. About 50 seconds locally. Every step is
idempotent and safe on a database that already holds accounts: drugs are inserted
`ON CONFLICT DO NOTHING`, so drug ids and saved medicines survive.

The order matters for one reason: `db:enrich` writes US brands straight into
`drugs.brand_names`, and `db:brands` must record them in `drug_brands` before a country
import rebuilds that column, or they are silently deleted.

Individual steps still exist (`db:schema`, `db:import`, `db:aliases`, `db:enrich`,
`db:brands`, `db:hsa`, `db:pndf`) for when only one input changed.

One script is deliberately outside the rebuild. `db:pndf-aliases` regenerates
`db/data/pndf-aliases.json` from a new DOH release. It calls RxNav, so it runs once per release,
and its output is committed after someone reads the diff. The rebuild only seeds the committed
file, so it needs no network for it.

## What gets loaded

- **1,939 drugs / 160,235 interactions** from all eight DDInter 2.0 files
  (`db/data/ddinter/*.csv`), via `\copy` into a staging table.
- Generic names, US brands and ATC classes from RxNorm/RxClass (`db/data/rxnorm-cache.json`).
- Aliases. There are 53 drugs with hand-seeded INN/BAN names (`db/data/inn-aliases.json`). The
  PNDF's own names, with their misspellings corrected and each confirmed by RxNorm, are in the
  generated `db/data/pndf-aliases.json`. Together that is 270 names on 223 drugs.
- Singapore brands and legal status from HSA (`db/data/hsa-products.csv`).
- Philippine National Drug Formulary listings, and an ATC class for the few drugs RxClass left
  unclassified, from DOH's September 2026 release (`db/data/pndf-2026-09.xlsx`).

Sources and their terms: [`data/README.md`](./data/README.md).

Tables: `drugs`, `interactions`, `drug_classes`, `drug_brands`, `drug_legal_status`,
`drug_formulary` (reference data), and `app_users`, `patients`, `pharmacists`, `pharmacist_domains`,
`patient_medications`, `chat_usage` (accounts). No credential is ever stored: Firebase
Auth holds those.

## Severity: single source of truth

Each interaction row's `severity` is derived **once at import time** from
`src/util/severity.js` `severityFromLevel()` (Major → `critical`; Moderate/Minor/Unknown →
`caution`; a pair with no row = `compatible`). The import's SQL `CASE` is *generated* from that
same function. Never reintroduce severity logic elsewhere.
