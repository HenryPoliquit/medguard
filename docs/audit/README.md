# MedGuard — Repository Audit

**Date:** 2026-07-25 · **Scope:** whole repository (`medguard/` SPA, `medguard-api/` API, `db/` pipeline, infra, docs) · **Commit reviewed:** `d0b538f`.

> **SUPERSEDED IN PART, 2026-08-30.** This audit was written when MedGuard stored no personal
> data. It now does, deliberately: a signed-in member of the public can record the medicines
> they take, and accounts are split into a patient and a pharmacist tier. Every statement below
> about the absence of a PII surface was true on the date given and is no longer true of the
> current system. The findings are left as written rather than rewritten, because an audit is a
> record of what was reviewed and when. For the current data model see `CLAUDE.md` Architecture
> §1 and §4, and the privacy notice in the SPA.

Second audit pass. The first (2026-07-11, commit `84ec4c8`) is superseded: patient records were
retired in `1c05821`, so its largest findings concerned `routes/patients.js`, a file that no longer
exists. Those findings are dropped rather than marked resolved — there is nothing left to resolve.

MedGuard is a pharmacist-facing drug-interaction reference tool. Its defining invariant —
**every severity value is a fixed lookup against published DDInter 2.0 data, never
model-generated clinical advice** — remains correctly upheld end to end, and this pass re-verified
the whole chain:

| Link in the chain | Verified |
|---|---|
| One definition | `medguard-api/src/util/severity.js` `severityFromLevel()` |
| SQL is *generated* from it, not written twice | `db/import-ddinter.js:26` emits the `CASE` arms by calling the JS function |
| Derived once, at import, then stored | `medguard.interactions.severity` |
| Services read the column, never recompute | `src/services/interactions.js` |
| Frontend maps appearance only | `medguard/src/config/severity.js` (icon/label/colour; no derivation) |

No layer re-derives or invents severity. The service layer is also genuinely the only place with
SQL — REST routes and MCP tools both call it — and the public/authenticated boundary is enforced
*and* tested (`getPublicDrug` never touches `interactions`; `test/api.test.js` asserts the
forbidden keys are absent from the response).

**Verified live during this pass:** backend `npm test` 48/48 pass, frontend 33/33 pass, database
holds 1,916 drugs / 138,628 interactions / 1,851 enriched (96.6%) / 1,683 class rows.

> **Addendum, 2026-07-25** — two follow-up passes. The first made the MCP endpoint ADK-ready ahead
> of building the agent: agent-auth decided, the tool surface widened from three to five, and real
> HTTP coverage it had never had. The second **extracted the MCP server into `medguard-mcp/`** as an
> independently deployable product reading the REST API — so `medguard-api` no longer serves MCP at
> all, and sheds `zod` and the MCP SDK. Details in [`infra-docs.md`](./infra-docs.md); the roadmap
> rows below are updated, and sections describing `POST /mcp` inside the API are marked superseded.
>
> A third pass then cut what the MCP costs an agent in context: `GET /api/interactions/:drug` is
> paged with totals and a severity split, rows name only the other drug, `mechanism` is gone, and a
> latent `ORDER BY` bug that would have buried every critical on page one is fixed. One tool call
> went from **~49,700 tokens to ~890**.
>
> Suites after all three passes: **medguard-api 35**, **medguard-mcp 36**, **medguard 33** — all green.

Detailed findings, each with `file:line`, are in the linked reports:

- [`backend.md`](./backend.md) — API correctness, service-layer contract, test coverage
- [`security.md`](./security.md) — authn/authz, rate limiting, input bounds, dependencies
- [`frontend.md`](./frontend.md) — SPA correctness, bundle weight, accessibility, tests
- [`infra-docs.md`](./infra-docs.md) — Docker, CI, git hygiene, documentation, the ADK agent layer

## Later passes — start here

The four reports above describe the system as it was on 2026-07-25. For current findings, read these
first:

- **[`2026-08-30-work-plan.md`](./2026-08-30-work-plan.md) — start here to do work.** The ordered
  task list distilled from the two documents below: what to build next, in what order, with the
  definition of done for each. Self-contained; a session needs only this and `CLAUDE.md`.
- [`2026-08-30-audit-and-roadmap.md`](./2026-08-30-audit-and-roadmap.md) — third full pass. What to
  remove (~480 lines, one dependency), what to improve, and what is deliberate and must be left
  alone. Carries the current "where to start" ordering.
- [`2026-08-30-feature-research.md`](./2026-08-30-feature-research.md) — proposed features with the
  data-source research behind each: multi-jurisdiction brand names (PH · SG · UK · US), combination
  products, legal supply status, a second interaction source for the ATC categories DDInter omits,
  offline support, Filipino localisation, a printable counselling sheet, and registration
  verification.

## Headline findings

1. **An unresolved drug name was reported as "compatible."** The single most serious finding, and
   a direct contradiction of the project's core framing. `resolveDrugIds` discarded which inputs
   matched nothing, so a typo, a drug outside DDInter's 1,916, and a genuinely clean pair were
   indistinguishable — MCP said *"No known interaction between X and Y (compatible)"* for a drug
   the database had never heard of. **Fixed.**
2. **Rate limiting was inert behind Cloud Run.** Fastify ran without `trustProxy`, so every request
   carried the load balancer's IP and the whole internet shared one 100/min counter — useless as a
   limit and a self-inflicted DoS on the public routes. **Fixed.**
3. **`zod` was a phantom dependency** — imported directly by the MCP server, absent from
   `package.json`, resolving only through the MCP SDK. **Fixed.**
4. **The SPA ships 5.6 MB**, of which ~2.3 MB is Material Design Icons webfonts in four formats for
   ~12 icons used, and 467 KB is a single unoptimized logo SVG on the critical path.
   **Recommended, not applied** — needs a visual check against the Apothecary design.
5. **Documentation described a product that had been removed.** `README.md` still opened with
   "pulls up a patient's record", cited a demo-seed step that doesn't exist, and told readers to
   search sample patients. **Fixed.**

## What was fixed in this pass

Architecture unchanged. The service layer now reports unresolved drug names end to end (services →
REST envelope → MCP tool text → the `/check` UI, which suppresses its all-clear panel);
`trustProxy` enabled and `/health` exempted from the rate limit; `maxItems: 25` and per-item
`maxLength` on the interaction-check body; `qMaxLength` on the authenticated drug search; `zod`
declared; `README.md` rewritten around the routes that actually exist; `robots.txt` corrected;
a dangling `.gitignore` negation restored so the proposal `.docx` files are ignored and
`docs/audit/` is tracked; `verdictFor` extracted from `CompareView` as a pure, tested function; 13
new tests (7 backend, 20 frontend, net) and a GitHub Actions workflow running both suites plus lint
and build.

## Remediation roadmap

Severity: **H**igh / **M**edium / **L**ow. Status: **Fixed** (this pass) / **Recommended**
(deliberately not applied) / **Documented** (intentional or operational, recorded for awareness).

| Sev | Area | Finding | Location | Status |
|-----|------|---------|----------|--------|
| H | Correctness | Unresolved drug name reported as "compatible" — unknown drug indistinguishable from a clean pair | `services/interactions.js:21`, `mcp/server.js:38` | **Fixed** |
| M | Security | No `trustProxy`: rate limit buckets all clients into one counter behind Cloud Run | `src/app.js:1` | **Fixed** |
| M | Security | `/health` subject to the global rate limit; a throttled probe reads as an unhealthy instance | `src/app.js:60` | **Fixed** |
| M | Security | `drugs` array unbounded → unbounded `= ANY($1)` | `routes/interactions.js:5` | **Fixed** |
| M | Infra | `zod` used directly but undeclared; breaks if the MCP SDK drops it | `package.json`, `mcp/server.js:2` | **Fixed** |
| M | Docs | `README.md` documents retired patient records, a nonexistent seed step, sample patient IDs | `README.md` | **Fixed** |
| M | Infra | `.gitignore` comment describes a `docs/*` rule that was absent; `!docs/audit/` left dangling, so proposal `.docx` files were stageable and the audit reports untracked | `.gitignore:41` | **Fixed** |
| L | Security | Authenticated drug search had no `q` length cap (public route did) | `routes/drugs.js:7` | **Fixed** |
| L | Docs | `robots.txt` disallows `/dashboard` (removed), not `/check` | `medguard/public/robots.txt` | **Fixed** |
| M | Testing | No CI despite Cloud Run + Vercel targets | repo root | **Fixed** |
| M | Testing | No frontend component/composable tests; ~1,700 lines of view code untested | `medguard/src/` | Partly **Fixed**; rest **Recommended** |
| M | Frontend | SPA ships 5.6 MB — MDI webfonts (2.3 MB, 4 formats, ~12 icons used), untree-shaken Vuetify, 467 KB logo SVG | `plugins/vuetify.js:3`, `dist/assets/` | **Recommended** |
| M | Security | 16 npm advisories in `medguard-api` (6 high), 13 in `medguard` (9 high), all transitive | both `package-lock.json` | **Recommended** |
| M | Security | Live weak `DB_PASSWORD` in working-tree `.env`; leaked-password note still unactioned | `.env` (untracked) | **Documented** — rotate |
| L | Correctness | `mechanism` is NULL for every row; the UI renders a field that can never appear | `SeverityBlock.vue:24`, `schema.sql:47` | **Documented** |
| L | Correctness | `severity = 'compatible'` permitted by the schema CHECK and present in the display map, never written | `schema.sql:50`, `config/severity.js:26` | **Documented** |
| M | Agent | Agent→MCP authentication undecided | (was `routes/mcp.js`) | **Fixed** — static `MEDGUARD_SERVICE_KEY` on the API's data routes, forwarded by `medguard-mcp`; ADK cannot refresh MCP headers, so the credential must be long-lived |
| M | Testing | MCP never exercised over HTTP — the in-memory tests skipped the route, transport, hijack, and auth | (was `test/mcp.test.js`) | **Fixed** — `medguard-mcp/test/http.test.js`, plus Python-client interop confirmed through both hops |
| — | Architecture | MCP extracted to `medguard-mcp/` as an independent product; the API sheds `zod` + the MCP SDK, and the dead `checkPair` goes with it | `medguard-mcp/` | **Done** — product decision, see [`infra-docs.md`](./infra-docs.md) |
| H | Efficiency | `GET /api/interactions/:drug` unbounded — 864 rows / **~49,700 tokens** in one agent tool call | `routes/interactions.js` | **Fixed** — paged with `total` + `counts`; ~890 tokens |
| M | Correctness | `ORDER BY i.severity` sorts `caution` before `critical`, so paging would bury every critical past row 700 | `services/interactions.js` | **Fixed** — explicit most-severe-first |
| L | Efficiency | Always-`null` `mechanism` cost 7.8% of every interaction payload | `services/interactions.js`, `SeverityBlock.vue` | **Fixed** — dropped from the projection |
| L | Infra | ~9.8 MB raw DDInter CSVs tracked in git | `db/data/ddinter/` | **Documented** (git-LFS optional) |
| L | Infra | graphify hook hardcodes `C:\Users\PERSONAL\…` in tracked settings | `.claude/settings.json` | **Documented** |

## Recommended items — why they weren't applied

- **Bundle weight.** Three independent fixes (MDI SVG iconset, `vite-plugin-vuetify` autoImport,
  SVGO on the logo), but they touch the icon call site in ~10 components and the result needs a
  visual check against the hand-built Apothecary design. Applying that blind during an audit pass
  risks trading 3 MB for a broken look. Numbers and the fix order are in
  [`frontend.md`](./frontend.md).
- **npm advisories.** `npm audit fix` is non-breaking for most, but the
  `@modelcontextprotocol/sdk` → `@hono/node-server` chain only resolves by *downgrading* the SDK,
  which is a judgement call, and rewriting both lockfiles wholesale is not an audit-pass change.
  See [`infra-docs.md`](./infra-docs.md).
- **`DB_PASSWORD` rotation.** The live `.env` is untracked; rotating a real credential is an
  operational action for the owner, not a code edit. Unchanged from the previous audit.
- **Broader component tests.** The two pure decisions worth pinning were extracted and tested.
  Mounting the views needs Vuetify test scaffolding — worth doing, larger than this pass.
