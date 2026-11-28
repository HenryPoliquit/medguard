# MedGuard

Pharmacist-facing **drug-interaction reference tool**. Core framing (a hard requirement, reinforced in the UI — not a footer): every severity value is a **fixed lookup against published data, never model-generated clinical advice**. Keep this in mind at every layer. The pages say what a severity is, "looked up in published data", and since 2026-11-03 (owner) leave out the sentence saying what it is not ("None is generated advice"); `style-rules.test.js` holds that, and nothing about the lookup changed. Privacy says instead that MedGuard does not give medical advice.

This file holds only what every session needs. **New detail goes in the file for its package, never here.** CI holds this file under 15,000 characters and each of the others under 40,000, because Claude reads only the start of a longer one. A `CLAUDE.md` in a folder loads by itself once a file in that folder is opened.

## Where the detail is

| File | Holds | When to read it |
|---|---|---|
| `medguard/CLAUDE.md` | the website: design rules, routes, phone and tablet layouts | loads by itself |
| `medguard-api/CLAUDE.md` | the API: what the database holds, severity, services, auth and the two tiers | loads by itself |
| `medguard-api/db/CLAUDE.md` | every `db:*` script and each data source's rules | read it before running a `db:*` script |
| `medguard-mcp/CLAUDE.md` | the MCP server and its tools | loads by itself |
| `medguard-agent/CLAUDE.md` | the agent, the model, and the backend of Reference chat | loads by itself |
| `docs/CLAUDE.md` | the report, the deck, the audit records | loads by itself |
| `docs/audit/deployments.md` | what is live, every release, GCP, Firebase, Cloud SQL, backups | read it before any deploy or Cloud SQL work |

## Repository layout

- `medguard/`: Vue 3 + Vuetify SPA (Vite).
- `medguard-api/`: Fastify 5 + node-postgres REST API, on Cloud Run. Owns the database and the service layer.
- `medguard-mcp/`: standalone MCP server. Reads the API over REST, with no database handle, SQL or credentials of its own.
- `medguard-agent/`: Python Google ADK agent on Gemini. Reaches drug data only through `medguard-mcp`.
- `docs/`: `docs/audit/` is the one subtree this repo tracks, and `docs/report/` is a git repo of its own.
- **Dependencies are kept to what the platform does not already do.** The API has 8 production dependencies; `dotenv` was replaced by `process.loadEnvFile` (shell env still wins over the file, a missing file is still silent, both verified), and `@fastify/swagger-ui` is a devDependency loaded only outside production, with the generated spec always served at `/openapi.json`. The SPA uses tree-shaken `@mdi/js`, not `@mdi/font`: icons are SVG path constants, never `mdi-*` class strings, which took the bundle from 5.6 MB to 1.8 MB. Adding one of these back needs a reason.

Each layer depends only on the one below: data, severity, services and auth in `medguard-api/`, then the MCP, the agent and chat, and the frontend.

## Rules for every session

What MedGuard claims:

- A severity is a fixed lookup against published data. `severityFromLevel()` in `medguard-api/src/util/severity.js` is its one source, and no model touches that path or writes to `interactions`.
- The negatives stay distinct at every layer: no known interaction is a finding, not in the reference data means no lookup happened, not checkable means none was possible, and an unreachable API is a failure.
- The agent answers only from tool output, and its one path to drug data is `medguard-mcp`. Everything outside the API reaches the services through REST.
- Reference data is never written at runtime, and the API's database login cannot write it.
- Public pages and routes show identity only, never MedGuard's interaction data.
- Every row of health data describes the person holding the account that created it. Nothing about a pharmacist's patient is ever stored, and neither is a chat transcript.

Words and colour:

- `--sev-*` colours appear only on findings, and the pink accent never does.
- Never "discontinued" or "removed" for the formulary, and never "registered" for the US.
- **`medguard.app` is another product's domain, never MedGuard's.** The contact address is `site.contactEmail` (`config/site.js`, the owner's address since 2026-10-26; Privacy and Terms send data requests to it), the sitemap and `robots.txt` name `medguard-516004.web.app`, and `src/config/site.test.js` fails if either names `medguard.app` or a profile link is a bare home page.

Before acting:

- **ASK THE OWNER BEFORE RUNNING ANYTHING THAT REACHES GEMINI.** Since the agent moved to Vertex (2026-09-05) every turn is a billed call on `medguard-501507`, not a free tier. The owner is willing to pay and wants the volume controlled, so ask first and say roughly how many model turns it will cost — `run_grounding_eval.py` is 34 turns plus tool round-trips, and re-running it to compare models doubles that. Starting the API and the MCP server needs no permission: neither calls a model. `pytest -q` calls none either.
- **The local Postgres is the Windows service `postgresql-x64-17` on 5432 and hosts 18 databases, most for other projects: only ever touch `medguard`.**
- Harvests that regenerate committed data never run inside `db:rebuild`, and the registers' harvests are the owner's call each time.
- `docs/Paul_Henry_Poliquit_BSc_Project_Report.docx` is the signed submission copy, hand-edited in Word, and nothing may overwrite it. Report changes are committed from inside `docs/report/`.

The repository and its licence:

- **Licence: the DDInter bulk download is CC BY-NC-SA 4.0.** Attribution is required, and **commercial operation on that data is not permitted**. This overrides the earlier framing of `medguard-mcp` as something that could be "sold independently" — it can be deployed and versioned independently, not sold, unless a differently licensed interaction source replaces DDInter or its authors grant permission. ShareAlike also binds any redistributed derivative of the dataset.
- **Attribution is a licence obligation, not a courtesy.** DDInter's bulk data is CC BY-NC-SA 4.0 and RxNorm requires a specific NLM disclaimer verbatim. Both are on the SPA's About page. Do not remove them, and add one for any new source. `medguard-api/db/data/README.md` lists every input with its terms.
- **The repository and its branch flow (2026-10-24).** `HenryPoliquit/medguard` is a fresh, private repository holding the rewritten history, with no `docs/report/` in any commit. The pre-rewrite history, report blobs included, lives in the private `HenryPoliquit/medguard-archive`; never push to it or merge from it. The local `backup/develop-with-report` branch is its offline copy. **`main` is what production runs; `develop` is where changes land.** A change starts on a feature branch from `develop` and goes back through a PR; a release goes `develop` → `main` through a PR, and the deploy follows `main`. A merged branch is deleted. Push and pull are normal; the old "never push" rule ended with the migration (`docs/audit/2026-09-20-audit.md` §3). Going public is still blocked by §4 of that audit: the committed DDInter CSVs (checked 2026-11-25: DDInter's terms page says "The DDInter data is made available under" CC BY-NC-SA 4.0, which plausibly covers the `site-*.csv` harvest, but also limits downloaded *content* to "personal, non-commercial, informational or scholarly use"; the owner decides whether that closes it, `docs/audit/2026-11-25-capstone-audit.md` §5.1), the demo login, and the Firebase key's referrer restriction. **The code is Apache-2.0 (owner, 2026-11-24; `LICENSE`, `NOTICE`); the data keeps each source's terms**, so call the code open source, never the data.

## Commands

- `cd medguard`: `npm run dev`, `npm run test`, `npm run lint`, `npm run build`.
- `cd medguard-api`: `npm test`, `npm start`. A rebuild is `npm run db:rebuild`, which `medguard-api/db/CLAUDE.md` explains.
- `cd medguard-mcp`: `npm test`, `npm start`.
- `cd medguard-agent`: `pytest -q`, which calls no model.
- **Lint before every commit**: `npm run lint` in `medguard`, `medguard-api` and `medguard-mcp`, and `ruff check .` in `medguard-agent`; CI fails on any finding. A promise nobody awaits gets `void` only when it cannot reject or shows its own failure; otherwise catch it (`docs/audit/2026-11-28-lint-and-error-handling-spec.md`).

CI: `.github/workflows/test.yml` runs all four suites, each package's lint, and the build on push/PR, and holds each `CLAUDE.md` to its size. Needs no DB, no secrets and no model key — the DB integration tests auto-skip when `DB_NAME` is unset, the MCP tests stub their upstream, and the agent tests assert structure.

## Stack

**Postgres** (db `medguard`, schema `medguard`) — locally, and deployed on **Cloud SQL** · **Firebase Auth** (Admin SDK verifies ID tokens; email/password + Google, **no emulator** — dev and prod both hit the real project) · **two account tiers** (pharmacist vs patient, see `medguard-api/CLAUDE.md`) · the UK is researched but not built — see `docs/audit/2026-08-30-feature-research.md` · agent layer: **Google ADK** (Python) on **Gemini**, serving `/api/chat` from Cloud Run, with a second copy on **Vertex AI Agent Engine**. Node **24+** required: the Docker images, CI and every `engines` field pin 24, since Node 20 reached end of life on 30 April 2026. Supabase is fully retired.

Categorical features shipped: **brand↔generic resolution**, **drug-class (ATC) tags** (from RxNorm/RxClass), and **combination products** (one brand, several DDInter drugs; built 2026-10-22).

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

graphify is a **dev tool only — NOT a runtime dependency** of `medguard/` or `medguard-api/`. Installed globally via pipx: PyPI package **`graphifyy`** (double-y; other `graphify*` packages are NOT affiliated). To include the Postgres schema in the graph it needs the SQL extra: `pipx install --force "graphifyy[sql]"`. `graphify-out/` is regenerable output and gitignored. The PreToolUse hooks in `.claude/settings.json` use an absolute Windows path to `graphify.exe`; adjust if run on another machine.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost). The PreToolUse hook does this automatically, but run it manually after large refactors.
- **Also keep the CLAUDE.md files current:** when a change adds/removes files, REST routes, service functions, MCP tools, or DB tables/columns, update that package's file, and put a release under Releases in `docs/audit/deployments.md`. The graph hook refreshes graphify-out/, not this prose — a stale CLAUDE.md misleads every future agent.
