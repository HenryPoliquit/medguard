# MedGuard — Audit: what to remove, what to improve

**Date:** 2026-08-30 · **Branch:** `develop` @ `a6963a0` · **Scope:** whole repository —
`medguard/` (SPA), `medguard-api/`, `medguard-mcp/`, `medguard-agent/`, `db/`, CI, infra, docs.

Companion document: [`2026-08-30-feature-research.md`](./2026-08-30-feature-research.md) — proposed
new features with the data-source research behind each.

## Verified during this pass

Everything below was run, not assumed:

| Suite | Command | Result |
|---|---|---|
| API | `medguard-api && npm test` | **89 pass**, 0 fail |
| MCP | `medguard-mcp && npm test` | **38 pass**, 0 fail |
| SPA | `medguard && npm run test` | **49 pass**, 0 fail |
| SPA lint | `medguard && npx eslint .` | clean |
| OpenAPI | `node scripts/openapi.js` then `git diff` | no drift — the committed spec matches the routes |

The central invariant still holds end to end: one `severityFromLevel()`, the import's `CASE` is
generated from it, the services read the stored column, the MCP relays it, the SPA maps appearance
only. Nothing in this audit challenges that. **One exception is in §B1** — the *grounding* claim
that sits beside it is currently measured wrong.

Not verified: the DB integration tests need a live Postgres, and the agent's `pytest` was not run in
this pass. Findings that depend on either are marked.

---

# Part A — Remove

Ranked biggest cut first. Tags: `delete:` dead code · `yagni:` abstraction/config with no user ·
`shrink:` same logic, fewer lines.

## A1 — `delete:` the whole sign-up page. It is a broken journey, not a feature. **~330 lines**

`medguard/src/views/SignupView.vue` (307 lines) calls `createUserWithEmailAndPassword`
(`SignupView.vue:160`). Client self-signup is **disabled at the Firebase project level**
(`client.permissions.disabledUserSignup: true`), and CLAUDE.md says it must stay that way — account
creation *is* the access-control boundary.

So the page cannot succeed. Worse, the path to it is live and advertised:

- `medguard/src/views/LoginView.vue:108-109` — *"No account? **Create one**"* → `/signup`
- `medguard/src/router/index.js:31-37` — the route
- `SignupView.vue:150` — the error map handles `auth/operation-not-allowed` but **not**
  `auth/admin-restricted-operation`, which is what Firebase actually returns when signup is
  disabled. The user sees the raw Firebase string.

CLAUDE.md already states the intended behaviour — *"there is no sign-up UI, the login page says
Request access"* — and the code does not match it. This is the largest single deletion in the repo
and it also fixes a user-visible defect.

**Cut:** delete `SignupView.vue`, delete the route, change the login footer to a *Request access*
line pointing at `/contact`. Keep `src/util/validation.js` — `LoginView.vue:121` still uses it. The
view's scoped `<style>` also duplicates LoginView's shell wholesale; the file's own comment admits
it (*"Deliberately the same shell as LoginView"*), so roughly a third of those 307 lines are copied
CSS that goes with it.

## A2 — `shrink:` the four-column name-match SQL is copy-pasted four times

The `drug_name / generic_name / brand_names / alt_names` resolution OR-chain — the thing CLAUDE.md
calls out as *"preserve this in anything new that resolves a drug name"* — exists in four places:

| File | Line | Caller |
|---|---|---|
| `medguard-api/src/services/drugs.js` | 51 | `getDrug()` |
| `medguard-api/src/services/drugs.js` | 123 | `parsePrescription()` |
| `medguard-api/src/services/interactions.js` | 46 | `resolveDrugIds()` |
| `medguard-api/src/services/users.js` | 184 | `addMedication()` |

Four copies of a rule the project describes as an invariant is four places for it to drift. The
multi-jurisdiction brand work (F1) touches drug-name resolution across four countries; the copy that
gets forgotten is the bug.

**Cut:** one exported SQL fragment, e.g.

```js
// src/services/nameMatch.js
export const nameMatches = (alias, param) => `
     lower(${alias}.drug_name)    = ${param}
  OR lower(${alias}.generic_name) = ${param}
  OR EXISTS (SELECT 1 FROM unnest(${alias}.brand_names) b WHERE lower(b) = ${param})
  OR EXISTS (SELECT 1 FROM unnest(${alias}.alt_names)  a WHERE lower(a) = ${param})`;
```

Interpolation here is safe and stays safe: both arguments are code-supplied identifiers, never
request data — the values remain bound parameters. `searchDrugs()` (`drugs.js:34`) uses `ILIKE`
rather than `=` and stays as it is; do not force it into the same helper.

## A3 — `delete:` duplicated interaction-readout markup across two views. **~80 lines net**

`InteractionsView.vue` and `DashboardView.vue` render the *same envelope* —
`{ interactions, unresolved, duplications }` — through separately written markup and separately
written scoped CSS:

| Block | `InteractionsView.vue` | `DashboardView.vue` |
|---|---|---|
| unresolved strip | ~87-97 | 145-148 |
| summary + counts | 113-127 | 150-156 |
| `SeverityBlock` list | 130-137 | 158-165 |
| all-clear panel | below | 167-173 |
| duplication panel | below | 175-185 |
| `.results-summary` / `.count-chip` CSS | scoped | scoped, 339-341 |

`SeverityBlock` was already extracted; the panel *around* it was not. These are the two surfaces
CLAUDE.md most wants kept in step — `me.js` says the envelope exists *"so the two surfaces cannot
drift apart"* — and the UI has drifted anyway: the checker styles its count chips by severity, the
dashboard does not.

**Cut:** one `<InteractionReadout>` component taking `interactions`, `unresolved`, `duplications`
and a `disclaimer` prop. Both views pass their store. The patient/pharmacist wording difference
stays a prop, not a fork.

## A4 — `delete:` dead CSS rules. **~38 lines**

Verified unreferenced anywhere in `src/`. (`.v-*` overrides and `.page-enter-*` were checked and
**are** live — `App.vue:6` has `<transition name="page">`.)

- `medguard.css:139-145` — `.rule-top`, `.rule-bottom`, `.rule-thin`, `.rule-double`
  (`EditorialHeader.vue` uses `.with-rule`, not these)
- `medguard.css:166-172` — `.btn-amber` + hover
- `medguard.css:181-192` — `.tab-btn` + hover
- `medguard.css:193-202` — `.active-btn` + `::before`

## A5 — `delete:` `@vitejs/plugin-vue-jsx`. **-1 dependency**

`medguard/vite.config.js:5,12` registers it. No `.jsx`/`.tsx` file exists anywhere in `src/`. It is
a scaffold leftover in a repo whose CLAUDE.md says dependencies are *"kept to what the platform does
not already do"*.

## A6 — `delete:` `medguard/vercel.json` — the SPA is not on Vercel. **-1 file**

`vercel.json` configures a Vercel SPA rewrite, but every deployment fact in CLAUDE.md points at
Firebase Hosting (`medguard-501507.web.app` / `.firebaseapp.com` are the authorized domains). There
is **no `firebase.json` or `.firebaserc` anywhere in the repo** — so the file describing the real
deployment is missing and the file describing a fictional one is committed. See **B4**.

## A7 — `delete:` retired Auth-emulator remnants in the API. **~6 lines**

CLAUDE.md: *"The Auth emulator is retired… `FIREBASE_AUTH_EMULATOR_HOST` … gone from the env
files"*. The API still carries dev instructions for it:

- `src/plugins/auth.js:20-21` — *"Dev: set FIREBASE_AUTH_EMULATOR_HOST …"*, instructions for a path
  that no longer exists
- `src/plugins/auth.js:36-38` — the "emulator in use" log line, unreachable

**Keep** `auth.js:25-27` (the production guard). CLAUDE.md declares it a deliberate backstop; a
five-line guard against forged tokens is not where to save lines.

## A8 — `delete:` columns nothing writes, and one CHECK value nothing stores

| Column | Where | Status |
|---|---|---|
| `patients.display_name` | `schema.sql` | never written, never read |
| `patient_medications.note` | `schema.sql` | **read** (`users.js:158`) and **published** (`me.js:31`, `medicationRow`) but never written — the API promises a field that is always `null` |
| `drug_classes.source` | `schema.sql` | constant `'RxClass'` on every row |
| `interactions.severity` CHECK allows `'compatible'` | `schema.sql` | no row ever stores it — absence *is* compatible, and `routes/interactions.js:24-26` already says so |

`note` is the one worth acting on: an always-null field in a published OpenAPI response is a promise
the API does not keep. Either drop it from `medicationRow` and the SELECT, or wire it to the "why am
I taking this" free-text field it was clearly meant for. Do not leave it half-built.

The other three are one-line schema noise — mention, and take them only if you are editing
`schema.sql` anyway. That file is idempotent and re-run on live databases, so a `DROP COLUMN` needs
the same `IF EXISTS` discipline as the `ADD COLUMN`s already there.

## A9 — `shrink:` `useEditorialDate`'s `short` variant has no caller

`medguard/src/composables/useEditorialDate.js` exports `long` and `short`. All three call sites
(`DashboardView.vue:227`, `PrivacyView.vue:103`, `TermsView.vue:74`) destructure `long` only. The
`style` parameter is a config nobody sets; its test file is the only thing keeping `short` alive.

## A10 — `yagni:` the graphify hook hardcodes one machine's absolute path

`.claude/settings.json` — `C:\Users\PERSONAL\.local\bin\graphify.EXE`. A committed, shared file that
works on exactly one developer's Windows box. Either make it bare `graphify` (resolved from `PATH`)
or move it to `.claude/settings.local.json`, which `.gitignore` already excludes.

---

## Removal totals

| # | Item | Lines | Deps | Files |
|---|---|---|---|---|
| A1 | signup page + route + link | ~330 | | −1 |
| A2 | name-match SQL fragment | ~15 | | +1 |
| A3 | interaction-readout component | ~80 | | +1 |
| A4 | dead CSS | ~38 | | |
| A5 | `@vitejs/plugin-vue-jsx` | 2 | **−1** | |
| A6 | `vercel.json` | 12 | | −1 |
| A7 | emulator remnants | ~6 | | |
| A8 | dead columns / phantom `note` field | ~8 | | |
| A9 | `useEditorialDate` short | ~6 | | |

**net: −~480 lines, −1 dependency, −2 files.**

Nothing here is a correctness bug except **A1** (a broken journey) and **A8** (`note`, a published
field that is always null). The rest is weight.

---

# Part B — Improve

## B1 — `grounded` counts the agent's own skill loader as evidence of a lookup. **Fix first.**

`medguard-agent/server.py:78` and `run_grounding_eval.py:87` both compute:

```python
"grounded": bool(tool_calls)
```

`tool_calls` collects **every** function call the model made, and the agent has two local tools that
are not lookups: `load_skill` and `load_skill_resource`, which by design *cannot reach drug data*
(`local_skills.py`). So an answer where the model loaded `severity-and-negatives`, called no MCP
tool, and then recited a severity **from its training data** comes back to `/api/chat` as
`grounded: true` — and the SPA renders it as reference data instead of flagging it unverified.

That is precisely the failure the whole topology exists to prevent, and it is also the number the
report's grounding evaluation prints (`run_grounding_eval.py:157-160`).

**Fix** — one predicate in both places, keyed off the list that already exists
(`medguard_agent/agent.py` → `CURATED_TOOLS`):

```python
grounded = any(c["tool"] in CURATED_TOOLS for c in tool_calls)
```

Then add the test: an answer whose only tool call is `load_skill` must be `grounded: false`.
`test_agent.py:220` asserts `grounded is True` and would not catch this.

## B2 — the patient shelf bypasses the documented 25-drug cap

`POST /api/interactions/check` caps `drugs` at `maxItems: 25` (`routes/interactions.js:18`) with the
stated reason: *"so the resolve + pairwise queries can't be handed an unbounded `ANY($1)` array"*.

Its sibling has no such cap. `addMedication()` (`services/users.js:175`) enforces no shelf size, and
`GET /api/me/medications/check` (`routes/me.js:158`) feeds the **entire** shelf into the same
`checkInteractions()`. A patient account can add 500 medicines and then call the uncapped path.

**Fix:** a shelf ceiling in `addMedication()`. 25 matches the sibling route and the MCP tool, and is
far above any real medicine list. Return the same "not added, and here is why" shape the unresolved
case already uses, so the UI needs no new state.

## B3 — CI does not check the committed OpenAPI spec for drift

`medguard-api/openapi.json` (2,385 lines) is generated by `scripts/openapi.js` and currently
matches — I regenerated it and `git diff` was empty. Nothing enforces that. The whole argument for
committing a generated artifact is that it is the published contract; a stale one is worse than no
file, and CLAUDE.md already records that *"README has gone stale twice already"*.

**Fix:** one step in `.github/workflows/test.yml`, api job:

```yaml
      - run: npm run openapi && git diff --exit-code openapi.json
```

## B4 — the SPA's real deployment is not in the repo

There is no `firebase.json` and no `.firebaserc`, yet the SPA is served from Firebase Hosting. The
front end's deploy is a command somebody remembers rather than a file anyone can read — while
`medguard-api`, `medguard-mcp` and `medguard-agent` each ship a `Dockerfile`, a `.dockerignore` and
a `.gcloudignore`. The one deployable that users actually see is the one with no committed deploy
config. Add `firebase.json` (with the SPA rewrite `vercel.json` currently describes for the wrong
platform) and delete `vercel.json` per **A6**.

## B5 — Cloud SQL backups: CLAUDE.md declares the no-backup position obsolete, and it is still in force

CLAUDE.md, verbatim: *"The no-backups position is now **OBSOLETE** and must be revisited before the
next deploy."* `patient_medications` is health data and is not regenerable from committed inputs.
The document also records the two facts that make Cloud SQL's automated backups the wrong tool here
(they do not run while the instance is stopped — its normal state — and they are deleted with the
instance).

**The recommendation that follows from the project's own analysis** is the GCS export, not automated
backups:

```
gcloud sql export sql medguard-db gs://<bucket>/medguard-$(date +%F).sql.gz --database=medguard
```

Run it while the instance is up, before stopping it after a demo — one line added to whatever
already stops the instance. This is the only finding in this document that risks losing real user
data.

## B6 — `docs/audit/README.md` is dated 2026-07-25 and its own header says it is superseded

The audit index carries a `SUPERSEDED IN PART` banner and describes a system with no PII surface.
Since then: two account tiers, a patient medicine shelf, PRC-licence approval, a live GCP
deployment, and these two documents. Add them to the index's report list, or the next reader starts
from the stale one. Cheap, and it matters because `docs/audit/` is one of only two tracked subtrees
under `docs/`.

## B7 — `docs/report/` is untracked despite being explicitly un-ignored

`git status` shows `?? docs/report/`, while `.gitignore` carries a deliberate `!docs/report/` rule
with a comment explaining it. The BSc report's Markdown chapters, measured evidence and figures are
therefore not in version control. Almost certainly an oversight rather than a decision —
`git add docs/report` is the whole fix.

## B8 — the SPA lint script is a trap that CI already works around

`package.json` — `"lint": "eslint . --fix"`. CI deliberately runs `npx eslint .` instead, with a
comment explaining that `npm run lint` would rewrite files rather than fail. The script is the
problem and the workaround is documented in two places. Rename it: `"lint": "eslint ."` and
`"lint:fix": "eslint . --fix"`. Then CI can call the script and the comment can go.

## B9 — `medguard-api/src/db/index.js` logs a failed DB connection and starts anyway

```js
} catch (err) { fastify.log.error('Database connection failed', err); }
```

The API boots "healthy" with no database. `/health` then reports OK and every data route 500s. On
Cloud Run with `min-instances=0`, that turns a Cloud SQL misconfiguration into a service that looks
up and answers wrongly, rather than a deploy that fails visibly. Either rethrow, or — if
booting-without-DB is deliberate for local work — have `/health` report the pool state so the
condition is visible. Not urgent at ~10 users; the wrong shape if this ever matters.

## B10 — import `CURATED_TOOLS` from the package, not the shim

Not a defect; recorded so it is not "found" again. `medguard-agent/agent.py` re-exports from
`medguard_agent/agent.py` because Agent Engine ships a package, and `server.py:24` imports through
that shim. When B1's fix needs `CURATED_TOOLS`, import it from `medguard_agent.agent` (the real
module), so the deployed package does not depend on a file that exists only for local tooling.

---

# Part C — Deliberate, leave alone

Things that look like findings and are not. Recorded so a future pass does not "fix" them.

- **`firebase-admin` at 41 MB with an open advisory.** Decided, documented, and the advisory is in a
  Firestore path the app never loads. Not pending.
- **`medguard-mcp` as a separate network hop.** The boundary is the product. Collapsing it back into
  the API would be the most tempting and most wrong simplification in this repo.
- **No pairwise `checkPair()` in the service layer.** Deliberately deleted; a pair is
  `checkInteractions` with two names.
- **`mechanism` kept in the schema but not projected.** Documented; the column costs nothing.
- **Three denormalisations** (`brand_names`/`alt_names` arrays, `interactions.severity`,
  `drugs.class_atc`). Each has a consistency assertion in `test/integration.test.js`.
- **Both `content` and `structuredContent` carrying the answer in MCP tools.** Clients disagree
  about which they forward; both must carry it.
- **The static `MEDGUARD_SERVICE_KEY`.** The ADK constraint that forced it is lifted, but the
  replacement is a design change (forward the pharmacist's own token end to end), not a
  substitution. Correctly recorded as future work.
- **`docs/audit/` findings written in past tense and not rewritten.** An audit is a record of what
  was reviewed and when.
