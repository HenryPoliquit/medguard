# MedGuard

Pharmacist-facing **drug-interaction reference tool**. Core framing (a hard requirement, reinforced in the UI — not a footer): every severity value is a **fixed lookup against published data, never model-generated clinical advice**. Keep this in mind at every layer.

## Repository layout

- `medguard/` — Vue 3 + Vuetify SPA (Vite). Hand-built **"Apothecary Editorial"** design; **preserve its identity** (don't swap it for generic defaults). Design tokens in `src/assets/medguard.css` + theme in `src/plugins/vuetify.js` (keep the two in sync). Reuse via `src/config/{site,severity}.js`, `src/composables/`, design tokens (colour/`--tint-*`/`--font-*`) + shared classes (`.paper-card`, `.btn-*`, `.editorial-input`, `.field-label`, `.error-strip`) in `medguard.css`, and shared editorial components (`EditorialHeader`, `ReferenceNote`, `SeverityBlock`, `DrugSearchField`, `EditorialEmptyState`) rather than duplicating values/markup.
- `medguard-api/` — Fastify 5 + node-postgres REST API. Owns the DB and the service layer. Deploy target: **Cloud Run** (`Dockerfile`). Has **no** MCP server; that moved out.
- `medguard-mcp/` — **standalone MCP server**, its own deployable and its own product. Plain Node (`@modelcontextprotocol/sdk` + `zod`, no framework). Reads the API over REST — no DB handle, no SQL, no credentials of its own. Streamable HTTP (`bin/http.js`) + stdio (`bin/stdio.js`). See Architecture §5.
- `medguard-agent/` — **planned, not yet built.** Python **Google ADK** agent behind `POST /api/chat`. Reaches data ONLY through `medguard-mcp`'s tools.
- `docs/` — the proposal `.docx` files (gitignored via `docs/*`) + `progress-tracker.md` + `proposal-plan.md`; `docs/audit/` is the one subtree that IS version-controlled (re-included by `!docs/audit/`).

## Stack

Local **Postgres** (db `medguard`, schema `medguard`) · **Firebase Auth** (Admin SDK verifies ID tokens; dev uses the Auth emulator) · **DDInter 2.0** dataset (1,916 drugs / 138,628 interactions) enriched via **RxNorm/RxClass** (96.6% resolved) · agent layer: **Google ADK** (Python) on **Gemini**, deployed to **Vertex AI Agent Engine** or Cloud Run. Node **20+** required (Fastify 5). Supabase is fully retired.

## Commands

Backend (`cd medguard-api`, reads `.env`):
- `npm test` — node:test suite (unit + MCP + DB integration; integration auto-skips if no DB).
- `npm run db:setup` — schema → DDInter import (order matters).
- `npm run db:enrich` — best-effort RxNorm brand/generic + ATC class enrichment (resumable).
- `npm start` — run the API (`PORT`, `0.0.0.0`).

Frontend (`cd medguard`):
- `npm run dev` · `npm run test` (vitest) · `npm run build`.
- Lint in CI is `npx eslint .`, **not** `npm run lint` — that script hardcodes `--fix` and would rewrite files instead of failing.

MCP server (`cd medguard-mcp`, reads `.env`):
- `npm test` — node:test (tools over an in-memory transport + a real-HTTP suite against a fake API).
- `npm start` — streamable HTTP on `PORT` (default 3001), `POST /mcp`. Needs `MEDGUARD_API_URL`.
- `npm run start:stdio` — stdio transport; also needs `MEDGUARD_TOKEN`.

Agent (`cd medguard-agent`) — once it exists: `adk run .` (local) · `adk web` (dev UI) · `pytest`. Deploy via the `vertex-adk-agent-engine-deploy` skill, which carries the undocumented Agent Engine failure modes. For wiring it to `medguard-mcp`, use the `adk-mcp-integration` skill.

CI: `.github/workflows/test.yml` runs all three suites + lint + build on push/PR. Needs no DB and no secrets — the DB integration tests auto-skip when `DB_NAME` is unset, and the MCP tests stub their upstream.

Local auth (dev): `firebase emulators:start --only auth --project medguard-dev` (needs Java). Frontend + API read `FIREBASE_AUTH_EMULATOR_HOST` / `VITE_AUTH_EMULATOR_URL`.

## Architecture (each layer depends only on the one below)

1. **Data** — `db/schema.sql` (`drugs`, `interactions`, `drug_classes`). Import via Postgres `\copy` in `db/import-ddinter.js` (no CSV dependency). No patient data: MedGuard is a drug-interaction reference tool, not a records system.
2. **Severity — single source of truth**: `src/util/severity.js` `severityFromLevel()` (Major→critical; Moderate/Minor/Unknown→caution; absence→compatible). The import's SQL `CASE` is *generated* from it. Do **not** reintroduce severity logic anywhere else.
3. **Services** (`src/services/{drugs,interactions,classes}.js`) own all SQL and are the ONE source of truth. Only the REST routes (`src/routes/*`) call them in-process; everything else — the SPA, `medguard-mcp`, the agent — reaches them **through REST**. Never duplicate their logic and never give another package a DB handle. **Unresolved names are reported, never swallowed**: `resolveDrugIds()` returns `{ ids, unresolved }` and `checkInteractions`/`checkPair`/`listForDrug` all return `{ interactions|interaction, unresolved }`. "Not in the reference data" and "no known interaction" are opposite clinical answers, so no layer may collapse them — the REST envelope carries `unresolved`, `GET /api/interactions/:drug` 404s on it, the MCP tools say *not in the reference data* and never the word "compatible", and `/check` suppresses its all-clear panel. Preserve this in anything new that resolves a drug name. The **public** routes (`src/routes/public.js`, `GET /api/public/drugs[/:name]`) are the ONLY unauthenticated data endpoints: they serve drug identity only (name/generic/brand/class via the drugs service, `getPublicDrug`), never the interactions table, and carry a stricter per-route rate limit. Keep them interaction-free. Cross-cutting route plumbing is shared, not copied per handler: `src/plugins/errorHandler.js` (one `setErrorHandler` → the `{ success:false, error }` envelope, preserving 4xx codes), shared query/param schemas in `src/routes/schemas.js`, and the node-postgres pool options in `src/config/db.js` (`poolConfig()`, reused by `src/db`, `db/enrich-rxnorm.js`, and the integration test).
4. **Auth** — `src/plugins/auth.js`. Two decorators: `authenticate` (Firebase ID token only; used by `/api/auth/me` and `/api/chat`) and `authenticateClient` (Firebase **or** `MEDGUARD_SERVICE_KEY`, constant-time compared; used by the reference-data routes `drugs`/`interactions`/`classes`). Unset key ⇒ the service path doesn't exist; it never fails open.
5. **MCP** — `medguard-mcp/`, a **separate deployable and a product in its own right**. Topology:

   ```
   ADK agent ──Bearer──▶ medguard-mcp ──same Bearer──▶ medguard-api ──▶ services ──▶ Postgres
   Claude Desktop ─────▶ medguard-mcp (stdio) ──env token──▶     ▲
   Vue SPA ──Firebase ID token───────────────────────────────────┘
   ```

   Why it is separate: so it can be deployed, versioned, and sold independently. The network hop is what buys that boundary — it is not accidental, and collapsing it back into the API would undo the product.

   Non-negotiables:
   - **`medguard-mcp` holds no DB handle, no SQL, and no credentials.** It forwards the caller's `Authorization` header to the API and relays what comes back. This is what makes "never model-generated severity" a property of the topology rather than a rule to remember — there is no code path there that could produce a severity. **If you ever find yourself computing, defaulting, or re-mapping a severity in that package, the change belongs in the API's service layer instead.**
   - **The two negatives stay distinct across both hops.** "No known interaction" is a finding; "not in the reference data" means no lookup happened; an unreachable API is a failure. None may render as the others — a model relays whichever word it is handed. The API's 404 on `/api/interactions/:drug` is the not-in-data answer, not an error.
   - **Answer only from tool output.** No clinical reasoning on top, no severity inferred, no combination assessed that wasn't looked up.

   **Tools** (`medguard-mcp/src/server.js`, all read-only, all annotated `readOnlyHint` + `title`): `checkInteraction` (a pair), `checkInteractions` (a 2–25 drug regimen in one call — prefer this over fanning out pairwise), `listInteractionsBySeverity` (everything one drug hits), `getDrugInfo` (identity + ATC class), `searchDrugs` (partial/misspelled name → canonical name; the recovery path when a lookup reports "not in the reference data"). Each is a projection of one REST endpoint. Descriptions deliberately cross-reference their siblings — a model picking `listInteractionsBySeverity` when it wanted `checkInteractions` is the predictable failure.

   **Credentials.** Pass-through: the MCP holds none. A Google ADK agent presents `MEDGUARD_SERVICE_KEY`, which the API's `authenticateClient` accepts. Why a long-lived key when a rotating token is normally better: ADK builds its `MCPToolset` **synchronously** for Agent Engine / Cloud Run deployment and has **no hook to refresh** the headers it was constructed with ([adk-python#2759](https://github.com/google/adk-python/issues/2759)), so a 1-hour token goes stale with no supported renewal. Treat it as a secret; revisit if ADK ships a token-provider hook. On stdio there is no inbound header, so the local user's own credential comes from `MEDGUARD_TOKEN`.

6. **Agent / chat** (`POST /api/chat`) — currently returns `501`. Framework decided: **Google ADK** (Python), in `medguard-agent/`, on Gemini. Fastify stays the single front door: `/api/chat` proxies to the agent, so the SPA sees one origin, one CORS policy, one auth model. The agent's only data path is `medguard-mcp`. Do not bolt an LLM onto the severity path or let one write to `interactions`.
7. **Frontend** — Pinia stores (`src/stores/store.js`) call `src/util/api.js` (fetch + Firebase token); interaction lookups resolve brand/generic/case via the backend. Routes (`src/router`): public `/`, `/login`, `/compare`, `/about`, `/contact`, `/privacy`, `/terms`; auth-gated `/check`, `/ask` (each route sets the browser `<title>`). `/check` (`views/InteractionsView.vue`) is the **pharmacist** interaction checker: add drugs (brand/generic search via `composables/useDrugSearch.js`) and it cross-checks every pair through the authenticated `POST /api/interactions/check`, rendering ranked severity via `SeverityBlock` + a summary header. `/compare` (`views/CompareView.vue`) is the **general-public** brand-comparison view: it calls the unauthenticated `/api/public/drugs` (via `composables/usePublicDrugProfile.js`, which wraps the shared `useDrugSearch` factory) and shows identity only (generic/class/equivalent brands + a same-medicine/same-class/different verdict), never interactions. Reuse layer: `src/config/site.js` (metadata, nav, footer links, `DISCLAIMER` + `PUBLIC_DISCLAIMER`), `src/config/severity.js` (severity **display** map — icon/label/colour; mirrors but never re-derives the backend severity *value*), `src/composables/{useEditorialDate,useDrugSearch,usePublicDrugProfile}.js` (`useDrugSearch` is one endpoint-parametrised factory: `useDrugSearch({ endpoint, limit })`; shared debounce in `src/util/debounce.js`). Pure decisions live outside components so they can be tested without mounting — `usePublicDrugProfile.js` exports `nameOf` and `verdictFor(a, b)` (Compare's same-medicine/same-class/different call), mirroring how `config/severity.js` exports `severityFor`/`severityRank`. SEO: `public/sitemap.xml` + `public/robots.txt`.

Categorical features shipped: **brand↔generic resolution** and **drug-class (ATC) tags** (from RxNorm/RxClass).

## Conventions & gotchas

- Local Postgres password is in `medguard-api/.env` (gitignored). An **old leaked password must be rotated** on any shared/deployed DB.
- Firebase project + service account, GCP/Cloud Run deploy, and the Gemini model choice are **pending real credentials/decisions** — ask before wiring them. (Decided already: the agent framework is Google ADK; the MCP server is its own package; agent auth is a static `MEDGUARD_SERVICE_KEY` — see Architecture §5.)
- **The MCP is a separate product, not an implementation detail.** Don't fold `medguard-mcp` back into the API for convenience, don't give it a DB handle, and don't add a second MCP implementation inside `medguard-api` — that duplication is exactly what the split removed.
- `medguard-mcp` is verified over **real HTTP**, not just in-memory: `test/server.test.js` (in-memory, stubbed REST client) covers the tools; `test/http.test.js` stands up the server *and* a fake MedGuard API on real ports. Keep both — they cover different things. Python-client interop (the one ADK uses) was confirmed against the live stack; that client is POST-only, and `GET /mcp` answers 405.
- The stateless transport (`sessionIdGenerator: undefined`) builds a **fresh `McpServer` per POST**. That is deliberate and proven; don't add per-session state to `buildMcpServer`, it will not survive the next request.
- When adding a data surface, extend the service layer and expose it via REST — `medguard-mcp` consumes REST, so a tool with no endpoint behind it has nowhere to get data.
- **Tool output is charged to the agent's context, so REST does the trimming.** `GET /api/interactions/:drug` is paged (`limit` default 20 / max 200, `offset`) and returns `total` + `counts` so a caller can ask "how many, and how bad?" without fetching rows; each row names only the OTHER drug, since the queried one is implicit. That took `listInteractionsBySeverity('Warfarin')` from ~49,700 tokens to ~890. Don't add an unbounded list endpoint.
- `ORDER BY i.severity` is **wrong** — `'caution' < 'critical'` alphabetically, so it buries criticals. Order most-severe-first explicitly (`ORDER BY (i.severity = 'critical') DESC`). Harmless before paging; hides every critical after it.
- **A capped result must say it is capped.** Silent truncation reads to a model as a complete answer. `listInteractionsBySeverity` states `Showing N of TOTAL` and the offset for more.
- Assume **both** `content` and `structuredContent` are billed: MCP clients disagree about which they forward to the model (Claude Code reads only `structuredContent`, Claude Desktop only `content`). So both must carry the answer, and neither may balloon.
- `mechanism` is **not projected** — NULL on all 138,628 rows. The DB column stays; re-add to `INTERACTION_COLS` if mechanism data is ever sourced.
- `POST /api/interactions/check` keeps its two-sided row shape: the SPA's `SeverityBlock.vue` renders `drug_1/2` and `class_atc/name_1/2`. Only `/api/interactions/:drug` was reshaped, and only the MCP consumes it.
- There is deliberately **no pairwise interaction function** in the service layer. A pair is `checkInteractions` with two names; `checkPair` was deleted when the MCP moved out.
- `docs/` is gitignored except `docs/audit/`. Adding a new tracked file under `docs/` needs its own `!` rule.
- The shared `.error-strip` (crimson) has an amber sibling `.warn-strip` in `medguard.css` for caution-not-failure states; its text is `--ink-soft` because `--amber` on `--tint-amber` is ~3.5:1 and fails WCAG AA.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

graphify is a **dev tool only — NOT a runtime dependency** of `medguard/` or `medguard-api/`. Installed globally via pipx: PyPI package **`graphifyy`** (double-y; other `graphify*` packages are NOT affiliated). To include the Postgres schema in the graph it needs the SQL extra: `pipx install --force "graphifyy[sql]"`. `graphify-out/` is regenerable output — gitignore it if this becomes a git repo. The PreToolUse hooks in `.claude/settings.json` use an absolute Windows path to `graphify.exe`; adjust if run on another machine.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost). The PreToolUse hook does this automatically, but run it manually after large refactors.
- **Also keep this CLAUDE.md current:** when a change adds/removes files, REST routes, service functions, MCP tools, or DB tables/columns, update the affected hand-written sections above (Repository layout / Stack / Commands / Architecture). The graph hook refreshes graphify-out/, not this prose — a stale CLAUDE.md misleads every future agent.
