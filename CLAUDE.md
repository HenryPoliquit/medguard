# MedGuard

Pharmacist-facing **drug-interaction reference tool**. Core framing (a hard requirement, reinforced in the UI — not a footer): every severity value is a **fixed lookup against published data, never model-generated clinical advice**. Keep this in mind at every layer.

## Repository layout

- `medguard/` — Vue 3 + Vuetify SPA (Vite). Hand-built **"Apothecary Editorial"** design; **preserve its identity** (don't swap it for generic defaults). Design tokens in `src/assets/medguard.css` + theme in `src/plugins/vuetify.js` (keep the two in sync). Reuse via `src/config/{site,severity}.js`, `src/composables/`, design tokens (colour/`--tint-*`/`--font-*`) + shared classes (`.paper-card`, `.btn-*`, `.editorial-input`, `.field-label`, `.error-strip`) in `medguard.css`, and shared editorial components (`EditorialHeader`, `ReferenceNote`, `SeverityBlock`, `DrugSearchField`, `EditorialEmptyState`) rather than duplicating values/markup.
- `medguard-api/` — Fastify 5 + node-postgres REST API + MCP server. Deploy target: **Cloud Run** (`Dockerfile`).
- `docs/` — `MedGuard_Project_Proposal.docx` + the sample template + `assets/` screenshots.

## Stack

Local **Postgres** (db `medguard`, schema `medguard`) · **Firebase Auth** (Admin SDK verifies ID tokens; dev uses the Auth emulator) · **DDInter 2.0** dataset (1,916 drugs / 138,628 interactions) enriched via **RxNorm/RxClass**. Node **20+** required (Fastify 5). Supabase is fully retired.

## Commands

Backend (`cd medguard-api`, reads `.env`):
- `npm test` — node:test suite (unit + MCP + DB integration; integration auto-skips if no DB).
- `npm run db:setup` — schema → DDInter import (order matters).
- `npm run db:enrich` — best-effort RxNorm brand/generic + ATC class enrichment (resumable).
- `npm start` — run the API (`PORT`, `0.0.0.0`).

Frontend (`cd medguard`):
- `npm run dev` · `npm run test` (vitest) · `npm run build`.

Local auth (dev): `firebase emulators:start --only auth --project medguard-dev` (needs Java). Frontend + API read `FIREBASE_AUTH_EMULATOR_HOST` / `VITE_AUTH_EMULATOR_URL`.

## Architecture (each layer depends only on the one below)

1. **Data** — `db/schema.sql` (`drugs`, `interactions`, `drug_classes`). Import via Postgres `\copy` in `db/import-ddinter.js` (no CSV dependency). No patient data: MedGuard is a drug-interaction reference tool, not a records system.
2. **Severity — single source of truth**: `src/util/severity.js` `severityFromLevel()` (Major→critical; Moderate/Minor/Unknown→caution; absence→compatible). The import's SQL `CASE` is *generated* from it. Do **not** reintroduce severity logic anywhere else.
3. **Services** (`src/services/{drugs,interactions,classes}.js`) own all SQL and are the ONE source of truth. REST routes (`src/routes/*`), MCP tools (`src/mcp/server.js`, `POST /mcp`), and the chat endpoint all call these — never duplicate their logic. The **public** routes (`src/routes/public.js`, `GET /api/public/drugs[/:name]`) are the ONLY unauthenticated data endpoints: they serve drug identity only (name/generic/brand/class via the drugs service, `getPublicDrug`), never the interactions table, and carry a stricter per-route rate limit. Keep them interaction-free. Cross-cutting route plumbing is shared, not copied per handler: `src/plugins/errorHandler.js` (one `setErrorHandler` → the `{ success:false, error }` envelope, preserving 4xx codes), shared query/param schemas in `src/routes/schemas.js`, and the node-postgres pool options in `src/config/db.js` (`poolConfig()`, reused by `src/db`, `db/enrich-rxnorm.js`, and the integration test).
4. **Auth** — `src/plugins/auth.js` verifies Firebase ID tokens.
5. **Chat** (`POST /api/chat`) — **deferred**, returns `501`. Will call the MCP tools and answer only from their output; LLM provider not yet chosen.
6. **Frontend** — Pinia stores (`src/stores/store.js`) call `src/util/api.js` (fetch + Firebase token); interaction lookups resolve brand/generic/case via the backend. Routes (`src/router`): public `/`, `/login`, `/compare`, `/about`, `/contact`, `/privacy`, `/terms`; auth-gated `/check`, `/ask` (each route sets the browser `<title>`). `/check` (`views/InteractionsView.vue`) is the **pharmacist** interaction checker: add drugs (brand/generic search via `composables/useDrugSearch.js`) and it cross-checks every pair through the authenticated `POST /api/interactions/check`, rendering ranked severity via `SeverityBlock` + a summary header. `/compare` (`views/CompareView.vue`) is the **general-public** brand-comparison view: it calls the unauthenticated `/api/public/drugs` (via `composables/usePublicDrugProfile.js`, which wraps the shared `useDrugSearch` factory) and shows identity only (generic/class/equivalent brands + a same-medicine/same-class/different verdict), never interactions. Reuse layer: `src/config/site.js` (metadata, nav, footer links, `DISCLAIMER` + `PUBLIC_DISCLAIMER`), `src/config/severity.js` (severity **display** map — icon/label/colour; mirrors but never re-derives the backend severity *value*), `src/composables/{useEditorialDate,useDrugSearch,usePublicDrugProfile}.js` (`useDrugSearch` is one endpoint-parametrised factory: `useDrugSearch({ endpoint, limit })`; shared debounce in `src/util/debounce.js`). SEO: `public/sitemap.xml` + `public/robots.txt`.

Categorical features shipped: **brand↔generic resolution** and **drug-class (ATC) tags** (from RxNorm/RxClass).

## Conventions & gotchas

- Local Postgres password is in `medguard-api/.env` (gitignored). An **old leaked password must be rotated** on any shared/deployed DB.
- Firebase project + service account, GCP/Cloud Run deploy, and the chat LLM provider are **pending real credentials/decisions** — ask before wiring them.
- When adding a data surface, extend the service layer, not the routes — keep the single-source-of-truth invariant.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

graphify is a **dev tool only — NOT a runtime dependency** of `medguard/` or `medguard-api/`. Installed globally via pipx: PyPI package **`graphifyy`** (double-y; other `graphify*` packages are NOT affiliated). To include the Postgres schema in the graph it needs the SQL extra: `pipx install --force "graphifyy[sql]"`. `graphify-out/` is regenerable output — gitignore it if this becomes a git repo. The PreToolUse hooks in `.claude/settings.json` use an absolute Windows path to `graphify.exe`; adjust if run on another machine.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost). The PreToolUse hook does this automatically, but run it manually after large refactors.
- **Also keep this CLAUDE.md current:** when a change adds/removes files, REST routes, service functions, MCP tools, or DB tables/columns, update the affected hand-written sections above (Repository layout / Stack / Commands / Architecture). The graph hook refreshes graphify-out/, not this prose — a stale CLAUDE.md misleads every future agent.
