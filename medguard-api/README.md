# medguard-api

The MedGuard backend: a **Fastify 5 + node-postgres** REST API and **MCP** server over a
local **PostgreSQL** database, secured with **Firebase Authentication**. This is the API the
`medguard/` frontend talks to (via `VITE_API_BASE_URL`, default `http://localhost:3000`).
Deploy target is **Cloud Run** (`Dockerfile`).

> Supabase is fully retired. There is no `users` table and no patient data — MedGuard is a
> drug-interaction **reference tool**, not a records system.

## What it is

A small API over the `medguard` Postgres schema (`drugs`, `interactions`, `drug_classes`).
Severity is a **fixed lookup** derived once at import time from `src/util/severity.js`
(Major → critical; Moderate/Minor/Unknown → caution; absence of a pair → compatible) — never
generated. REST routes, the MCP tools, and the (deferred) chat endpoint all call the same
service layer (`src/services/{drugs,interactions,classes}.js`), the single source of truth.

Endpoints:
- `GET /api/drugs`, `GET/POST /api/interactions/*`, `GET /api/classes/*` — authenticated.
- `GET /api/public/drugs[/:name]` — the only **unauthenticated** routes; drug identity only
  (name/generic/brand/class), never interactions, with a stricter rate limit.
- `POST /api/chat` — **deferred**, returns `501` (grounded AI enquiry; LLM provider TBD).
- `POST /mcp` — MCP tool interface over the same services.
- `GET /health` — checks DB connectivity.

## Run it

```sh
# 1. Database (Postgres, `psql` on PATH)
createdb medguard
npm run db:setup              # schema -> DDInter import (see db/README.md)
npm run db:enrich             # optional: RxNorm brand/generic + ATC class tags (resumable)

# 2. API
cp .env.example .env          # set DB_* and FIREBASE_* (see below)
npm install
npm run dev                   # http://localhost:3000
npm test                      # node:test — unit + MCP + DB integration (auto-skips w/o DB)
```

## Auth (dev)

Routes verify Firebase ID tokens via the Admin SDK. For local development, run the Firebase
**Auth emulator** (needs Java) and point the API at it:

```sh
firebase emulators:start --only auth --project medguard-dev
# .env: FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099  FIREBASE_PROJECT_ID=medguard-dev
```

The emulator has no seeded users — create one via the Emulator UI (http://127.0.0.1:4000) or
its signup REST endpoint. In production, provide `GOOGLE_APPLICATION_CREDENTIALS` instead; the
emulator host must never be set in production (it accepts forged tokens).

## Layout

```
src/
├── app.js            Fastify instance: plugins + routes
├── config/index.js   env-driven config
├── db/index.js       pg Pool (fastify.pg)
├── plugins/auth.js   Firebase token verification + authenticate preHandler
├── services/         drugs · interactions · classes (the ONE source of SQL)
├── routes/           auth · drugs · interactions · classes · public · chat · mcp
├── mcp/server.js     MCP tools over the services
└── util/severity.js  severity derivation (single source of truth)
db/                    schema.sql · import-ddinter.js · enrich-rxnorm.js
test/                  node:test (pg mocked; integration skips without a DB)
```

## Notes

- The local Postgres password lives in `.env` (gitignored); rotate any leaked/shared credential
  before deploying.
- Keep logic in the service layer, not the routes — REST, MCP, and chat must stay consistent.
