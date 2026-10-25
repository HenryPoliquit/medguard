# Demo-day runbook

**For:** the November demo, shared on screen from the live website. **Script:**
`scripts/demo.mjs`. Spec: `2026-10-24-data-completion-spec.md` §6.5.

## Why the services are cold, and why they stay cold except on the day

The API, the MCP server and the agent run on Cloud Run at `min-instances=0`: idle, they cost
nothing, and the first request after a quiet spell waits for a container to start (seconds
for the API and MCP, around fifteen for the agent, measured 2026-10-24). Kept warm all month,
the three would cost more than the US$25 budget allows beside Cloud SQL (about US$10 a month
on its own). So they are warmed for the demo morning only. The project's own billing is the
authority on cost, not this file.

## The morning of the demo

1. `gcloud auth login` if the last login has expired (the agent check needs your identity).
2. `node scripts/demo.mjs warm` — one instance of each service stays up. Run it a few hours
   before, not the night before. `--dry-run` prints the three commands first.
3. `node scripts/demo.mjs warmup` — a few minutes before you share your screen. It checks the
   API and MCP health, one public search (Biogesic) and the agent's health, and prints the
   time each took. All four must say OK; it exits 1 otherwise. It calls no model and is free.

## Straight after the demo

4. `node scripts/demo.mjs cold` — back to scale-to-zero. **Do not skip this**: it is the step
   that keeps the month inside the budget.

## If something fails on screen

The website words each failure as a failure, never as a finding:

| What happened | What the website says |
|---|---|
| The model is over Google's quota | "The model is busy (Google's usage limit). Try again in a minute. No answer was given." The turn is given back if no model call had answered. |
| The agent cannot be reached | "The enquiry agent could not be reached. No lookup was performed." |
| A name MedGuard does not hold | It is listed as not in the reference data; no all-clear is shown. |
| A brand that is several products (Neozep) | It is listed as ambiguous, with its candidates to pick from. |
| A brand that is both a tablet and a cream, typed or asked (Voltaren, Zovirax, Daktarin, Xylocaine) | The same: ambiguous, with its candidates. Correct, not a fault: since route-aware matching (2026-10-25) the cream is DDInter's topical entry. Picking from the search list never asks. |

Wait a minute and ask again after a quota error. The checker on `/check` calls no model, so it
keeps working whatever the agent does.
