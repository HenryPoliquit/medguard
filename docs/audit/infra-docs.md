# Infra, Data Pipeline & Documentation Review

Covers Docker/deploy, CI, git hygiene, the DDInter import pipeline, documentation accuracy, and the
newly-decided agent layer.

The data pipeline remains the best-engineered part of the repository. Documentation was again the
weakest — for the same underlying reason as last time, though a different instance of it: the code
moved and the prose didn't.

## High

### 1. `README.md` documented a product that had been removed

`README.md`

Patient records were retired in `1c05821`. The README still opened:

> It **pulls up a patient's record**, shows their medication history, and — before a new drug is
> added to the regimen — cross-checks it against everything the patient is already taking

Nothing in that sentence still described the app. Further along:

- `npm run db:setup   # schema -> DDInter import -> demo seed` — there is no demo seed step; `setup.js`
  runs schema then import, and says "1/2", "2/2".
- *"then search a sample patient: `JDC2003`, `KCK1995`, or `RDI1988`"* — dead instructions; those
  patients and the route that served them are gone.
- *"See `docs/audit/` for … open items (notably the patient-authorization model)"* — pointing at a
  finding about a deleted file.
- `/check`, `/compare`, and `/ask` — the three things the app actually does — went unmentioned.

This is the same failure mode the previous audit flagged as its most dangerous: a README that
confidently describes a different system. Someone following it does not fail fast, they fail
confused.

**Fixed.** Rewritten around the routes that exist, with a "What it does" table naming each route and
its audience, the no-patient-data invariant stated up front, and the agent layer documented as
planned rather than pending-provider.

**Standing risk, not a one-off.** This has now happened twice in two audits, both times after a
feature was removed. `CLAUDE.md` already instructs that its own hand-written sections be updated when
routes or files change; the same obligation applies to `README.md` and is worth treating as part of
any commit that adds or retires a route.

## Medium

### 2. `.gitignore` had a comment for a rule that wasn't there

`.gitignore:41`

```gitignore
# Project docs (proposal .docx + assets) — excluded from the code repo by request.
# Use docs/* (not docs/) so the audit subtree below can be re-included — git can't
# un-ignore a path whose parent directory is excluded wholesale.
# ...but keep the written audit reports version-controlled
!docs/audit/
```

The comment explains the `docs/*` line carefully. The `docs/*` line was absent. Only the negation
survived, and a negation with nothing to negate does nothing.

Both halves of the intent failed as a result:

- The proposal `.docx` files were **not** ignored, so they were staged by the next `git add .` —
  precisely what the rule existed to prevent.
- `docs/audit/` was never tracked. Two audits' worth of reports existed only in the working tree,
  one `git clean` from gone.

**Fixed:** restored `docs/*`. Verified:

```
$ git check-ignore -v docs/Project_Topic_Proposal_Paul_Henry_Poliquit.docx
.gitignore:44:docs/*    docs/Project_Topic_Proposal_Paul_Henry_Poliquit.docx

$ git status --short --untracked-files=all | grep docs/
?? docs/audit/README.md
?? docs/audit/backend.md
?? docs/audit/frontend.md
?? docs/audit/infra-docs.md
?? docs/audit/security.md
```

Exactly the five files that should be tracked, and the `.docx` correctly ignored.

Adding any other tracked file under `docs/` will now need its own `!` rule — noted in `CLAUDE.md`.

### 3. No CI

Flagged as deferred in the previous audit and still absent, despite Cloud Run and Vercel deploy
targets and two suites that were already green. Both suites need nothing but Node — the DB
integration tests auto-skip when `DB_NAME` is unset (`test/integration.test.js:19`), and the frontend
mocks Firebase and the API client — so there was no real obstacle.

**Fixed:** `.github/workflows/test.yml`, two jobs on push to `main` and every PR:

| Job | Steps |
|---|---|
| `api` | `npm ci`, `npm test` (34 tests) |
| `spa` | `npm ci`, `npm test` (33 tests), `npx eslint .`, `npm run build` |

Two notes on the details. The lint step calls `npx eslint .` rather than `npm run lint`, because that
script hardcodes `--fix` and would rewrite files instead of failing the build. And `npm run build` is
included deliberately: the unit tests never load a `.vue` template, so a broken template or a bad
import is invisible to them and shows up only at build time.

### 4. Dependency advisories

16 in `medguard-api` (6 high), 13 in `medguard` (9 high), all transitive. Details, including why the
`@modelcontextprotocol/sdk` chain is not a straightforward fix, are in
[`security.md`](./security.md) Finding 4. **Recommended, not applied** — it belongs in its own commit
with a test re-run.

## The MCP server became its own package

*Decided 2026-07-25, on product grounds.*

The MCP server had lived inside `medguard-api`, mounted at `POST /mcp`, calling the service layer
in-process. It now stands alone as `medguard-mcp/` and reads the API over REST.

**The driver is commercial, not technical.** The MCP server should be deployable, versionable, and
saleable independently of the MedGuard API. On purely technical grounds the split loses — it adds a
network hop and a second Cloud Run service for data the API could hand over in-process — and this
report said so before the rationale was known. An independent product is a benefit an in-process
route cannot deliver at any price, so the hop stops being overhead and becomes the thing being
bought. Recorded plainly because the trade-off only makes sense with the driver attached; a future
reader tempted to "simplify" by folding it back in would be undoing the point.

Two properties made it an extraction rather than a rewrite:

- **The coupling was one-directional and shallow.** The old `src/mcp/server.js` imported nothing from
  the API but two service modules. `zod` and `@modelcontextprotocol/sdk` were used by *only* the four
  files that moved, so `medguard-api` shed both dependencies outright — a clean cut, and a decent
  post-hoc check that the seam was in the right place.
- **The REST API already exposed everything the five tools need.** No new endpoints:

  | Tool | Endpoint |
  |---|---|
  | `searchDrugs` | `GET /api/drugs?q=&limit=` |
  | `getDrugInfo` | `GET /api/drugs/:name` |
  | `checkInteraction` (pair) | `POST /api/interactions/check` with two drugs |
  | `checkInteractions` (regimen) | `POST /api/interactions/check` — already returns `unresolved` |
  | `listInteractionsBySeverity` | `GET /api/interactions/:drug?severity=` — already 404s on unknown |

### The invariant got stronger, not weaker

`medguard-mcp` holds no database handle and writes no SQL. It cannot compute a severity, only relay
one. "Severity is a fixed lookup, never model-generated" stops being a rule contributors have to
remember and becomes a property of the deployment topology — the strongest form that guarantee has
taken so far.

The three-way distinction now has to survive two network hops, so it is asserted at every layer:
*no known interaction* (a finding), *not in the reference data* (no lookup happened), and *the API is
unreachable* (a failure). The last is new — a package that talks over a network has a failure mode
an in-process one did not. It is reported as an error carrying "No lookup was performed", never as an
empty result, because a model handed a bare empty result summarises it as "nothing found", and for
an interaction checker that is the dangerous direction.

One subtlety worth recording: `GET /api/interactions/:drug` answers **404** for an absent drug, and
that 404 *is* the not-in-reference-data finding. The client distinguishes it from a transport failure
(`NotFoundError`) so it surfaces as the finding rather than as an error — an error would invite a
model to retry or hedge instead of reporting it.

### Credentials: pass-through

`medguard-mcp` holds **no credentials**. It forwards the caller's `Authorization` header verbatim to
the API, which decides whether it is good. The service is a pure protocol adapter: anyone can deploy
it against any MedGuard instance, and every upstream call is attributed to whoever made the MCP
request. Two tests pin this — one asserting the exact header reaches the upstream, one asserting two
different callers arrive as themselves rather than as a shared identity.

On stdio there is no inbound header, so the local user's credential comes from `MEDGUARD_TOKEN` —
still their own credential, living in their MCP client config, exactly how Claude Desktop servers
work.

**Consequence for the API — a deliberate widening.** Pass-through only works if the API accepts what
the agent sends, so the service key moved from one route to four: `MCP_SERVICE_KEY` /
`authenticateMcpClient` became `MEDGUARD_SERVICE_KEY` / `authenticateClient`, applied to
`routes/{drugs,interactions,classes}.js`. Constant-time compare, Firebase fall-through, and
never-fail-open-when-unset are unchanged.

This grants **no new data**. The five tools already reached exactly this data through `/mcp`; it is
the same data through a different door. It is still a widening and belongs on the record. Not
applied to `/api/auth/me` (user-specific) or `/api/chat` (the agent's own front door, which takes a
real pharmacist's token).

### Dead code removed

`checkPair` in `src/services/interactions.js` existed only for the in-process MCP server. There is no
pairwise REST endpoint, and the new `checkInteraction` tool rides on `POST /api/interactions/check`
with two names, so it became unreachable and was deleted with its tests.

Minor behavioural note: `checkPair` resolved each side separately, so where one input name matched
two drugs it could not pair two candidates of the same input. The check endpoint can. That needs a
brand name shared across records — vanishingly rare, and the multi-drug tool already behaved this way.

### Known limitation

With pass-through, every request the API sees originates from the MCP service's IP, so the API's
per-IP rate limit treats one MCP deployment as a single client however many agents sit behind it.
Fixes later: have the MCP forward `X-Forwarded-For`, or key the API's limit on the credential rather
than the IP. Not worth solving before there is traffic.

## The agent layer — architecture and its resolved decisions

The `/ask` route and `POST /api/chat` have returned `501` pending a provider choice. That choice is
now made: **Google ADK**. This section records the design so the build has something to follow.

### Shape

```
Vue SPA  ──Firebase ID token──▶  Fastify POST /api/chat
                                       │  proxy
                                       ▼
                            medguard-agent (Python, google-adk)
                                       │  MCP over streamable HTTP
                                       ▼
                            Fastify POST /mcp ──▶ src/services/* ──▶ Postgres
```

New component: `medguard-agent/`, a Python ADK package. Runtime target Vertex AI Agent Engine, with
Cloud Run as the fallback.

### Why this shape

**Fastify stays the single front door.** `/api/chat` proxies to the agent; the SPA never calls the
agent directly. One origin, one CORS policy, one auth model, and the SPA's `util/api.js` needs no new
credential handling. The alternative — the browser calling the agent endpoint directly — means a
second origin to configure in CORS, a second auth path, and a second thing to get wrong.

**The agent gets no database credentials and writes no SQL.** Its only route to data is the three
existing MCP tools (`checkInteraction`, `getDrugInfo`, `listInteractionsBySeverity`), which call the
same service functions the REST API does.

This is the load-bearing decision, and it is worth being explicit about why. "Severity is never
model-generated" is currently true because no model is involved. Once one is, that guarantee has to
come from somewhere. Making the MCP tools the agent's only data path makes it *structural*: the agent
can relay a severity but has no mechanism for producing one, because it cannot reach the table. A
prompt instruction not to invent severities would be a much weaker guarantee for the same feature.

**Answer only from tool output.** No clinical reasoning layered on top, no severity inferred, no
combination assessed that wasn't looked up.

**Relay "not in the reference data" as exactly that.** This is why [`backend.md`](./backend.md)
Finding 1 had to be fixed before the agent is built rather than after. The MCP tools previously
reported an unknown drug as *"compatible"*, and an LLM relays the words a tool gives it — the agent
would have asserted safety about a drug the dataset has never heard of, in fluent prose, which is
considerably more convincing than the same error in a JSON field. The tools now distinguish the two
cases explicitly, in the tool descriptions and the server `instructions` as well as the output text,
because a model reads all three.

### Resolved — agent → `/mcp` authentication: a static service key

*Decided 2026-07-25, after establishing what ADK actually permits.*

> **Partly superseded** by the package split above, which happened later the same day. The choice of
> a static key stands, and the reasoning below is still why. What changed: the key is now
> `MEDGUARD_SERVICE_KEY` on the API's data routes rather than `MCP_SERVICE_KEY` on `POST /mcp`, and
> the MCP server forwards it instead of being the thing that checks it. Paths named below
> (`src/routes/mcp.js`, `test/mcp*.test.js`) no longer exist in `medguard-api`.

`src/routes/mcp.js` required a Firebase ID token; an ADK agent on Agent Engine or Cloud Run has a
Google service identity, not a Firebase user. The obvious answer — a short-lived, auto-rotating
token — turns out to be the one ADK cannot do:

- **Toolsets must be defined synchronously** for deployment to Agent Engine / Cloud Run, so
  `MCPToolset`'s headers are fixed at import time.
- **There is no token-refresh hook** for those headers
  ([adk-python#2759](https://github.com/google/adk-python/issues/2759)).

Together those mean any 1-hour credential — Firebase *or* Google-signed — goes stale in a running
agent with no supported way to renew it. The credential for this hop has to be long-lived.

| Approach | Verdict |
|---|---|
| **Static service key** (`MCP_SERVICE_KEY`, bearer) | **Chosen.** Fits ADK's static-header model exactly; matches the `X-Goog-Api-Key` pattern in Google's own MCP examples. Cost: a secret to store and rotate by hand. |
| Google service-account ID token | Rejected *for now*. Standard Cloud Run service-to-service and auto-rotating, but with no refresh hook it needs a subclass of `MCPSessionManager._create_client` — a private internal that breaks on ADK upgrades. |
| Forward the pharmacist's Firebase token | Rejected. Best audit attribution, but conflicts directly with the synchronous-definition requirement and needs per-request toolset construction. |
| Dedicated Firebase user for the agent | Rejected. Attribution weakness of the second option without its standard-pattern benefit. |

**Implementation.** `src/plugins/auth.js` gains `authenticateMcpClient`, used only by `POST /mcp`.
It compares the bearer token against `MCP_SERVICE_KEY` with `crypto.timingSafeEqual` (length-checked
first, since that throws on a length mismatch), then falls through to the existing `authenticate` so
Firebase clients are unaffected. `authenticate` itself is untouched. If `MCP_SERVICE_KEY` is unset
the service path is simply absent — an unset or empty key can never match.

Because attribution is the thing given up: it costs little here. MedGuard held no patient data at the time of this audit (see the note in `docs/audit/README.md`), and
the pharmacist is already authenticated at `/api/chat`, which is the correct place for audit logging
of who asked what.

**Revisit if** ADK ships a token-provider hook; the Google ID-token option becomes strictly better
at that point.

**Side benefit:** `/mcp` is now testable without running the Firebase emulator, which is what made
the transport coverage below possible in CI at all.

### The MCP endpoint had never been exercised over HTTP

> **Superseded in location, not in substance.** The finding and its fix moved with the code: the
> equivalent coverage now lives in `medguard-mcp/test/{server,http}.test.js`. The lesson — that
> in-memory transport tests prove tool logic and nothing about the wire — is why the new package
> shipped with both from day one.

`test/mcp.test.js` drives the tools through `InMemoryTransport`. That covers the tool logic and
nothing else — it never touches `src/routes/mcp.js`, the stateless `StreamableHTTPServerTransport`,
`reply.hijack()`, the auth preHandler, or JSON-RPC on the wire. Every one of those is on the path an
ADK agent takes, and all of it was unverified.

The specific risk: `routes/mcp.js` builds a **fresh `McpServer` + transport per POST**, so
`initialize` lands on one instance and the follow-up `tools/list` on another that never saw it. SDK
1.29.0 documents stateless mode as performing no session validation, and there is no initialization
gate in the server — but a load-bearing assumption with no test is not a verified one.

**Fixed:** `test/mcp-http.test.js` boots the route on an ephemeral port and drives it with the SDK's
real `StreamableHTTPClientTransport`. It pins the stateless handshake, a `tools/call` round-trip, the
grounding rule surviving serialisation, and the full auth matrix (no header / wrong key / service key
/ Firebase token). Runs with a mocked `pg`, so CI needs no database.

**Cross-checked against the Python client.** The committed test uses the *TypeScript* client; ADK
uses the *Python* one, so Node-server/Python-client interop was the actual open question. A scratch
venv with `mcp` and `streamablehttp_client` — the exact stack `MCPToolset` sits on — connected to the
live API against the real database and passed every check: five tools listed and annotated,
`checkInteraction` returned CRITICAL for Warfarin + Acetylsalicylic acid, the regimen tool summarised
criticals, an unresolved drug was named and never called compatible, and `searchDrugs` resolved
`panad` → `Panadol -> Acetaminophen`.

Worth recording: the Python client is **POST-only**. It never requested a `GET /mcp` SSE stream, so
no 405 shim is needed — a real risk that would only have surfaced mid-agent-build.

### Tool surface widened from three to five

The pairwise-only surface forced an agent to fan out: a five-drug regimen cost ten `checkInteraction`
calls. Two tools were added, both thin wrappers over service functions that already existed — no new
SQL and no new logic, which is the point.

- **`checkInteractions`** wraps the same `checkInteractions(pg, drugNames)` the `/check` view uses.
  2–25 drugs, mirroring the REST route's cap. Output names criticals first and reports `unresolved`
  separately, so a partially-checked regimen cannot read as clear.
- **`searchDrugs`** wraps the drugs service. This is the recovery path for the "not in the reference
  data" reply the previous pass introduced: without it an agent hits that message and dead-ends,
  with it the agent can resolve a misspelling and retry.

All five now carry `annotations: { readOnlyHint: true, destructiveHint: false }` and a `title` —
every MedGuard tool is a read-only lookup, and declaring it lets a client treat the surface as safe
rather than inferring it from prose. Sibling descriptions cross-reference each other, since choosing
`listInteractionsBySeverity` when the question called for `checkInteractions` is the predictable
model error.

### Cost note

Every other surface in MedGuard is free to run: the checker and Compare make no model calls at all.
The agent introduces the project's first metered per-use cost (Gemini tokens). Demonstration volume
should sit inside the free allowance, but it is the one line item that scales with traffic and is
worth watching once Objective 4 starts. Noted in `docs/proposal-plan.md` under Budget.

## Data pipeline — confirmed good

Re-reviewed; still the strongest part of the repository.

- **No CSV-parsing dependency.** `db/import-ddinter.js` uses Postgres `\copy` to parse the five
  quoted CSVs into a staging table, then set-based `INSERT`s normalize. Right tool, no new package.
- **The severity SQL is generated, not duplicated.** `severityCaseSql()` emits its `CASE` arms by
  calling `severityFromLevel()` over the four known DDInter levels. The SQL is a projection of the JS
  function, so the two cannot drift — this is what makes the single-source-of-truth claim real rather
  than a convention someone has to remember.
- **Deduplication keeps the worst level.** `levelRankSql()` ranks most-severe-first so a pair listed
  at several levels stores the highest severity. Failing safe in the right direction.
- **Idempotent.** Drugs upsert on conflict; interactions are rebuilt per run inside a transaction
  with `ON_ERROR_STOP`.
- **Enrichment is genuinely best-effort and resumable.** Transient fetch failures return `null` and
  are deliberately *not* cached, so a network blip doesn't poison the cache as a permanent miss
  (`db/enrich-rxnorm.js:58`). Cache writes are write-then-rename, so a crash mid-write can't truncate
  it. Rate-limited to ~16 req/s within RxNav's limits. 96.6% resolved (1,851 of 1,916).
- **The combination-product trap is handled.** RxClass returns every ATC class touching a concept,
  including ones from combination products; `enrich-rxnorm.js:77` prefers the entry whose `minConcept`
  *is* the queried rxcui, then a single-ingredient name, then the first. Without that, simvastatin
  would be tagged as a DPP-4 inhibitor. This is the kind of detail that is invisible until the data
  is wrong, and it was got right.
- **`_psql.js` is the one place that knows the connection**, shared by schema/import/setup, and it
  cleans up its temp file in a `finally` before any exit.

## Docker — confirmed good

`Dockerfile` and `.dockerignore` were re-checked together, since `COPY . .` is only safe if the
ignore file is right. It is: `.env`, `.env.*`, `.git`, `test`, `db/data`, and `*.md` are all excluded,
so the live `.env` is not baked into the image and the ~9.8 MB of CSVs stay out of it. Base image
pinned to `node:20.18.1-slim`, `npm ci --omit=dev`, drops to the non-root `node` user.

One cosmetic note: `EXPOSE 8080` while `config/index.js` defaults `PORT` to 3000. Harmless — Cloud
Run injects `PORT` and `EXPOSE` is documentation only — but the two numbers disagree for a reader.

## Documented — not actioned

- **~9.8 MB of raw DDInter CSVs tracked in git** (`db/data/ddinter/`). Reasonable for
  reproducibility; git-LFS is optional. Unchanged from the previous audit.
- **The graphify PreToolUse hook hardcodes `C:\Users\PERSONAL\…`** in tracked `.claude/settings.json`,
  so it breaks on any other machine. Already noted in `CLAUDE.md`. graphify is a dev tool only, not a
  runtime dependency of either package, so this affects contributors rather than the product.
- **`medguard-api/firebase-debug.log`** sits in the working tree. Untracked (`*.log` is ignored), so
  this is only local clutter.
