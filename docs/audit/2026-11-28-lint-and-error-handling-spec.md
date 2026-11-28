# Lint in every package, and the error handling it finds (spec, 2026-11-28)

Owner, 2026-11-28: "I prefer we use lint so that you can also debug efficiently", then option A, "so
that future changes made by agents will see errors easily". Until now only `medguard/` was linted.

## What changes

Each package gets a lint command, CI runs it, and it fails on any finding. No `--fix` in the command
CI runs, as in the website.

| Package | Command | Linter | Config |
|---|---|---|---|
| `medguard-api` | `npm run lint` | ESLint 9, `eslint-plugin-n`, typed rules from `typescript-eslint` | `eslint.config.js`, `jsconfig.json` |
| `medguard-mcp` | `npm run lint` | the same | the same |
| `medguard` | `npm run lint` (exists) | adds the typed rules | `eslint.config.js` |
| `medguard-agent` | `ruff check .` | Ruff | `ruff.toml` |

All dev-only: the API and MCP images run `npm ci --omit=dev`, and Ruff stays out of
`requirements.txt`, which `deploy.py` parses and Agent Engine must match exactly; CI installs it on
its own (`pip install ruff==0.17.6`).

### Rules, and why each one

The point is the errors that hide: a failure that never reaches a log or the reader.

- `@typescript-eslint/no-floating-promises`: a promise nobody awaits or catches. Its rejection is
  unhandled, which in Node can stop the process and in the browser is lost.
- `@typescript-eslint/no-misused-promises`: an `async` function where a plain callback is expected
  (an event handler, `process.once`), so its rejection goes nowhere. In `.vue` templates it is off
  for attributes, since Vue handles an async handler's promise.
- `@typescript-eslint/only-throw-error`, `prefer-promise-reject-errors`: a thrown or rejected value
  that is not an `Error` carries no stack.
- `no-empty` (empty `catch` included, from `js.configs.recommended`): a swallowed error must say why
  in a comment.
- `preserve-caught-error` (ESLint 9.35+): a new error thrown from a `catch` keeps the original as
  `cause`, so its stack survives.
- `no-unused-vars` with `ignoreRestSiblings`: `({ exact, ...r }) => r` is how the API drops a column.
- The API and MCP: `eslint-plugin-n` recommended, with `settings.node.version` `>=24.10.0`, the first
  Node 24 where `process.loadEnvFile` is stable (Docker runs 24.21). Off, with the reason in the
  config: `n/no-process-exit` and `n/hashbang` for command-line scripts (`db/`, `scripts/`, `bin/`,
  `server.js`), whose exit code is how a `db:*` script reports failure; `n/no-unpublished-import`,
  since neither package is published and `@fastify/swagger-ui` is a devDependency on purpose.
- `node:test`'s `test`, `describe` and hooks return promises the runner awaits, so they are allowed
  by name (`allowForKnownSafeCalls`); without that, 655 test lines are flagged.
- The agent: Ruff's `E4`, `E7`, `E9`, `F`, `B` (bugbear), `BLE` (a bare `except Exception`),
  `S110`/`S112` (`except: pass` and `continue`), `RUF006` (an asyncio task nobody keeps) and `ASYNC`.

Typed rules read plain JavaScript through TypeScript's checker (`jsconfig.json`, `checkJs` off), so
no file is typed and nothing is type-checked: lint takes about 15 seconds instead of 3.

## What the trial run found (2026-11-28)

- API: 1 floating promise and 1 misused promise in `server.js` (`start()`, the shutdown handler),
  10 unused variables (some are test destructuring, two are in `db/phfda-harvest.js`), 2 needless
  escapes.
- MCP: 2 floating promises in `src/http.js`, 1 unused variable in `src/client.js`.
- Website: 33 floating promises, 1 misused promise (`store.js` `init`, an async
  `onAuthStateChanged` callback), 1 thrown non-Error (`deleteAccount` throws Firebase's error
  object as it is; to be read, it may already be an `Error`).
- Agent: 2 blind `except Exception` in `run_grounding_eval.py`, 1 unused variable there, 1
  `assertRaises(Exception)` in `test_agent.py`.

## What was fixed (built 2026-11-28)

- Website: every one of the 33 floating promises was a `router.push`, a `nextTick` focus or scroll
  helper, or a page's load that catches and shows its own failure, so each is marked `void`.
  `init()` in `store.js` handed Firebase an async callback whose `resolve()` came after the profile
  load: harmless today, since `loadProfile` catches everything, but a later change that let it throw
  would have left the app unmounted. It now always resolves.
  `deleteAccount` re-throws Firebase's error itself, marked, instead of `Object.assign`'s copy.
- API: `server.js` awaits `start()` and its shutdown handler no longer returns a promise; two errors
  rethrown from a `catch` keep their `cause`; three unused names and a dead counter deleted
  (`exact` stays, a dropped column).
- MCP: a transport or server that fails to close after a request is logged instead of becoming an
  unhandled rejection, which would have stopped the process; the "could not reach" error keeps its
  `cause`.
- Agent: the grounding eval counted its failed questions and never printed the count; it does now.
  The broken-model test expects `ClientError`, not any exception.
- Tests: the MCP close fix has one (`test/http.test.js`, a transport whose `close` rejects; it fails
  on the old code). `init()` cannot be made to fail from outside, and the eval's count is a print
  line in a billed script, so neither has one.

## How a finding is fixed

- **A floating promise is not fixed with `void` unless the call cannot reject or handles its own
  failure.** `void` is for a function that already catches and shows its error (a view's `load()`
  that sets a failure state), and for `router.push`/`replace`, whose failed navigation resolves in
  vue-router 4. Each `void` gets that reason in a word or two where it is not obvious. Anything else
  gets a `catch` that does what the surrounding code does on failure.
- Where several loads start at once (`AdminOverviewView`, `MedicinesView`, `CompareView`), each is
  read to see that a failure shows on screen.
- An unused variable is read before it is deleted: it may be a bug.
- A blind `except` that must stay (the eval records a failed turn and goes on) keeps it with
  `# noqa: BLE001` and the reason.
- Each fix with behaviour behind it gets a test.

## Known gaps, checked again

The four listed in the conversation on 2026-11-28 were read against the code; all four are already
handled, so none is built here:

- `medguard-mcp/src/client.js`: a body that is not the API's envelope is an error, not `{}`.
- `medguard-api/src/db/index.js`: the pool has an `'error'` listener.
- A failed `/api/auth/me` sets `profileFailed`, and `App.vue` shows a red strip.
- Signing out, or a session changing hands, clears the medicine list and the last check
  (`setSession` in `store.js`).

## Where agents learn about it

One line in the root `CLAUDE.md` Commands section, which every session loads: each package's lint
command, and that it runs before a commit. `medguard/CLAUDE.md` (41 characters free) and
`medguard-api/CLAUDE.md` (4 free) cannot take more. A Releases line in `docs/audit/deployments.md`
only if a fix changes what runs.

## Not in this

Typed lint sees only what TypeScript can infer from plain JS: a promise returned through an untyped
value, such as a callback over an API response (`waiting.value.forEach((s) => loadImage(...))`), is
not flagged. A clean lint is not a promise audit.

Type-checking (`checkJs`), formatting rules, a pre-commit hook, and any change to how a failure reads
on screen beyond what a finding needs.
