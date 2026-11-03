# MedGuard

> The careful pharmacist's second set of eyes.

MedGuard is a drug-interaction reference tool for pharmacists at the dispensing counter. Add the
medicines in hand and it cross-checks every pair against published interaction data, ranking the
findings by severity. A separate, deliberately restricted public view lets anyone check whether two
brand names are the same medicine.

**Every severity value is a fixed lookup against published data (DDInter 2.0), never
model-generated clinical advice.** That invariant is enforced at every layer and surfaced in
the UI.

MedGuard has two tiers. **Pharmacists** — a verified email on a registered institutional
domain — get the interaction checker and the enquiry agent. **Everyone else** gets a personal
dashboard: the medicines they take, and what the reference data says about taking them
together.

That second tier means MedGuard stores a small amount of health data — a signed-in user's own
medicine list, and nothing else. No name, address, date of birth, national ID, dose,
frequency or prescriber. `DELETE /api/me` erases it. The reference tables (drugs,
interactions, drug classes) hold no personal data at all and are never written at runtime.

## What it does

| Route | Who | What |
|-------|-----|------|
| `/check` | pharmacists (auth) | Add 2–10 medicines, or paste a prescription and let it fill the list. Every pair is cross-checked and ranked by severity; criticals always shown, cautions folded. Drugs sharing an ATC class are flagged separately as a classification, never as a severity. |
| `/compare` | general public | Enter one or two brand names to see the active ingredient, drug class, and the forms and strengths each comes in, with which strengths the two share. **Identity only — never interactions.** |
| `/dashboard` | any signed-in user | A personal medicine list, cross-checked against itself. Same fixed severity lookup as `/check`, narrower scope: a patient account can only check the medicines it has saved, never an arbitrary set. |
| `/signup` | public | Create an account. A verified address on a registered institutional domain grants the pharmacist tier; everything else is a personal account. |
| `/ask` | pharmacists (auth) | Natural-language enquiry, answered only from the reference lookups. Backed by a Google ADK agent — see [Agent layer](#agent-layer). |
| `/`, `/about`, `/contact`, `/privacy`, `/terms` | public | Content pages. |

## Stack

- **Frontend** (`medguard/`) — Vue 3 + Vuetify SPA (Vite, Pinia), deployed to **Firebase Hosting**. Talks
  to the API over REST, attaching a Firebase ID token.
- **Backend** (`medguard-api/`) — **Fastify 5** + node-postgres REST API. Owns the database and the
  service layer. Deploy target **Cloud Run** (`Dockerfile`).
- **MCP server** (`medguard-mcp/`) — a **standalone deployable**: exposes MedGuard's lookups as MCP
  tools, reading the REST API. No database handle, no credentials of its own.
- **Agent** (`medguard-agent/`) — **Google ADK** (Python), reaching data only through the MCP
  server. One `LlmAgent`, one MCP toolset, no local tools.
- **Database** — local **PostgreSQL** (db `medguard`, schema `medguard`).
- **Auth** — **Firebase Auth**; the API's Admin SDK verifies ID tokens (dev uses the Auth
  emulator).
- **Data** — the **DDInter 2.0** dataset (1,939 drugs / 160,235 interactions, from all eight
  ATC category files DDInter publishes), optionally enriched with brand/generic names and ATC
  drug-class tags from RxNorm/RxClass (generic name 98.6%, ATC class 90.4%, brands 73.9%, measured 2026-10-11), plus
  53 seeded INN/BAN aliases so non-US names like `Paracetamol` resolve. The bulk data is
  CC BY-NC-SA 4.0: attribution required, non-commercial only.

Node **24+** required (Node 20 reached end of life on 30 April 2026).

The API's OpenAPI spec is served at `/openapi.json` in every environment; the browsable UI at
`/docs` is a devDependency and appears outside production only.

## Repository layout

| Path | What |
|------|------|
| [`medguard/`](./medguard) | Frontend SPA — Vue 3, Vite, Vuetify, Pinia, Firebase Auth |
| [`medguard-api/`](./medguard-api) | Fastify 5 REST API, Postgres, `db/` import pipeline |
| [`medguard-mcp/`](./medguard-mcp) | Standalone MCP server over the REST API — HTTP + stdio |
| [`medguard-agent/`](./medguard-agent) | Google ADK agent for `/ask` — Python, pytest |
| `docs/` | Project proposal (`.docx`, gitignored) and the [`audit/`](./docs/audit) reports |

## Quick start

Requires PostgreSQL and `psql` on your PATH, plus the DDInter CSVs under
`medguard-api/db/data/ddinter/` (already in the repo).

**1. Database + API**

```sh
cd medguard-api
cp .env.example .env          # set DB_* (and FIREBASE_* / emulator for auth)
createdb medguard             # or: psql -U postgres -c "CREATE DATABASE medguard;"
npm install
npm run db:setup              # schema -> DDInter import (order matters)
npm run db:enrich             # optional: RxNorm brand/generic + ATC tags (resumable)
node db/seed-aliases.js       # INN/BAN aliases, so "Paracetamol" resolves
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

Create a user in the emulator UI, sign in, then open `/check` and add two medicines — `Warfarin`
and `Acetylsalicylic acid` return a critical interaction. `/compare` needs no sign-in; try
`Panadol`.

## MCP and the agent layer

The MCP server is a **separate product** ([`medguard-mcp/`](./medguard-mcp)) — independently
deployable and versionable, usable by any MCP client, not just MedGuard's own agent.

```
ADK agent ──Bearer──▶ medguard-mcp ──same Bearer──▶ medguard-api ──▶ services ──▶ Postgres
Claude Desktop ─────▶ medguard-mcp (stdio) ──env token──▶     ▲
Vue SPA ──Firebase ID token───────────────────────────────────┘
```

`medguard-mcp` gets **no database access and no SQL** — it reads the REST API and relays the
answer. So neither it nor the agent behind it can invent a severity; the guarantee comes from the
topology, not from discipline.

Fastify is the single front door: `POST /api/chat` authenticates the pharmacist and proxies to
`medguard-agent` at `MEDGUARD_AGENT_URL`, so the SPA sees one origin and one auth model. With that
variable unset the route answers `501`, because a missing agent is a deployment state rather than an
error; an unreachable agent answers `502` and says no lookup was performed. Every answer comes back
with the `tool_calls` behind it, and one with none is flagged `grounded: false` and shown as
unverified.

| Tool | Returns |
|------|---------|
| `checkInteraction` | The interaction between exactly two drugs |
| `checkInteractions` | A whole 2–25 drug regimen cross-checked in one call |
| `listInteractionsBySeverity` | Everything one drug interacts with, optionally filtered |
| `getDrugInfo` | One drug's generic/brand names and ATC class — no interaction data |
| `searchDrugs` | Partial or misspelled name → canonical names; identity only |
| `getMedicineRecord` | One medicine's classes, formulary listing, supply class, forms and strengths by country, and any US boxed warning as published |
| `listBrands` | Every brand of one medicine in one country, alphabetical and paged |
| `getProductRecord` | One product's ingredients, each register's record, and a US product's own label |
| `listClassMembers` | The medicines in an ATC class or prefix, optionally in one country |
| `listMedicines` | The medicines in a body system, by letter or by country, alphabetical and paged |

All ten are read-only lookups, annotated `readOnlyHint`. They distinguish *"no known interaction"*
(a finding from the data) from *"not in the reference data"* (no lookup happened) from an
unreachable API (a failure), and none may be presented as any of the others — a model relays
whichever word it is handed.

**Auth is pass-through.** `medguard-mcp` holds no credentials: it forwards the caller's
`Authorization` header to the API, so every upstream call is attributed to whoever made the MCP
request. The API accepts a Firebase ID token or a long-lived `MEDGUARD_SERVICE_KEY`. That key is
static because ADK built its toolset synchronously and could not refresh MCP headers, so a 1-hour
token would go stale. ADK has since added a per-session `header_provider`; forwarding the
pharmacist's own token end to end is future work, not a pending chore. See
[`docs/audit/archive/infra-docs.md`](./docs/audit/archive/infra-docs.md).

Verified over real HTTP (`medguard-mcp/test/http.test.js`) and cross-checked against the Python MCP
client that ADK uses, through both hops against the live database.

## Tests

```sh
cd medguard-api   && npm test   # node --test (DB integration auto-skips without a DB)
cd medguard-mcp   && npm test   # node --test (tools stubbed + real-HTTP against a fake API)
cd medguard-agent && pytest -q  # structural invariants; calls no model
cd medguard       && npm test   # Vitest (Firebase + api mocked)
```

All four run in CI on every push and PR ([`.github/workflows/test.yml`](./.github/workflows/test.yml)) —
no database or secrets needed.

## Security notes

- `.env` files are gitignored; configure secrets from `.env.example`. The **deployed** DB
  password was rotated and lives only in Secret Manager (`medguard-db-password`); the local
  `.env` still holds a weak development password, which is fine for `.local-pg/` and must not
  be reused anywhere shared.
- Firebase **web** API keys are public by design (the SPA ships one); this is not a secret.
- Every route except `/api/public/*` and `/health` requires a verified Firebase ID token. The API
  sets security headers (helmet), rate-limits globally and more strictly on the public routes,
  trusts the proxy so those limits key on the real client IP, and requires an explicit
  `CORS_ORIGIN` in production.
- The public routes serve drug **identity only** and never touch the interactions table.
- `npm audit` currently reports advisories in transitive dependencies of both packages; see
  [`docs/audit/archive/infra-docs.md`](./docs/audit/archive/infra-docs.md) before deploying.
- See [`docs/audit/`](./docs/audit) for the full review and open items.

## Disclaimer

MedGuard is a reference aid. Severity ratings are fixed lookups against DDInter 2.0, not
clinical advice, and do not replace a pharmacist's professional judgment. Validate against
current references before any real dispensing decision.
