# medguard-api

The MedGuard backend: a **Fastify 5 + node-postgres** REST API over a **PostgreSQL** database,
with sign-in verified through **Firebase Authentication**. The website (`../medguard`), the MCP
server (`../medguard-mcp`) and the agent behind it all read MedGuard's data through this API; none
of them has a database handle. Deployed on Cloud Run (`Dockerfile`).

> **Two kinds of data live here.** The reference tables (drugs, interactions, classes, products,
> formulary) are built from published sources by `db/` and are never written at runtime; the
> API's own database login cannot write them (`db/grants.sql`). The account tables hold a
> signed-in user's own medicine list, which is health data, and nothing about anyone else.
> `DELETE /api/me` erases an account and everything cascades with it.

## What it is

Severity is a **fixed lookup**, derived once at import time by `severityFromLevel()` in
`src/util/severity.js` from DDInter's published level, never generated. The services in
`src/services/` hold all the SQL and are the one source of truth; the routes in `src/routes/` are
the only callers.

Routes, in outline (the full, generated spec is served at `/openapi.json`; the browsable UI at
`/docs` appears outside production only):

- `GET /api/drugs`, `GET|POST /api/interactions/*`, `GET /api/classes/*`: the reference lookups, for
  a professional account or the service key.
- `GET /api/public/*`: the only unauthenticated data routes (drugs, products, medicines, the
  formulary, held-back products, photos). **Identity only, never interactions**, with a stricter
  rate limit.
- `/api/auth/me`, `/api/me/*`: the signed-in account, its medicine list and its photos.
- `/api/admin/*`: the administrator's pages (applications, email domains, box photos).
- `POST /api/chat`: proxies to the agent at `MEDGUARD_AGENT_URL`; `501` when that is unset.
- `GET /health`: checks the database.

## Run it

You need Node 24+, PostgreSQL and `psql` on your PATH.

```sh
npm install
cp .env.example .env                # DB_*, FIREBASE_PROJECT_ID, MEDGUARD_SERVICE_KEY (see the file)

# The API's own least-privileged login, once per database server
psql -U postgres -c "CREATE ROLE medguard_app LOGIN PASSWORD '...'"
createdb -U postgres medguard

npm run db:rebuild                  # the whole database from the committed inputs, in order
npm start                           # http://localhost:3000
npm test                            # node:test; the DB integration tests skip without DB_NAME
```

`db:rebuild` reads only files committed under `db/data/` and needs the network only for RxNav
lookups its cache does not hold. The harvests that regenerate those files are separate scripts and
never run inside it; `db/CLAUDE.md` describes each one and each source's rules.

## Auth

- **Firebase ID tokens.** The API verifies them against `FIREBASE_PROJECT_ID` with Google's public
  certificates, so no credential file is needed. There is no Auth emulator: development and
  production verify against a real project. To run your own copy with sign-in, create your own
  Firebase project with email/password enabled.
- **The service key.** `MEDGUARD_SERVICE_KEY` lets a non-browser client (the MCP server, the agent)
  call the reference lookups with `Authorization: Bearer <key>`. It is not honoured on the account,
  chat or admin routes. To use MedGuard only through MCP on your own machine, this is all you need;
  see [`../medguard-mcp/README.md`](../medguard-mcp/README.md).

## Layout

```
src/
├── app.js           Fastify instance: plugins + routes
├── config/          env-driven config
├── db/index.js      the pg Pool (fastify.pg)
├── plugins/         auth, the error envelope, body trimming
├── services/        all the SQL (the one source of truth)
├── routes/          REST routes, one file per area
└── util/severity.js severity derivation
db/                  schema.sql, grants.sql, the importers and harvests, data/
test/                node:test
```

## Data and licence

The code is Apache-2.0 ([`../LICENSE`](../LICENSE)). The data under `db/data/` keeps each source's
own terms, listed in [`db/data/README.md`](./db/data/README.md); DDInter's interaction data is
CC BY-NC-SA 4.0, so any database built from it may not be used commercially. See
[`../NOTICE`](../NOTICE).
