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
RxNorm enrichment (from the committed cache; RxNav only for misses), US products from
RxNorm's product records (committed file), Singapore HSA import, Philippine products and
supply classes from the committed FDA harvest, Philippine formulary import, then `pipeline-stats` so the result can be checked against
`docs/report/appendices/data-provenance.md`. About 50 seconds locally. Every step is
idempotent and safe on a database that already holds accounts: drugs are inserted
`ON CONFLICT DO NOTHING`, so drug ids and saved medicines survive, and a product a shelf
holds is kept, retired, if its source stops listing it.

The order matters because each step reads what the one before wrote: the aliases need the
drugs, every product importer matches ingredients on the names enrichment stored, and the
formulary import reads the classes.

Individual steps still exist (`db:schema`, `db:import`, `db:aliases`, `db:enrich`,
`db:hsa`, `db:phfda`, `db:pndf`, and `node db/import-rxnorm-products.js`) for when only one
input changed.

Three scripts are deliberately outside the rebuild, because they call a network service.
Each runs when its source changes, and its output is committed after someone reads the diff;
the rebuild only reads the committed files, so it needs no network for them.
- `db:pndf-aliases` regenerates `db/data/pndf-aliases.json` from a new DOH release.
- `db:rxnorm-products` regenerates `db/data/rxnorm-products.json` (some 20,000 requests)
  when the RxNorm cache changes.
- `db:phfda-harvest` regenerates `db/data/phfda-products.json` from the FDA Verification
  Portal: 2,213 searches, one at a time, about 11 hours. It resumes after a stop, and writes
  the file only when every search has answered.

`db:contract-brands` retires the old brand pair, `drug_brands` and `drugs.brand_names`
(`db/contract-brand-columns.sql`). It runs once per environment, after the API that reads
products is deployed, and refuses until US and SG products exist.

## What gets loaded

- **1,939 drugs / 160,235 interactions** from all eight DDInter 2.0 files
  (`db/data/ddinter/*.csv`), via `\copy` into a staging table.
- Generic names and ATC classes from RxNorm/RxClass (`db/data/rxnorm-cache.json`).
- Brands, as products: a brand, a country, a source and one or more DDInter drugs. US: 3,172
  from RxNorm's product records (`db/data/rxnorm-products.json`), 468 of them combinations.
  Singapore: 2,500 from HSA, 240 combinations. The Philippines: 19,039 from the FDA register
  (`db/data/phfda-products.json`), 2,260 combinations, on 740 drugs. A product with an ingredient DDInter lacks, or
  holds only as several route or form variants with nothing to choose between them, is held
  back and listed, with the ingredient, in `db/data/ingredients-not-in-ddinter.json`.
- Aliases. There are 53 drugs with hand-seeded INN/BAN names (`db/data/inn-aliases.json`). The
  PNDF's own names, with their misspellings corrected and each confirmed by RxNorm, are in the
  generated `db/data/pndf-aliases.json`. Together that is 270 names on 223 drugs.
- Singapore products and legal status from HSA (`db/data/hsa-products.csv`).
- Philippine supply classes from the FDA register: prescription drug, over-the-counter or
  household remedy, from single-ingredient registrations only (773 rows on 706 drugs).
- Philippine National Drug Formulary listings (443 drugs, and 44 combinations matched by their
  whole ingredient set), and an ATC class for the few drugs RxClass left unclassified, from
  DOH's September 2026 release (`db/data/pndf-2026-09.xlsx`).

Sources and their terms: [`data/README.md`](./data/README.md).

Tables: `drugs`, `interactions`, `drug_classes`, `drug_legal_status`, `drug_formulary`,
`products`, `product_ingredients`, `formulary_combinations` (reference data), and `app_users`,
`patients`, `pharmacists`, `pharmacist_domains`, `patient_medications`, `chat_usage`
(accounts). No credential is ever stored: Firebase Auth holds those.

## Severity: single source of truth

Each interaction row's `severity` is derived **once at import time** from
`src/util/severity.js` `severityFromLevel()` (Major → `critical`; Moderate/Minor/Unknown →
`caution`; a pair with no row = `compatible`). The import's SQL `CASE` is *generated* from that
same function. Never reintroduce severity logic elsewhere.
