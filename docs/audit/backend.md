# Backend Review — API correctness & the service-layer contract

`medguard-api`: Fastify 5, node-postgres, an MCP server, and a service layer that is the single
source of truth for SQL. The layering is clean and got cleaner since the last audit — routes and MCP
tools both call the same `src/services/*` functions, severity is never re-derived, and cross-cutting
plumbing (error handler, shared schemas, pool config) is shared rather than copied.

The one serious finding is not about layering. It is about a service function that answered a
different question than its callers thought they were asking.

## High

### 1. An unresolved drug name was reported as "compatible"

`src/services/interactions.js:21`

`resolveDrugIds` returned only the ids it *found*, discarding which inputs matched nothing:

```js
return res.rows.map((r) => r.drug_id);
```

Every caller then read "not found" as "no interaction":

- `checkPair` returned `null` when either side was unresolved, and the MCP tool turned `null` into
  reassurance (`src/mcp/server.js:38`):

  ```js
  text: `No known interaction between ${drugA} and ${drugB} (compatible).`
  ```

  So asking about a drug the dataset has never heard of produced *"compatible"*.
- `checkInteractions` silently dropped the unresolved name, and with fewer than two resolved ids
  returned `[]` — which `/check` renders as the green "No interactions found" panel.
- `listForDrug` returned `[]`, identical to a known drug with nothing on record.

A typo, a drug outside DDInter's 1,916, and a genuinely clean pair were indistinguishable. This
contradicts the project's core framing more directly than a wrong severity would: the tool was
asserting safety about a lookup it had never performed.

It also fails in the worst direction for the agent layer. An LLM relays the words a tool gives it,
so an ADK agent reading "compatible" reports compatibility, confidently, for a nonexistent drug.

**Fixed.** `resolveDrugIds` now returns `{ ids, unresolved }`, matching each supplied name against
the drugs table and reporting the misses in the caller's original spelling:

```sql
SELECT d.drug_id, q.name AS matched_query
  FROM unnest($1::text[]) AS q(name)
  JOIN medguard.drugs d
    ON lower(d.drug_name) = q.name
    OR lower(d.generic_name) = q.name
    OR EXISTS (SELECT 1 FROM unnest(d.brand_names) b WHERE lower(b) = q.name)
```

`checkInteractions` and `listForDrug` return `{ interactions, unresolved }`; `checkPair` returns
`{ interaction, unresolved }`, so `null` (no row, both drugs known) is distinct from unresolved.
Propagated outward:

- `POST /api/interactions/check` carries `unresolved` in the envelope.
- `GET /api/interactions/:drug` returns **404** for a drug absent from the dataset, so an empty list
  unambiguously means "nothing on record for a known drug".
- The MCP tools say *"Not in the reference data … this is NOT a finding of compatibility"* and never
  the word "compatible" for an unresolved name. The server `instructions` now state the distinction
  explicitly, and the tool descriptions carry it too, since a model reads those.
- `/check` shows an amber strip naming the drugs and suppresses the all-clear panel.

`checkPair` keeps its two-sided pair condition (each side resolved separately). Merging both names
into one id list would be shorter, but one input name can match more than one drug — a brand shared
across records — and a merged list would let two candidates for the *same* input pair with each
other.

Covered by tests at three levels: route (`test/api.test.js`), tool text (since moved to
`medguard-mcp/test/server.test.js`,
including an assertion that the word "compatible" is absent), and the real dataset
(`test/integration.test.js`, using a name that genuinely isn't in DDInter).

## Medium

### 2. Unbounded request inputs

`src/routes/interactions.js:5`

```js
drugs: { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 },
```

A floor and no ceiling. Any authenticated caller could post thousands of names straight into
`resolveDrugIds`' `= ANY($1)` and then the pairwise interaction query.

**Fixed:** `maxItems: 25` (well clear of the UI's 10-slot ceiling) plus `maxLength: 200` per item.

`src/routes/drugs.js:7` — the authenticated search passed no `qMaxLength` while the public route
capped at 200, so the *authenticated* endpoint was the more permissive of the two.
`searchSchema` already took the option. **Fixed** by passing it.

### 3. `zod` was a phantom dependency

`src/mcp/server.js:2` requires `zod` directly. It was absent from `package.json`, resolving only as
a transitive dependency of `@modelcontextprotocol/sdk` (installed: 4.4.3). Any SDK bump that drops
zod or moves to a new major breaks the MCP server at runtime — including inside the Cloud Run image,
where `npm ci --omit=dev` would faithfully install whatever the SDK now depends on.

**Fixed:** declared `"zod": "^4.4.3"`. The lockfile diff is 2 insertions — no transitive drift.

## Low / documented

### 3b. An unbounded list endpoint, priced in agent context

*Found 2026-07-25, after the MCP became an LLM's data path.*

`GET /api/interactions/:drug` accepted only a `severity` filter — no `limit`, no `offset`, no counts.
Warfarin returns **864 rows**, and once an agent is the consumer that is not a bandwidth question but
a context bill: **~49,700 tokens in one tool call**, roughly a quarter of a 200k window. Worse, a
caller could not even ask "how many?" without pulling all of them.

Measured breakdown of the 198,670-byte payload: ~37% was the queried drug and its ATC class repeated
once per row (it is on one side of every row), and 7.8% was `mechanism`, NULL on every row.

**Fixed** at the REST layer, which is the right one — the MCP should not fetch 200 KB to discard it:

- `limit` (default 20, max 200) and `offset`.
- `total` and `counts: { critical, caution }` from a small aggregate, so "how many, and how bad?"
  costs a few tokens instead of 49,700.
- Rows name the **other** drug only; the queried one is implicit.
- `mechanism` dropped from the projection (see below).

Result: ~49,700 → ~890 tokens, verified end to end through the MCP against the live database, with
the reported counts cross-checked against a direct `SELECT`.

### 3c. `ORDER BY i.severity` buried every critical

`'caution' < 'critical'` alphabetically, so the existing ordering put cautions first. Harmless while
every row came back — and a live bug the moment paging landed, since page one of Warfarin would have
been 20 cautions with the first critical at row ~732. Replaced with an explicit most-severe-first
ordering and covered by an integration test that asserts page one leads with criticals.

Worth noting as a category: this was latent, correct-looking code that only became wrong because of
a change elsewhere. The paging work would have shipped a triage tool that hid the dangerous findings.

### 4. `mechanism` can never be populated — now removed

`db/schema.sql:47` defines it, and the comment is honest about why it's empty:

```sql
mechanism TEXT,  -- NULL: DDInter bulk export carries no per-pair mechanism
```

The column is NULL for all 138,628 rows, yet it was selected in `INTERACTION_COLS`, returned by every
service function, and rendered by `SeverityBlock.vue` as a `Mechanism` row that could never appear.

Flagged and left alone in two earlier passes as merely untidy. It stopped being untidy once the
consumer was an LLM: 7.8% of every interaction payload, paid in context tokens, to say nothing.

**Fixed:** dropped from the projection, and the dead `v-if` removed from the template. The database
column stays, so sourcing mechanism data later is a one-line change to `INTERACTION_COLS`.

The lesson is worth more than the fix: "harmless dead weight" is a judgement about the consumer, and
the consumer changed.

### 5. `severity = 'compatible'` is a value nothing writes

`severityFromLevel()` only ever returns `critical` or `caution`; `compatible` is exclusively the
absence-of-row case. The previous audit removed it from the route and MCP filter enums, but it
remains permitted by the schema CHECK (`db/schema.sql:50`) and present in the frontend display map.
Both are harmless — the display entry is legitimately used for the "no interaction" UI state — but a
future contributor could reasonably read the CHECK as evidence that such rows exist and write a
query filtering for them, which would silently return nothing. Worth a comment on the constraint if
it is ever revisited; not worth a migration on its own.

### 6. Brittle `severity.toUpperCase()` in MCP output

`src/mcp/server.js` assumes `severity` is a non-null string. It is `NOT NULL` in the schema, so this
is safe today. Carried over from the previous audit unchanged; still not worth defensive noise.

## Test coverage

Backend suite: **34 tests, all passing** (was 27). Structure is sound — unit (`severity.test.js`),
route-level with a mocked `pg` (`api.test.js` via `test/helper.js`), MCP over an in-memory transport
(`mcp.test.js`), and integration against the real loaded database (`integration.test.js`, which
auto-skips when `DB_NAME` is unset so CI needs no database).

Added this pass, all targeting Finding 1 and the input bounds:

| Test | Level | Pins |
|---|---|---|
| `interactions/check reports names it could not resolve` | route | `unresolved` echoed in the caller's spelling |
| `interactions/check caps the drug list` | route | 26 names → 400 |
| `interactions/:drug 404s for a drug absent from the reference data` | route | empty list ≠ unknown drug |
| `checkInteraction never calls an unrecognised drug compatible` | MCP | the exact word is absent from the tool text |
| `listInteractionsBySeverity distinguishes an unknown drug…` | MCP | 0-interactions vs not-in-data |
| `an absent drug is reported as unresolved, not as compatible` | integration | all three services, real dataset |
| `a brand name resolves through checkInteractions` | integration | brand↔generic still resolves after the SQL rewrite |

The route mocks now branch on the resolve query (`text.includes('matched_query')`) and resolve only
a declared set of names, so a test can express "this drug exists, that one doesn't" — which the
previous single-return mock could not.

Remaining gap, unchanged from the last audit: `test/helper.js`'s `fakeAuth` checks only that a
Bearer token is *present*, never that it is valid. That is the right trade for offline route tests,
but it means no test exercises real Firebase verification. Worth one emulator-backed test if the
auth plugin is ever changed.

## Confirmed good

- SQL is uniformly parameterized. The only string-built SQL is a static column list
  (`INTERACTION_COLS`), the optional `severity` filter fragment (a bound `$2`, not interpolation),
  and the import's `CASE`, generated from a fixed whitelist of the four DDInter levels.
- The severity single source of truth is real, not aspirational: `db/import-ddinter.js:26` calls
  `severityFromLevel()` to emit its SQL `CASE` arms rather than hardcoding a second mapping.
- `POST /api/chat` correctly returns `501`, auth-gated, pending the ADK agent.
- `/mcp` is a clean stateless streamable-HTTP transport with correct `headersSent` guarding and
  transport/server cleanup on `close`.
- The public routes call `getPublicDrug`, which projects identity fields only and never touches the
  interactions table — enforced by a test that asserts the forbidden keys are absent rather than
  merely checking the happy path.
- `poolConfig()` is genuinely shared by the API pool, the enrichment script, and the integration
  test, so DB connection behaviour cannot drift between them.
