# Archive — superseded audit material

**Everything here describes MedGuard as it was on 2026-07-25.** It is kept for provenance, not for
reference.

## Why it is wrong now

On the date these were written, MedGuard:

- stored **no personal data** — there were no accounts, no tiers, no medicine lists
- had **no country-scoped brands** — every brand was a US one from RxNorm, and nothing recorded that
- was **not deployed** — Cloud Run and Cloud SQL were a target, not a fact
- held **1,916 drugs / 138,628 interactions** from five of DDInter's eight bulk files

All four of those statements are now false. Any figure, table or "current state" claim in these
files should be assumed stale.

## What is here

| File | Was |
|---|---|
| [`2026-07-25-audit.md`](./2026-07-25-audit.md) | The pass narrative: headline findings, what was fixed, the remediation roadmap, and why some items were deliberately left unapplied |
| [`backend.md`](./backend.md) | API correctness, service-layer contract, test coverage |
| [`security.md`](./security.md) | Authentication, rate limiting, input bounds, dependencies |
| [`frontend.md`](./frontend.md) | SPA correctness, bundle weight, accessibility, tests |
| [`infra-docs.md`](./infra-docs.md) | Docker, CI, git hygiene, documentation, the ADK agent layer |

Cross-links between these five still resolve — they moved together.

## The two reasons to open any of it

1. **The agent→MCP credential decision.** `infra-docs.md` is the only place the reasoning and the
   rejected alternatives are written down. Report §4.10 summarises the conclusion; the argument is
   here.
2. **Report Appendix F** cites the audit reports as evidence of project management. These are the
   artefacts it points at.

For anything else, use [`../README.md`](../README.md) and `CLAUDE.md`.
