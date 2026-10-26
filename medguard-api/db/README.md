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
- `db:ddinter-site-harvest` regenerates `db/data/ddinter/site-*` from DDInter's website: one
  request per drug, two seconds apart, about 80 minutes. It resumes after a stop, proves the
  site's level numbers against the files before writing, and writes only when every drug has
  answered.
- `db:rxnorm-presentations` regenerates `db/data/rxnorm-presentations.json` (7,282 RxNav
  requests) when `rxnorm-products.json` changes.
- `db:review-missing` regenerates `db/data/ingredients-reviewed-absent.json` after the
  held-back list changes; run `db:rebuild` again afterwards so the reasons follow it.

`db:contract-brands` retires the old brand pair, `drug_brands` and `drugs.brand_names`
(`db/contract-brand-columns.sql`). It runs once per environment, after the API that reads
products is deployed, and refuses until US and SG products exist.

## What gets loaded

- **2,276 drugs / 295,164 interactions**: 160,235 from all eight DDInter 2.0 files
  (`db/data/ddinter/*.csv`), via `\copy` into a staging table, and 134,929 from DDInter's
  website for the pairs the files lack (`db/data/ddinter/site-*.csv`; a pair it lists at two
  levels is kept at the worse). Each row records its
  `source`; a pair in both keeps the file's row. `drugs.interactions_complete` marks the
  drugs the website answered for (all of them).
- Generic names and ATC classes from RxNorm/RxClass (`db/data/rxnorm-cache.json`).
- Brands, as products: a brand, a country, a source and one or more DDInter drugs. US: 3,304
  from RxNorm's product records (`db/data/rxnorm-products.json`), 532 of them combinations.
  Singapore: 3,018 from HSA, 320 combinations. The Philippines: 19,707 from the FDA register
  (`db/data/phfda-products.json`), 2,737 combinations, on 796 drugs. Each product carries
  its presentations (`product_presentations`: the register's strength and form, a dosage
  form and a route; 35,045 rows). A product whose every presentation states one route maps
  to DDInter's variant for it ("Hydrocortisone (topical)" for a cream; `routeVariant` in
  `db/products.js`). A product with an ingredient MedGuard cannot match to DDInter, or that
  DDInter holds only as several route or form variants and no route decides, is held back:
  stored in `held_back_products` with a truthful reason (4,025), and listed with the
  ingredient in `db/data/ingredients-not-in-ddinter.json`. A presentation also stores its
  strengths, one per ingredient in the register's order (`strengths`, JSONB `[{ drugId,
  strength }]`; `db/strength.js`). It pairs only when the register's strengths number its
  ingredients exactly (the Philippines by position on `+` and `/`, Singapore on `&&`, RxNorm by
  ingredient name) and each reads as a strength; otherwise it is NULL, never a guess. Spacing
  and case are normalised, a number or a unit's value never is, and a zero amount is no
  strength. The Philippine register's order is not reliable for a combination, so one keeps its
  positional pairing only when confirmed (`confirmPairings` in `db/phfda-normalise.js`): a
  Singapore or US product of the same ingredients gives each the same strength, or all its
  strengths are equal. A registration whose strengths the register lists in reverse of its
  ingredients (Saphdecon, DRP-13874) is also left unpaired by `STRENGTH_ORDER_CONTRADICTED`. 30,115 of 35,045 are paired (2026-10-26).
- Aliases. There are 53 drugs with hand-seeded INN/BAN names (`db/data/inn-aliases.json`). The
  PNDF's own names, with their misspellings corrected and each confirmed by RxNorm, are in the
  generated `db/data/pndf-aliases.json`. Together that is 270 names on 223 drugs.
- Singapore products and legal status from HSA (`db/data/hsa-products.csv`).
- Philippine supply classes from the FDA register: prescription drug, over-the-counter or
  household remedy, from single-ingredient registrations only (781 rows on 712 drugs).
- Philippine National Drug Formulary listings (453 drugs, and 47 combinations matched by their
  whole ingredient set), and an ATC class for the few drugs RxClass left unclassified, from
  DOH's September 2026 release (`db/data/pndf-2026-09.xlsx`).

Sources and their terms: [`data/README.md`](./data/README.md).

Tables: `drugs`, `interactions`, `drug_classes`, `drug_legal_status`, `drug_formulary`,
`products`, `product_ingredients`, `product_presentations`, `held_back_products`,
`formulary_combinations` (reference data), and `app_users`,
`patients`, `pharmacists`, `pharmacist_domains`, `patient_medications`, `chat_usage`
(accounts). No credential is ever stored: Firebase Auth holds those.

## Severity: single source of truth

Each interaction row's `severity` is derived **once at import time** from
`src/util/severity.js` `severityFromLevel()` (Major → `critical`; Moderate/Minor/Unknown →
`caution`; a pair with no row = `compatible`). The import's SQL `CASE` is *generated* from that
same function. Never reintroduce severity logic elsewhere.
