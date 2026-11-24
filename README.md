# MedGuard

> The careful pharmacist's second set of eyes.

MedGuard is a drug-interaction reference tool for pharmacists at the dispensing counter. Add the
medicines in hand and it cross-checks every pair against published interaction data, ranking the
findings by severity. A separate, deliberately restricted public view lets anyone check whether two
brand names are the same medicine.

**Every severity value is a fixed lookup against published data (DDInter 2.0), never
model-generated clinical advice.** That invariant is enforced at every layer and surfaced in
the UI.

MedGuard has two tiers. **Professionals** (pharmacists, doctors and nurses whose PRC licence
the administrator has approved, or who sign in with a verified email on a published work
domain) get the interaction checker and Reference chat. **Everyone else** gets a personal
medicine list: the medicines they take, and what the reference data says about taking them
together.

That second tier means MedGuard stores a small amount of health data — a signed-in user's own
medicine list, and nothing else. No name, address, date of birth, national ID, dose,
frequency or prescriber. `DELETE /api/me` erases it. The reference tables (drugs,
interactions, drug classes) hold no personal data at all and are never written at runtime.

## What it does

| Route | Who | What |
|-------|-----|------|
| `/check` | professionals (auth) | Add 2–10 medicines, or paste a prescription and let it fill the list. Every pair is cross-checked and ranked by severity; criticals always shown, cautions folded. Drugs sharing an ATC class are flagged separately as a classification, never as a severity. |
| `/compare` | general public | Enter one or two brand names to see the active ingredient, drug class, and the forms and strengths each comes in, with which strengths the two share. **Identity only — never interactions.** |
| `/dashboard` | any signed-in user | A personal medicine list, cross-checked against itself. Same fixed severity lookup as `/check`, narrower scope: a patient account can only check the medicines it has saved, never an arbitrary set. |
| `/medicines`, `/medicines/:key`, `/brands/:id`, `/formulary` | general public | Every medicine, brand and registered box on record, by country, and the Philippine National Drug Formulary. **Identity only — never interactions.** |
| `/signup` | public | Create an account. It starts as a personal account; professional access is applied for on Account. |
| Reference chat | professionals (auth) | A panel on every page: natural-language enquiry, answered only from the reference lookups. Backed by a Google ADK agent — see [MCP and the agent layer](#mcp-and-the-agent-layer). |
| `/admin` | the administrator | Professional applications, work-email domains, box photos. |
| `/`, `/about`, `/faq`, `/contact`, `/privacy`, `/terms` | public | Content pages. |

## Stack

- **Frontend** (`medguard/`) — Vue 3 + Vuetify SPA (Vite, Pinia), deployed to **Firebase Hosting**. Talks
  to the API over REST, attaching a Firebase ID token.
- **Backend** (`medguard-api/`) — **Fastify 5** + node-postgres REST API. Owns the database and the
  service layer. Deploy target **Cloud Run** (`Dockerfile`).
- **MCP server** (`medguard-mcp/`) — a **standalone deployable**: exposes MedGuard's lookups as MCP
  tools, reading the REST API. No database handle, no credentials of its own.
- **Agent** (`medguard-agent/`) — **Google ADK** (Python) on Gemini, reaching drug data only
  through the MCP server. One `LlmAgent`, one MCP toolset, and two skill loaders that read its
  own instruction files, never drug data.
- **Database** — **PostgreSQL** (db `medguard`, schema `medguard`); Cloud SQL when deployed.
- **Auth** — **Firebase Auth** (email/password and Google); the API's Admin SDK verifies ID
  tokens. There is no Auth emulator: development and production use a real project.
- **Data** — **DDInter 2.0** (2,276 drugs / 295,164 interactions, from all eight ATC category
  files it publishes and its website for the pairs the files lack), names and ATC classes from
  RxNorm/RxClass, and registered products from three countries: the US (RxNorm, with openFDA
  labels), Singapore (HSA) and the Philippines (the FDA register), plus the Philippine National
  Drug Formulary. Each source's terms are in
  [`medguard-api/db/data/README.md`](./medguard-api/db/data/README.md).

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

Requires Node 24+, PostgreSQL and `psql` on your PATH. The data the database is built from is
committed under `medguard-api/db/data/`.

**1. Database + API**

```sh
cd medguard-api
cp .env.example .env          # set DB_*, FIREBASE_PROJECT_ID, MEDGUARD_SERVICE_KEY
psql -U postgres -c "CREATE ROLE medguard_app LOGIN PASSWORD '...'"   # the API's own login
createdb -U postgres medguard
npm install
npm run db:rebuild            # the whole database from the committed inputs, in order
npm start                     # http://localhost:3000
```

**Using only the MCP server?** Stop here and follow
[`medguard-mcp/README.md`](./medguard-mcp/README.md#run-your-own-copy): the service key is all
it needs, with no Firebase project and no website.

**2. Frontend**

```sh
cd medguard
cp .env.example .env          # set VITE_API_BASE_URL + VITE_FIREBASE_* (your Firebase project)
npm install && npm run dev    # http://localhost:5173
```

**3. Sign in.** Create an account on `/signup`, apply for professional access on Account, then
approve it from `medguard-api` with `node db/approve-pharmacist.js <email>`. Open `/check` and add
two medicines: `Warfarin` and `Acetylsalicylic acid` return a critical interaction. `/compare`
needs no sign-in; try `Panadol`.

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

## Licence

The **code** is licensed under the [Apache License 2.0](./LICENSE).

The **data is not**. Everything under `medguard-api/db/data/`, and any database built from it,
keeps the terms of its source, listed in
[`medguard-api/db/data/README.md`](./medguard-api/db/data/README.md). DDInter's interaction data is
**CC BY-NC-SA 4.0**: credit DDInter, **no commercial use**, and share anything derived from it
under the same licence. The Apache licence on the code grants no right to use the data
commercially. RxNorm requires NLM's disclaimer, which the website's About page carries with the
other attributions. See [`NOTICE`](./NOTICE).

## Disclaimer

MedGuard is a reference aid. Severity ratings are fixed lookups against DDInter 2.0, not
clinical advice, and do not replace a pharmacist's professional judgment. Validate against
current references before any real dispensing decision.
