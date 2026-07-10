# MedGuard database (legacy backend)

> **Legacy.** The MedGuard frontend is now Supabase-native — see
> [`../../supabase`](../../supabase). This `medguard` schema belongs to the original
> Fastify backend and is retained for self-hosted Postgres setups only.

PostgreSQL. Everything lives in the `medguard` schema.

## Create and seed

```sh
# 1. Create the database (once)
createdb medguard            # or: psql -U postgres -c "CREATE DATABASE medguard;"

# 2. Apply schema, then seed (run from medguard-api/)
psql -d medguard -f db/schema.sql
psql -d medguard -f db/seed.sql
```

Both files are idempotent — safe to re-run. `schema.sql` uses `IF NOT EXISTS`
guards; `seed.sql` uses explicit IDs with `ON CONFLICT … DO UPDATE` and realigns
the identity sequences at the end.

Connection settings come from `medguard-api/.env` (see `.env.example`).

## What gets seeded

- **1 user** — `admin@medguard.local` / `medguard123` (bcrypt-hashed).
- **20 drugs** and a **23-row interaction matrix** with clinical guidance.
- **3 sample patients** (`JDC2003`, `KCK1995`, `RDI1988`) with medication ledgers.

## Tables

`users`, `patients`, `patient_medications`, `drugs`, `drug_interactions`,
`clinical_guidance`. See [`../../docs/data-model.md`](../../docs/data-model.md)
for the full column reference and the severity derivation rule.
