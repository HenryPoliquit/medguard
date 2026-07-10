# MedGuard

> The careful pharmacist's second set of eyes.

MedGuard is a web application for pharmacists at the dispensing counter. It pulls up a
patient's record, shows their medication history, and — before a new drug is added to the
regimen — cross-checks it against everything the patient is already taking, flagging
dangerous combinations with a clear, color-coded severity rating.

![MedGuard dashboard](./docs/assets/dashboard.png)

**Stack:** Vue 3 SPA on **Vercel** → **Supabase** (Auth + Postgres + RLS + an interaction
RPC). The frontend talks to Supabase directly via `@supabase/supabase-js`; there is no
API server in the request path.

## Repository layout

| Path | What |
|------|------|
| [`medguard/`](./medguard) | Frontend SPA — Vue 3, Vite, Vuetify, Pinia, supabase-js |
| [`supabase/`](./supabase) | Supabase data layer — schema, RLS, grants, `check_interactions` RPC, seed |
| [`docs/`](./docs) | Full documentation (see below) |
| [`medguard-api/`](./medguard-api) | **Legacy** Fastify + Postgres REST backend (no longer used) |

## Quick start

1. **Supabase** — create a project, then in the SQL Editor run
   [`supabase/setup.sql`](./supabase/setup.sql) and [`supabase/seed.sql`](./supabase/seed.sql).
   Add an auth user `admin@medguard.local` / `medguard123` (Auto Confirm on). Copy the
   Project URL + anon key.
2. **Frontend**
   ```sh
   cd medguard
   cp .env.example .env        # set VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY
   npm install && npm run dev  # http://localhost:5173
   ```

Sign in with the seeded account, then search a sample patient: `JDC2003`, `KCK1995`, or
`RDI1988`.

Full instructions: [docs/setup.md](./docs/setup.md) · Deploy: [docs/deployment.md](./docs/deployment.md).

## Documentation

- [Overview](./docs/overview.md) — purpose, problem, features
- [User guide](./docs/user-guide.md) — for pharmacists
- [Architecture](./docs/architecture.md) — Supabase-native design & request flow
- [Data model](./docs/data-model.md) — tables, columns, severity rule
- [Setup](./docs/setup.md) — run the SPA against Supabase locally
- [Deployment](./docs/deployment.md) — Supabase + Vercel
- [API reference](./docs/api-reference.md) — the legacy Fastify API

## Tests

```sh
cd medguard && npm test       # Vitest (supabase client mocked)
cd medguard-api && npm test   # legacy backend — node --test (mocked pg)
```

## Security note

The anon/publishable Supabase key is safe in the browser (RLS enforces access); never ship
the `service_role` key. A real Postgres password was previously committed in
`medguard-api/.env` — **rotate it.** `.env` files are gitignored; configure secrets from
`.env.example`.

## Disclaimer

The bundled interaction dataset is illustrative demo data, **not** a validated clinical
reference. Do not use MedGuard for real dispensing decisions.
