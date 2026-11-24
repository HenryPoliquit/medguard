# medguard-mcp

MCP server for the [MedGuard](../README.md) drug-interaction reference API. Exposes drug-interaction
and drug-identity lookups as tools any MCP client can call — a Google ADK agent, Claude Desktop, the
MCP Inspector.

**Every severity value is a fixed lookup against published DDInter 2.0 data, never model-generated
clinical advice.** This package is what makes that structural rather than aspirational: it holds no
database handle and writes no SQL, so it can only relay a severity the API returned. There is no code
path here that could invent one.

## Tools

All ten are read-only lookups, annotated `readOnlyHint`.

| Tool | Returns | Typical cost |
|------|---------|---|
| `checkInteraction` | The interaction between exactly two drugs | ~80 tok |
| `checkInteractions` | A whole 2–25 drug regimen cross-checked in one call | ~780 tok (5 drugs) |
| `listInteractionsBySeverity` | Totals + severity split + a **capped page**, most-severe-first | ~890 tok |
| `getDrugInfo` | One drug's generic/brand names and ATC class — no interaction data | ~60 tok |
| `searchDrugs` | Partial or misspelled name → canonical names; identity only | ~80 tok |
| `getMedicineRecord` | One medicine's classes, formulary listing, supply class, forms and strengths by country, and any US boxed warning as published | ~300 tok (Paracetamol, one country) |
| `listBrands` | Every brand of one medicine in one country, alphabetical and paged | ~90 tok (5 rows) |
| `getProductRecord` | One product's ingredients, each register's record, and a US product's own label | ~1,000 tok (Biogesic) |
| `listClassMembers` | The medicines in an ATC class or prefix, optionally in one country | ~90 tok |
| `listMedicines` | The medicines in a body system, by letter or by country, alphabetical and paged | ~160 tok (5 rows) |

These say what is on record, never which medicine to use. MedGuard records no uses of a medicine, so
a class or a body system is never a way to find medicines for a symptom: every list says it is
alphabetical and no ranking, carries no product counts, and says sharing a class does not make
medicines interchangeable.

### Token budget

Tool output is charged to the calling agent's context, so the REST API does the trimming rather
than this server fetching everything and discarding it.

`listInteractionsBySeverity` is the one that matters: Warfarin has 864 interactions, and returning
them all cost **~49,700 tokens** in a single call. It now leads with the totals — *"864 interactions
on record — 133 critical, 731 caution"* — and returns one capped page (default 20, max 200,
`offset` to page). **~890 tokens**, a 98% cut, and for most questions the first sentence is already
the answer.

The page always announces itself as a page. A silently truncated list is worse than a long one: a
model would treat 20 of 864 as exhaustive and reason from it.

`getMedicineRecord` and `listBrands` are the one exception to REST doing the trimming: they fetch one
medicine's whole page (Paracetamol's is 182 KB) and relay a summary or a page of it, because the
website needs that page whole. What reaches the model is still small. A paged REST route is the
upgrade if this ever shows in latency. Reading forms needs the website's modified-release word list,
which `MODIFIED_RELEASE` in `src/server.js` copies, and a test holds the two equal.

Fixed overhead is ~2,200 tokens per turn for the ten tool schemas plus the server instructions.
Note both `content` and `structuredContent` must be assumed billable — clients disagree about which
they forward to the model — so neither is allowed to grow.

### The one behaviour worth knowing

The tools distinguish **"no known interaction"** (a finding from the data) from **"not in the
reference data"** (no lookup happened). Those are opposite clinical answers, and a model relays
whichever word it is handed — so an unrecognised drug is never described as compatible, safe, or
interaction-free. An unreachable API is likewise reported as a failure, never as an absence of
findings.

If a lookup reports a drug is not in the reference data, `searchDrugs` is the recovery path.

## Auth

This server holds **no credentials**. Over HTTP it forwards the caller's `Authorization` header
verbatim to the MedGuard API, which decides whether it is good. Every upstream call is attributed to
whoever made the MCP request, and the same deployment can serve many users.

The API accepts either a Firebase ID token or its `MEDGUARD_SERVICE_KEY`.

## Running

```sh
npm install
cp .env.example .env      # set MEDGUARD_API_URL
```

**HTTP** — for remote clients such as an ADK agent:

```sh
MEDGUARD_API_URL=http://localhost:3000 npm start     # POST http://localhost:3001/mcp
```

Stateless: no session id, POST only (`GET /mcp` answers 405 with `Allow: POST`). `GET /health` is a
liveness check and deliberately does not probe the upstream API.

**stdio** — for local clients. There is no inbound header here, so the user's own credential comes
from `MEDGUARD_TOKEN`:

```sh
MEDGUARD_API_URL=http://localhost:3000 MEDGUARD_TOKEN=... npm run start:stdio
```

Claude Desktop (this package is not published to npm, so point at your clone; never `npx` a
package of this name, which anyone could publish):

```json
{
  "mcpServers": {
    "medguard": {
      "command": "node",
      "args": ["/path/to/medguard/medguard-mcp/bin/stdio.js"],
      "env": {
        "MEDGUARD_API_URL": "http://localhost:3000",
        "MEDGUARD_TOKEN": "..."
      }
    }
  }
}
```

## Run your own copy

The MCP server needs a MedGuard API to read from, and the API needs its database. Everything runs
on your own machine, and no model, Firebase project or cloud account is involved:

1. **The API and its database.** Follow [`../medguard-api/README.md`](../medguard-api/README.md):
   create the `medguard_app` login and the database, then `npm run db:rebuild`, which builds the
   whole database from the committed data.
2. **A service key.** Generate one, `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`,
   and set it as `MEDGUARD_SERVICE_KEY` in `medguard-api/.env`, then `npm start` there.
3. **This server.** `npm install` here, then give your MCP client the stdio command above with
   `MEDGUARD_API_URL=http://localhost:3000` and `MEDGUARD_TOKEN` set to the same key.

The key is a shared secret between two processes on your machine. It opens the reference lookups
only: never the account, chat or admin routes.

**The data is not open source.** DDInter's interaction data is CC BY-NC-SA 4.0, so a copy you run
may not be used commercially, and anything that shows its results must credit DDInter. See
[`../NOTICE`](../NOTICE) and `medguard-api/db/data/README.md`.

Google ADK — note the toolset must be built synchronously for Agent Engine deployment, and ADK cannot
refresh these headers, which is why the credential is long-lived:

```python
McpToolset(
    connection_params=StreamableHTTPConnectionParams(
        url="https://medguard-mcp.example.run.app/mcp",
        headers={"Authorization": f"Bearer {os.environ['MEDGUARD_SERVICE_KEY']}"},
    )
)
```

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `MEDGUARD_API_URL` | yes | The MedGuard REST API to read from |
| `PORT` | no | HTTP listen port (default 3001; Cloud Run injects it) |
| `MEDGUARD_TOKEN` | stdio only | The local user's MedGuard credential |

## Tests

```sh
npm test
```

`test/server.test.js` drives the tools over an in-memory transport against a stubbed REST client.
`test/http.test.js` stands up both this server and a fake MedGuard API on real ports, then drives
them with a real MCP client — covering the stateless handshake, the 405, and that the caller's
credential reaches the API unchanged.

Neither needs a database, an upstream, or secrets.

## Deploying

`Dockerfile` targets Cloud Run (pinned base, `npm ci --omit=dev`, non-root). `MEDGUARD_API_URL` is
the only required configuration.

Known limitation: with pass-through auth, the MedGuard API sees every request coming from this
service's IP, so its per-IP rate limit treats one MCP deployment as a single client no matter how
many agents sit behind it.

## Licence

The code is Apache-2.0 ([`../LICENSE`](../LICENSE)); the data it relays is not (see above).
