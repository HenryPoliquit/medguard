# MedGuard

> The careful pharmacist's second set of eyes.

MedGuard is a drug-interaction reference tool for pharmacists at the dispensing counter. It
pulls up a patient's record, shows their medication history, and — before a new drug is added
to the regimen — cross-checks it against everything the patient is already taking, flagging
combinations with a color-coded severity rating.

**Every severity value is a fixed lookup against published data (DDInter 2.0), never
model-generated clinical advice.** That invariant is enforced at every layer and surfaced in
the UI.

## Stack

- **Frontend** (`medguard/`) — Vue 3 + Vuetify SPA (Vite, Pinia), deployed to **Vercel**. Talks
  to the API over REST, attaching a Firebase ID token.
- **Backend** (`medguard-api/`) — **Fastify 5** + node-postgres REST API and an MCP server,
  deploy target **Cloud Run** (`Dockerfile`).
- **Database** — local **PostgreSQL** (db `medguard`, schema `medguard`).
- **Auth** — **Firebase Auth**; the API's Admin SDK verifies ID tokens (dev uses the Auth
  emulator).
- **Data** — the **DDInter 2.0** dataset (~1,916 drugs / ~138k interactions), optionally
  enriched with brand/generic names and ATC drug-class tags from RxNorm/RxClass.

Node **20+** required.

## Repository layout

| Path | What |
|------|------|
| [`medguard/`](./medguard) | Frontend SPA — Vue 3, Vite, Vuetify, Pinia, Firebase Auth |
| [`medguard-api/`](./medguard-api) | Fastify 5 REST API + MCP server, Postgres, `db/` import pipeline |
| [`docs/`](./docs) | Project proposal (`.docx`) and the [`audit/`](./docs/audit) reports |

## Quick start

Requires PostgreSQL and `psql` on your PATH, plus the DDInter CSVs under
`medguard-api/db/data/ddinter/` (already in the repo).

**1. Database + API**

```sh
cd medguard-api
cp .env.example .env          # set DB_* (and FIREBASE_* / emulator for auth)
createdb medguard             # or: psql -U postgres -c "CREATE DATABASE medguard;"
npm install
npm run db:setup              # schema -> DDInter import -> demo seed (order matters)
npm run db:enrich             # optional: RxNorm brand/generic + ATC tags (resumable)
npm start                     # http://localhost:3000
```

**2. Frontend**

```sh
cd medguard
cp .env.example .env          # set VITE_API_BASE_URL + VITE_FIREBASE_* (+ emulator URL)
npm install && npm run dev    # http://localhost:5173
```

**3. Local auth (dev)** — the SPA signs in via Firebase. For fully local dev, run the Auth
emulator (needs Java) and point both apps at it:

```sh
firebase emulators:start --only auth --project medguard-dev
# API reads FIREBASE_AUTH_EMULATOR_HOST; frontend reads VITE_AUTH_EMULATOR_URL
```

Create a user in the emulator UI, sign in, then search a sample patient: `JDC2003`, `KCK1995`,
or `RDI1988`.

## Tests

```sh
cd medguard-api && npm test   # node --test (unit + MCP; DB integration auto-skips without a DB)
cd medguard && npm test       # Vitest (Firebase + api mocked)
```

## Security notes

- `.env` files are gitignored; configure secrets from `.env.example`. **Rotate `DB_PASSWORD`**
  on any shared/deployed DB — a weak local password is present and an older one was noted as
  leaked.
- Firebase **web** API keys are public by design (the SPA ships one); this is not a secret.
- The API enforces auth on every route, sets security headers (helmet) and a rate limit, and
  requires an explicit `CORS_ORIGIN` in production.
- See [`docs/audit/`](./docs/audit) for the full security review and open items (notably the
  patient-authorization model).

## Disclaimer

MedGuard is a reference aid. Severity ratings are fixed lookups against DDInter 2.0, not
clinical advice, and do not replace a pharmacist's professional judgment. Validate against
current references before any real dispensing decision.
