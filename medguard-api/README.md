# medguard-api (legacy REST backend)

> **Legacy / optional.** MedGuard is now **Supabase-native** — the frontend talks directly
> to Supabase (Auth + PostgREST + the `check_interactions` RPC). This Fastify + PostgreSQL
> server is **no longer used by the frontend**. It's kept for reference and for anyone who
> wants to run MedGuard against self-hosted Postgres instead of Supabase.
>
> Canonical data layer: [`../supabase`](../supabase) · Deploy: [`../docs/deployment.md`](../docs/deployment.md)

## What it is

A small Fastify API over PostgreSQL with JWT auth (bcrypt), exposing patient, drug, and
interaction endpoints. Data model lives in the `medguard` schema and mirrors the Supabase
one, **plus** a `users` table (Supabase Auth replaces that in the canonical setup).

Full endpoint docs: [`../docs/api-reference.md`](../docs/api-reference.md).

## Run it (self-hosted Postgres)

```sh
# 1. Database
psql -U postgres -c "CREATE DATABASE medguard;"
psql -U postgres -d medguard -f db/schema.sql -f db/seed.sql

# 2. API
cp .env.example .env          # set DB_PASSWORD + JWT_SECRET
npm install
npm run dev                   # http://localhost:3000
npm test                      # node --test (pg mocked)
```

Seeded login: `admin@medguard.local` / `medguard123`.

To point the frontend back at this API instead of Supabase you'd need to restore the
fetch-based stores (`src/util/api.js` + `store.js` from before the Supabase migration);
the current `medguard/` is wired to supabase-js.

## Layout

```
src/
├── app.js            Fastify instance: plugins + routes
├── config/index.js   env-driven config
├── db/index.js        pg Pool (fastify.pg)
├── plugins/auth.js    JWT + authenticate preHandler
├── routes/            auth · drugs · patients · interactions
└── util/severity.js   severity derivation
db/                    schema.sql · seed.sql
test/                  node --test (mocked pg)
```
