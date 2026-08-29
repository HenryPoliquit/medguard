# Security Review

Scope: `medguard-api` (Fastify + Firebase + Postgres) and `medguard` (Vue SPA).

> **SUPERSEDED IN PART, 2026-08-30.** This audit was written when MedGuard stored no personal
> data. It now does, deliberately: a signed-in member of the public can record the medicines
> they take, and accounts are split into a patient and a pharmacist tier. Every statement below
> about the absence of a PII surface was true on the date given and is no longer true of the
> current system. The findings are left as written rather than rewritten, because an audit is a
> record of what was reviewed and when. For the current data model see `CLAUDE.md` Architecture
> §1 and §4, and the privacy notice in the SPA.

The posture is materially better than at the previous audit, and the retirement of patient records
removed this project's entire PII surface along with its worst finding (an IDOR over health data via
guessable patient codes). **MedGuard now stores no personal data at all** — the schema is
`drugs`, `interactions`, `drug_classes`, and nothing else. *(No longer true as of 2026-08-30;
see the note above.)* That is a genuine architectural
mitigation, not a patch: there is no longer sensitive data to leak, scope, or audit.

Authentication is enforced on every route except the two deliberate exceptions (`/api/public/*`,
`/health`). SQL is uniformly parameterized — **no injection surface was found**. The findings below
are about rate-limit correctness, input bounds, and dependency hygiene.

## Medium

### 1. Rate limiting was inert behind Cloud Run

`src/app.js:1`

```js
const fastify = require('fastify')({ logger: true });
```

No `trustProxy`. Fastify defaults it to `false`, so `request.ip` is the address of the connecting
peer — and on Cloud Run that is always the load balancer, never the client. `@fastify/rate-limit`
keys on `request.ip` by default, so every request on the internet shared **one** 100/min bucket.

Two failures at once:

- **The limit doesn't limit.** An attacker gets the same 100/min as everyone else combined, and can
  spend it however they like.
- **It becomes a denial-of-service primitive.** One client exhausting the shared bucket locks out
  every other user, including the unauthenticated `/compare` traffic the stricter per-route limit
  (`routes/public.js:9`) was written to protect.

**Fixed:** `{ logger: true, trustProxy: true }`, so `X-Forwarded-For` is honoured and both limits
key on the real client address.

### 2. `/health` was subject to the global rate limit

`src/app.js:60`

The health check shared the same 100/min bucket — which, given Finding 1, could be exhausted by
ordinary traffic. A throttled probe returns 429, Cloud Run reads that as an unhealthy instance, and
the container gets killed and replaced. A rate limit that can trigger a restart loop is worse than
no rate limit on that path.

**Fixed:** `config: { rateLimit: false }` on the route. It performs one `SELECT 1`, so it is not a
meaningful amplification target.

### 3. Unbounded request inputs

`src/routes/interactions.js:5` — the `drugs` array had `minItems: 1` and no ceiling, so any
authenticated caller could post thousands of names into `= ANY($1)` followed by the pairwise
interaction query. **Fixed:** `maxItems: 25`, `maxLength: 200` per item.

`src/routes/drugs.js:7` — the authenticated drug search had no `q` length cap while the *public*
route capped at 200, making the authenticated endpoint the more permissive of the two. **Fixed.**

Both are parameterized and so were never injection risks — this is resource-bound hardening.

### 4. Dependency advisories

`npm audit` at the time of this pass:

| Package | Advisories | Notes |
|---|---|---|
| `medguard-api` | 16 (10 moderate, 6 high) | Includes `find-my-way` (HTTP/2 DDoS) and `fast-uri` (host confusion via backslash authority delimiter) — both in Fastify's own dependency chain, both relevant to a deployed API. |
| `medguard` | 13 (3 low, 1 moderate, 9 high) | Includes a `vite` `server.fs.deny` bypass — dev-server only, not shipped. |

`npm audit fix` resolves most without breaking changes. One chain does not:
`@modelcontextprotocol/sdk` → `@hono/node-server` (path traversal in `serve-static` on Windows via
encoded backslash) is only "fixable" by **downgrading** the SDK to 1.24.3. Note that MedGuard does
not use `serve-static` — the advisory reaches it purely transitively — so the practical exposure here
is low and a downgrade may cost more than it buys.

**Recommended, not applied.** Rewriting both lockfiles wholesale is not an audit-pass change, and
the SDK question needs a deliberate call. Run `npm audit fix` in both packages as its own commit,
re-run both suites, and decide the SDK chain separately.

## Documented — unchanged from the previous audit

### 5. `DB_PASSWORD` rotation still outstanding

The live `medguard-api/.env` is untracked and holds a weak local password; an older one was noted as
leaked. Rotating a real credential is an operational action for the owner, not a code edit. Still
required before any shared or deployed database.

### 6. Firebase web API key is not a secret

The SPA ships `VITE_FIREBASE_API_KEY`. This is public by design — it identifies the project, it does
not authorize anything. Access control is the Admin SDK's `verifyIdToken` server-side. Noted because
it reliably looks like a leak in review.

## Confirmed still in place

Re-verified rather than assumed — each of these was a fix in the previous pass and each is still
holding:

| Control | Where | Note |
|---|---|---|
| Security headers | `src/app.js:41` | `@fastify/helmet` at defaults |
| CORS fail-fast in production | `src/config/index.js:7` | Throws if `CORS_ORIGIN` is unset when `NODE_ENV=production`, rather than defaulting to `*` |
| Dev-only localhost CORS | `src/app.js:28` | Any localhost port in dev; the allowlist is authoritative in prod |
| DB TLS validates certs by default | `src/config/db.js:13` | `DB_SSL_INSECURE=true` is an explicit, documented escape hatch |
| Emulator refused in production | `src/plugins/auth.js:13` | Throws at boot if `FIREBASE_AUTH_EMULATOR_HOST` is set with `NODE_ENV=production` — the emulator accepts forged tokens |
| Generic 500s | `src/plugins/errorHandler.js:14` | 4xx keep their message; everything else is "Internal Server Error", so internals never leak |
| Non-root container, pinned base | `Dockerfile:4,18` | `node:20.18.1-slim`, `USER node` |
| `.dockerignore` excludes secrets | `.dockerignore` | Covers `.env`, `.env.*`, `.git`, `test`, `db/data` — checked because `Dockerfile` does `COPY . .`, which would otherwise bake the live `.env` into the image |
| Stricter public rate limit | `src/routes/public.js:9` | 30/min per route, now actually per-client (Finding 1) |
| Public routes are interaction-free | `src/services/drugs.js:62` | `getPublicDrug` projects identity only; a test asserts `severity`/`level`/`mechanism`/ids are absent |

## The public/authenticated boundary

Worth stating plainly, because it is the one place where an ordinary refactor could quietly cause a
disclosure. `/api/public/drugs[/:name]` is unauthenticated and internet-facing. It must serve drug
**identity** only — name, generic, brands, class. Interaction and severity data are pharmacist-only.

The boundary is enforced structurally: the public routes call `getPublicDrug`, which returns an
explicit allowlist of fields and never queries `interactions`. It is not enforced by remembering to
strip fields at the route, which would fail the moment someone added a column.

Keep it that way. If a public surface ever needs more data, extend `getPublicDrug`'s projection
deliberately — do not point the public route at `getDrug`.

## MCP layer — where authentication now sits

*Updated after the MCP server moved to its own package (`medguard-mcp/`).*

`POST /mcp` no longer exists in this API. The MCP server is a separate deployable that reads the
REST API and **holds no credentials**: it forwards the caller's `Authorization` header upstream.
Authentication is therefore entirely the API's job, which is the right place for it — there is only
one thing to get right, and it is the thing that owns the data.

Two consequences for this review:

- **The service key widened from one route to four.** `authenticateClient` (Firebase **or**
  `MEDGUARD_SERVICE_KEY`) now guards `routes/{drugs,interactions,classes}.js`, where before
  `authenticateMcpClient` guarded only `/mcp`. No new data is exposed — the five MCP tools already
  reached exactly this data — but it is a wider surface for the same credential, and it is on the
  record. Reasoning in [`infra-docs.md`](./infra-docs.md).
- **The rate limit degrades for MCP traffic.** Every request from the MCP service arrives from that
  service's IP, so `trustProxy` cannot separate the agents behind it and they share one bucket. A
  documented limitation, not a fix — see [`infra-docs.md`](./infra-docs.md).

Unchanged in principle: the routes that expose interaction and severity data must stay
authenticated. `medguard-mcp` deliberately does not authenticate anyone itself, so an unauthenticated
call reaches the API and is refused there — surfacing to the model as a failure, never as an empty
(and falsely reassuring) result. That behaviour is pinned by a test.
